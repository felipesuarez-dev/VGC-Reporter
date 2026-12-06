use crate::config;
use crate::error::AppError;
use crate::storage::CacheRepo;
use reqwest::{Client, Response};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tokio::sync::{Mutex as AsyncMutex, OwnedMutexGuard};

/// Shared HTTP client with a SQLite-backed cache (used by all remote adapters).
#[derive(Clone)]
pub struct HttpClient {
    inner: Client,
    cache: Arc<CacheRepo>,
    /// Hosts that answered 429/403 recently. Asking again inside the cooldown
    /// only extends the block, so requests fail fast with a clear message.
    blocked: Arc<HostBlocks>,
    /// One in-flight request per URL. The second caller waits, re-checks the
    /// cache and does not hit the network.
    url_locks: Arc<UrlLocks>,
    /// One request at a time per host, with a minimum interval between them.
    hosts: Arc<HostGates>,
}

/// How long a rate-limited host is left alone before trying again. A larger
/// `Retry-After` from the server wins.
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

    fn remember_for(&self, host: &str, seconds: u64) {
        if let Ok(mut guard) = self.until.lock() {
            guard.insert(
                host.to_string(),
                Instant::now() + Duration::from_secs(seconds.max(RATE_LIMIT_COOLDOWN_SECS)),
            );
        }
    }

    fn clear(&self, host: &str) {
        if let Ok(mut guard) = self.until.lock() {
            guard.remove(host);
        }
    }
}

/// Per-URL single-flight locks.
#[derive(Default)]
struct UrlLocks {
    locks: AsyncMutex<HashMap<String, Arc<AsyncMutex<()>>>>,
}

impl UrlLocks {
    async fn lock(&self, url: &str) -> OwnedMutexGuard<()> {
        let lock = {
            let mut map = self.locks.lock().await;
            map.entry(url.to_string())
                .or_insert_with(|| Arc::new(AsyncMutex::new(())))
                .clone()
        };
        lock.lock_owned().await
    }
}

/// Per-host serialization + minimum interval. The guard is held for the whole
/// request, so two calls to the same host never overlap.
#[derive(Default)]
struct HostGates {
    gates: AsyncMutex<HashMap<String, Arc<AsyncMutex<Instant>>>>,
}

impl HostGates {
    async fn acquire(&self, host: &str, interval: Duration) -> OwnedMutexGuard<Instant> {
        let gate = {
            let mut map = self.gates.lock().await;
            map.entry(host.to_string())
                .or_insert_with(|| Arc::new(AsyncMutex::new(Instant::now())))
                .clone()
        };
        let mut guard = gate.lock_owned().await;
        let now = Instant::now();
        if *guard > now {
            tokio::time::sleep(*guard - now).await;
        }
        *guard = Instant::now() + interval;
        guard
    }
}

/// How a host is expected to be called.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct HostPolicy {
    min_interval: Duration,
    browser_user_agent: bool,
    accept_language: Option<&'static str>,
}

impl HostPolicy {
    fn user_agent(self) -> &'static str {
        if self.browser_user_agent {
            // Documented exception: a few hosts gate HTML on a browser UA.
            // Used only for those hosts, never for APIs.
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 \
             (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
        } else {
            config::APP_USER_AGENT
        }
    }
}

