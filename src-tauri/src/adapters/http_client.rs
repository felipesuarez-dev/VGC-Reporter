use crate::config;
use crate::error::AppError;
use crate::storage::CacheRepo;
use reqwest::Client;
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

/// Shared HTTP client with a SQLite-backed cache (used by all remote adapters).
#[derive(Clone)]
pub struct HttpClient {
    inner: Client,
    cache: Arc<CacheRepo>,
    /// Hosts that answered 429/403 recently. Asking again inside the cooldown
    /// only extends the block, so requests fail fast with a clear message.
    blocked: Arc<HostBlocks>,
}

/// How long a rate-limited host is left alone before trying again.
const RATE_LIMIT_COOLDOWN_SECS: u64 = 60;

/// Cooldown registry for rate-limited hosts.
#[derive(Default)]
struct HostBlocks {
    until: Mutex<HashMap<String, Instant>>,
}

impl HostBlocks {
    fn blocked_for(&self, host: &str) -> Option<u64> {
        let guard = self.until.lock().ok()?;
        let until = *guard.get(host)?;
        let now = Instant::now();
        (now < until).then(|| (until - now).as_secs().max(1))
    }

    fn remember(&self, host: &str) {
        if let Ok(mut guard) = self.until.lock() {
            guard.insert(
                host.to_string(),
                Instant::now() + Duration::from_secs(RATE_LIMIT_COOLDOWN_SECS),
            );
        }
    }

    fn clear(&self, host: &str) {
        if let Ok(mut guard) = self.until.lock() {
            guard.remove(host);
        }
    }
}

impl HttpClient {
    pub fn new(cache: Arc<CacheRepo>) -> Result<Self, AppError> {
        let mut builder = Client::builder()
            .user_agent(config::APP_USER_AGENT)
            .timeout(Duration::from_secs(config::HTTP_TIMEOUT_SECS))
            .gzip(true);

        // labmaus.net serves a Sectigo DV cert but its server does NOT send the
        // issuing intermediate ("Sectigo Public Server Authentication CA DV
        // R36"). Browsers and curl (Windows schannel) silently AIA-fetch the
        // missing intermediate, but rustls does not — so every labmaus request
        // failed with `InvalidCertificate(UnknownIssuer)`, which is why
        // trending / top-teams / meta silently fell back to thin sources and
        // showed "no data". We bundle the intermediate and register it as a
        // trust anchor so the chain validates on every platform (incl. Android,
        // where switching to native-tls/openssl is not viable). Redundant once
        // labmaus fixes its chain; the bundled cert is valid until 2036.
        if let Ok(cert) =
            reqwest::Certificate::from_pem(include_bytes!("../../certs/sectigo-r36.pem"))
        {
            builder = builder.add_root_certificate(cert);
        }

        let inner = builder.build().map_err(AppError::from)?;
        Ok(Self {
            inner,
            cache,
            blocked: Arc::new(HostBlocks::default()),
        })
    }

    /// GET with SQLite cache. If `ttl_seconds` is 0, always fetch fresh.
    pub async fn get_cached(&self, url: &str, ttl_seconds: i64) -> Result<Vec<u8>, AppError> {
        self.get_cached_with_headers(url, &[], ttl_seconds).await
    }

    fn host_of(url: &str) -> String {
        url.split("://")
            .nth(1)
            .unwrap_or(url)
            .split('/')
            .next()
            .unwrap_or(url)
            .to_string()
    }

    /// Fails fast while a host is cooling down after a 429/403.
    fn blocked_for(&self, host: &str) -> Option<u64> {
        self.blocked.blocked_for(host)
    }

    fn remember_block(&self, host: &str) {
        self.blocked.remember(host);
    }

    fn clear_block(&self, host: &str) {
        self.blocked.clear(host);
    }

    /// Drop a cached response so the next call fetches fresh. Used when an
    /// upstream anti-bot page was cached by mistake.
    pub fn remove_cached(&self, url: &str) -> Result<(), AppError> {
        self.cache.remove(url)
    }

    /// GET with SQLite cache and per-request headers. Needed for hosts that
    /// gate requests on Origin/Referer (labmaus). Headers are scoped to this
    /// call only so they never leak into requests to other hosts.
    pub async fn get_cached_with_headers(
        &self,
        url: &str,
        headers: &[(&str, &str)],
        ttl_seconds: i64,
    ) -> Result<Vec<u8>, AppError> {
        if ttl_seconds > 0 {
            if let Some(bytes) = self.cache.get(url)? {
                tracing::debug!(url, "cache hit");
                return Ok(bytes);
            }
        }
        let host = Self::host_of(url);
        if let Some(seconds) = self.blocked_for(&host) {
            return Err(AppError::Http(format!(
                "{host} is rate limiting requests; retry in {seconds}s"
            )));
        }
        tracing::debug!(url, "cache miss, fetching");
        let mut req = self.inner.get(url);
        for (k, v) in headers {
            req = req.header(*k, *v);
        }
        let resp = req.send().await?;
        if !resp.status().is_success() {
            let status = resp.status();
            if status.as_u16() == 429 || status.as_u16() == 403 {
                self.remember_block(&host);
            }
            // A rate-limited source must not be hammered: say what happened
            // and when it is worth coming back, instead of a generic status.
            if status.as_u16() == 429 {
                let retry_after = resp
                    .headers()
                    .get("retry-after")
                    .and_then(|value| value.to_str().ok())
                    .unwrap_or("60");
                return Err(AppError::Http(format!(
                    "{url} is rate limiting requests (429); retry after {retry_after}s"
                )));
            }
            return Err(AppError::Http(format!(
                "{} returned status {}",
                url, status
            )));
        }
        self.clear_block(&host);
        let bytes = resp.bytes().await?.to_vec();
        if ttl_seconds > 0 {
            self.cache.put(url, &bytes, ttl_seconds)?;
        }
        Ok(bytes)
    }

    pub async fn get_json<T: serde::de::DeserializeOwned>(
        &self,
        url: &str,
        ttl_seconds: i64,
    ) -> Result<T, AppError> {
        let bytes = self.get_cached(url, ttl_seconds).await?;
        let value = serde_json::from_slice::<T>(&bytes)?;
        Ok(value)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_the_host_from_a_url() {
        assert_eq!(
            HttpClient::host_of("https://play.limitlesstcg.com/api/x?y=1"),
            "play.limitlesstcg.com"
        );
        assert_eq!(HttpClient::host_of("https://labmaus.net"), "labmaus.net");
    }

    #[test]
    fn a_blocked_host_cools_down_and_clears() {
        let blocks = HostBlocks::default();
        assert_eq!(blocks.blocked_for("labmaus.net"), None);
        blocks.remember("labmaus.net");
        let seconds = blocks.blocked_for("labmaus.net").expect("cooling down");
        assert!(seconds > 0 && seconds <= RATE_LIMIT_COOLDOWN_SECS);
        assert_eq!(blocks.blocked_for("limitlesstcg.com"), None);
        blocks.clear("labmaus.net");
        assert_eq!(blocks.blocked_for("labmaus.net"), None);
    }
}