fn policy_for(host: &str) -> HostPolicy {
    match host {
        // HTML-only sources that reject the app UA.
        "play.limitlesstcg.com" | "pokedata.ovh" | "www.pokedata.ovh" | "metavgc.com" => {
            HostPolicy {
                min_interval: Duration::from_millis(750),
                browser_user_agent: true,
                accept_language: Some("en-US,en;q=0.9"),
            }
        }
        // Scraped HTML: be conservative.
        "infovgc.com" => HostPolicy {
            min_interval: Duration::from_millis(1_000),
            browser_user_agent: false,
            accept_language: Some("en-US,en;q=0.9"),
        },
        "labmaus.net" => HostPolicy {
            min_interval: Duration::from_millis(500),
            browser_user_agent: false,
            accept_language: None,
        },
        _ => HostPolicy {
            min_interval: Duration::from_millis(250),
            browser_user_agent: false,
            accept_language: None,
        },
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
            url_locks: Arc::new(UrlLocks::default()),
            hosts: Arc::new(HostGates::default()),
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

    /// Drop a cached response so the next call fetches fresh. Used when an
    /// upstream anti-bot page was cached by mistake.
    pub fn remove_cached(&self, url: &str) -> Result<(), AppError> {
        self.cache.remove(url)
    }

    /// GET with SQLite cache and per-request headers. Needed for hosts that
    /// gate requests on Origin/Referer (labmaus). Headers are scoped to this
    /// call only so they never leak into requests to other hosts.
    /// Cached body of `url`, without touching the network or the host gate.
    pub fn cached(&self, url: &str) -> Result<Option<Vec<u8>>, AppError> {
        self.cache.get(url)
    }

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

        // One request per URL: the second caller waits here, then finds the
        // first caller's response in the cache.
        let _url_guard = self.url_locks.lock(url).await;
        if ttl_seconds > 0 {
            if let Some(bytes) = self.cache.get(url)? {
                tracing::debug!(url, "cache hit after single-flight wait");
                return Ok(bytes);
            }
        }

        let host = Self::host_of(url);
        if let Some(seconds) = self.blocked.blocked_for(&host) {
            return Err(AppError::Http(format!(
                "{host} is rate limiting requests; retry in {seconds}s"
            )));
        }

        let policy = policy_for(&host);
        let _host_guard = self.hosts.acquire(&host, policy.min_interval).await;
        // The host may have been blocked while this caller waited for its turn.
        if let Some(seconds) = self.blocked.blocked_for(&host) {
            return Err(AppError::Http(format!(
                "{host} is rate limiting requests; retry in {seconds}s"
            )));
        }

        tracing::debug!(url, "cache miss, fetching");
        let mut response = self.send(url, headers, policy).await?;
        let status = response.status();

        if status.as_u16() == 429 || status.as_u16() == 403 {
            let seconds = retry_after_secs(&response);
            self.blocked.remember_for(&host, seconds);
            if status.as_u16() == 429 {
                return Err(AppError::Http(format!(
                    "{url} is rate limiting requests (429); retry after {seconds}s"
                )));
            }
            return Err(AppError::Http(format!(
                "{url} refused the request (403); retry after {seconds}s"
            )));
        }

        if status.is_server_error() {
            let jitter = 250 + rand::random::<u64>() % 500;
            tracing::warn!(url, status = %status, jitter, "upstream 5xx, retrying once");
            tokio::time::sleep(Duration::from_millis(jitter)).await;
            response = self.send(url, headers, policy).await?;
        }

        if !response.status().is_success() {
            return Err(AppError::Http(format!(
                "{} returned status {}",
                url,
                response.status()
            )));
        }
        self.blocked.clear(&host);
        let bytes = response.bytes().await?.to_vec();
        if ttl_seconds > 0 {
            self.cache.put(url, &bytes, ttl_seconds)?;
        }
        Ok(bytes)
    }

    async fn send(
        &self,
        url: &str,
        headers: &[(&str, &str)],
        policy: HostPolicy,
    ) -> Result<Response, AppError> {
        let mut req = self
            .inner
            .get(url)
            .header(reqwest::header::USER_AGENT, policy.user_agent());
        if let Some(language) = policy.accept_language {
            req = req.header(reqwest::header::ACCEPT_LANGUAGE, language);
        }
        let mut has_ua = false;
        for (k, v) in headers {
            if k.eq_ignore_ascii_case("user-agent") {
                has_ua = true;
            }
            req = req.header(*k, *v);
        }
        // A caller-provided UA is respected; the policy only supplies the
        // default so headers never leak between hosts.
        let _ = has_ua;
        let resp = req.send().await?;
        Ok(resp)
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

/// `Retry-After` as seconds. Accepts both the delta-seconds and HTTP-date
/// forms; falls back to the standard cooldown when absent or unparseable.
fn retry_after_secs(response: &Response) -> u64 {
    let Some(raw) = response
        .headers()
        .get("retry-after")
        .and_then(|value| value.to_str().ok())
    else {
        return RATE_LIMIT_COOLDOWN_SECS;
    };
    if let Ok(seconds) = raw.trim().parse::<u64>() {
        return seconds.max(1);
    }
    if let Ok(date) = chrono::DateTime::parse_from_rfc2822(raw.trim()) {
        let seconds = (date.with_timezone(&chrono::Utc) - chrono::Utc::now()).num_seconds();
        if seconds > 0 {
            return seconds as u64;
        }
    }
    RATE_LIMIT_COOLDOWN_SECS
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
        blocks.remember_for("labmaus.net", 120);
        let seconds = blocks.blocked_for("labmaus.net").expect("cooling down");
        assert!(seconds > 0 && seconds <= 120);
        assert_eq!(blocks.blocked_for("limitlesstcg.com"), None);
        blocks.clear("labmaus.net");
        assert_eq!(blocks.blocked_for("labmaus.net"), None);
    }

    #[test]
    fn retry_after_never_goes_below_the_standard_cooldown() {
        let blocks = HostBlocks::default();
        blocks.remember_for("infovgc.com", 1);
        let seconds = blocks.blocked_for("infovgc.com").expect("blocked");
        assert!(seconds >= RATE_LIMIT_COOLDOWN_SECS - 1);
    }

    #[test]
    fn policies_are_scoped_per_host() {
        let app = policy_for("labmaus.net");
        assert!(!app.browser_user_agent);
        assert!(app.user_agent().starts_with("VGC-Reporter/"));

        let browser = policy_for("metavgc.com");
        assert!(browser.browser_user_agent);
        assert!(browser.user_agent().contains("Chrome/131"));

        let slow = policy_for("infovgc.com");
        assert_eq!(slow.min_interval, Duration::from_millis(1_000));
    }

    #[tokio::test]
    async fn the_same_host_is_serialized_and_honours_the_interval() {
        let gates = HostGates::default();
        let start = Instant::now();
        let a = gates
            .acquire("example.com", Duration::from_millis(120))
            .await;
        drop(a);
        let _b = gates
            .acquire("example.com", Duration::from_millis(120))
            .await;
        assert!(start.elapsed() >= Duration::from_millis(110));
    }

    #[tokio::test]
    async fn different_hosts_do_not_wait_for_each_other() {
        let gates = HostGates::default();
        let start = Instant::now();
        let a = gates.acquire("a.example", Duration::from_secs(5)).await;
        let _b = gates.acquire("b.example", Duration::from_secs(5)).await;
        drop(a);
        assert!(start.elapsed() < Duration::from_secs(1));
    }
}
