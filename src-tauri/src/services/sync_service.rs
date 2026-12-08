use crate::domain::sync::{
    SyncBundle, SyncSession, SyncSessionStatus, SyncState, SyncTicket, SYNC_CODE_ALPHABET,
    SYNC_CODE_LEN, SYNC_MAX_PAYLOAD_BYTES, SYNC_SCHEMA, SYNC_SESSION_SECONDS, SYNC_TICKET_VERSION,
};
use crate::error::AppError;
use crate::services::sync_crypto::{decrypt_bundle, encrypt_bundle, max_wire_bytes};
use chrono::{DateTime, Duration as ChronoDuration, Utc};
use rand::rngs::OsRng;
use rand::RngCore;
use std::collections::HashMap;
use std::net::{Ipv4Addr, SocketAddr, UdpSocket};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use subtle::ConstantTimeEq;
use tiny_http::{Header, Response, Server};

/// The service stays independent from Tauri. Commands pass a sink that
/// forwards state changes to the webview; tests pass `None`.
pub type SyncEventSink = Arc<dyn Fn(SyncSessionStatus) + Send + Sync>;

const DISCOVERY_PORT: u16 = 47823;
const DISCOVERY_PROTOCOL: &str = "VGCREP2";
const BUNDLE_PATH: &str = "/sync/v1/bundle";
const LEGACY_BUNDLE_PATH: &str = "/bundle";
/// How long each announced address gets before the next one is tried.
const CONNECT_TIMEOUT: Duration = Duration::from_secs(4);
const DISCOVERY_SECONDS: u64 = 6;

/// A sync failure the UI can translate. The detail goes to the log only.
fn sync_error(code: &'static str, detail: impl std::fmt::Display) -> AppError {
    tracing::warn!(code, %detail, "sync failed");
    AppError::Sync(code.into())
}

pub fn normalize_code(raw: &str) -> Result<String, AppError> {
    let code = raw.trim().to_uppercase();
    if code.len() != SYNC_CODE_LEN || !code.bytes().all(|byte| SYNC_CODE_ALPHABET.contains(&byte)) {
        return Err(AppError::Sync("code_invalid".into()));
    }
    Ok(code)
}

pub fn generate_code() -> String {
    let mut rng = OsRng;
    (0..SYNC_CODE_LEN)
        .map(|_| {
            let index = (rng.next_u32() as usize) % SYNC_CODE_ALPHABET.len();
            SYNC_CODE_ALPHABET[index] as char
        })
        .collect()
}

/// 128 random bits rendered as 32 lowercase hex characters.
pub fn generate_token() -> String {
    let mut bytes = [0u8; 16];
    OsRng.fill_bytes(&mut bytes);
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

pub fn normalize_token(raw: &str) -> Result<String, AppError> {
    let token = raw.trim().to_lowercase();
    if token.len() != 32 || !token.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err(AppError::Sync("ticket_invalid".into()));
    }
    Ok(token)
}

/// Private LAN ranges a phone and a PC on the same Wi-Fi can reach. VPN
/// (Tailscale's 100.64/10), link-local (169.254) and loopback are left out:
/// announcing them made the receiver dial an address it could never reach.
pub fn is_lan_ipv4(ip: Ipv4Addr) -> bool {
    let [a, b, ..] = ip.octets();
    a == 10 || (a == 172 && (16..=31).contains(&b)) || (a == 192 && b == 168)
}

/// The interface the OS routes through first: connecting a UDP socket sends
/// nothing but makes the OS pick the source address.
fn routed_ipv4() -> Option<Ipv4Addr> {
    let socket = UdpSocket::bind("0.0.0.0:0").ok()?;
    socket.connect("8.8.8.8:80").ok()?;
    match socket.local_addr().ok()?.ip() {
        std::net::IpAddr::V4(ip) if !ip.is_unspecified() => Some(ip),
        _ => None,
    }
}

/// Every LAN address of this device, the routed one first. The first
/// interface in the OS list (what 0.9.6 announced) can be a VPN or a virtual
/// adapter on Windows and Android.
pub fn lan_addresses() -> Vec<Ipv4Addr> {
    let listed: Vec<Ipv4Addr> = local_ip_address::list_afinet_netifas()
        .map(|list| {
            list.into_iter()
                .filter_map(|(_, ip)| match ip {
                    std::net::IpAddr::V4(ip) => Some(ip),
                    _ => None,
                })
                .collect()
        })
        .unwrap_or_default();
    order_lan_addresses(routed_ipv4(), listed)
}

fn order_lan_addresses(routed: Option<Ipv4Addr>, listed: Vec<Ipv4Addr>) -> Vec<Ipv4Addr> {
    let mut out: Vec<Ipv4Addr> = Vec::new();
    for ip in routed.into_iter().chain(listed) {
        if is_lan_ipv4(ip) && !out.contains(&ip) {
            out.push(ip);
        }
    }
    // 192.168.x.x is the usual home Wi-Fi; corporate 10.x and Docker-style
    // 172.x come after it unless the OS routes through them.
    let routed_first = routed.filter(|ip| out.first() == Some(ip));
    out.sort_by_key(|ip| {
        if Some(*ip) == routed_first {
            0
        } else if ip.octets()[0] == 192 {
            1
        } else if ip.octets()[0] == 10 {
            2
        } else {
            3
        }
    });
    out
}

pub fn format_ticket(ticket: &SyncTicket) -> String {
    let mut out = format!(
        "vgcreporter://sync?v={}&code={}&token={}&host={}&port={}",
        ticket.version, ticket.code, ticket.token, ticket.host, ticket.port
    );
    if !ticket.alt_hosts.is_empty() {
        out.push_str("&alt=");
        out.push_str(&ticket.alt_hosts.join(","));
    }
    out
}

pub fn ticket_http_url(ticket: &SyncTicket) -> String {
    // The token never travels in the URL: it goes in the Authorization header.
    host_http_url(&ticket.host, ticket.port)
}

fn host_http_url(host: &str, port: u16) -> String {
    format!("http://{host}:{port}{BUNDLE_PATH}")
}

pub fn is_http_url(value: &str) -> bool {
    value.starts_with("http://") || value.starts_with("https://")
}

fn valid_host(host: &str) -> bool {
    !host.is_empty()
        && host
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-' | ':'))
}

pub fn parse_ticket(raw: &str) -> Result<SyncTicket, AppError> {
    let invalid = || AppError::Sync("ticket_invalid".into());
    let value = raw.trim();
    let rest = value
        .strip_prefix("vgcreporter://sync?")
        .or_else(|| value.strip_prefix("vgcreporter://sync/?"))
        .ok_or_else(invalid)?;
    let version = query_value(rest, "v")
        .and_then(|value| value.parse::<u8>().ok())
        .ok_or_else(invalid)?;
    if version != SYNC_TICKET_VERSION {
        return Err(AppError::Sync("version_mismatch".into()));
    }
    let code =
        normalize_code(&query_value(rest, "code").ok_or_else(invalid)?).map_err(|_| invalid())?;
    let token = normalize_token(&query_value(rest, "token").ok_or_else(invalid)?)?;
    let host = query_value(rest, "host")
        .ok_or_else(invalid)?
        .trim()
        .to_string();
    if !valid_host(&host) {
        return Err(invalid());
    }
    let port = query_value(rest, "port")
        .and_then(|value| value.parse::<u16>().ok())
        .filter(|port| *port > 0)
        .ok_or_else(invalid)?;
    // Optional: older apps ignore it, newer ones try these when `host` fails.
    let alt_hosts = query_value(rest, "alt")
        .map(|value| {
            value
                .split(',')
                .map(str::trim)
                .filter(|alt| valid_host(alt) && *alt != host)
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default();
    Ok(SyncTicket {
        version,
        code,
        token,
        host,
        port,
        alt_hosts,
    })
}

fn query_value(query: &str, key: &str) -> Option<String> {
    let query = query.split_once('?').map(|(_, rest)| rest).unwrap_or(query);
    let query = query.split('#').next().unwrap_or(query);
    for part in query.split('&') {
        let (candidate, value) = part.split_once('=').unwrap_or((part, ""));
        if candidate == key {
            return urlencoding::decode(value)
                .ok()
                .map(|value| value.into_owned());
        }
    }
    None
}

pub fn validate_bundle(bundle: &SyncBundle) -> Result<(), AppError> {
    if bundle.schema != SYNC_SCHEMA {
        return Err(sync_error(
            "version_mismatch",
            format!("bundle schema {}", bundle.schema),
        ));
    }
    Ok(())
}

pub fn validate_payload(payload: &[u8]) -> Result<(), AppError> {
    if payload.len() > SYNC_MAX_PAYLOAD_BYTES {
        return Err(sync_error(
            "too_large",
            format!("{} bytes, max {}", payload.len(), SYNC_MAX_PAYLOAD_BYTES),
        ));
    }
    Ok(())
}

fn build_probe(code: &str) -> String {
    format!("{DISCOVERY_PROTOCOL} FIND {code}")
}

fn parse_probe(payload: &str) -> Option<&str> {
    payload
        .strip_prefix(DISCOVERY_PROTOCOL)?
        .strip_prefix(" FIND ")
        .map(str::trim)
}

fn build_reply(ticket: &str) -> String {
    format!("{DISCOVERY_PROTOCOL} TICKET {ticket}")
}

fn parse_reply(payload: &str) -> Option<&str> {
    let ticket = payload
        .strip_prefix(DISCOVERY_PROTOCOL)?
        .strip_prefix(" TICKET ")?
        .trim();
    parse_ticket(ticket).ok().map(|_| ticket)
}

/// Where the receiver sends the code probe. The global broadcast alone was
/// not enough: Windows sends it out of a single adapter (with Tailscale or a
/// link-local adapter, often the wrong one) and many Android Wi-Fi drivers
/// drop broadcasts. The subnet broadcast and a unicast probe to every host of
/// each /24 reach the sender either way.
pub fn discovery_targets(own: &[Ipv4Addr]) -> Vec<Ipv4Addr> {
    let mut out = vec![Ipv4Addr::BROADCAST];
    for ip in own {
        let [a, b, c, _] = ip.octets();
        let subnet_broadcast = Ipv4Addr::new(a, b, c, 255);
        if !out.contains(&subnet_broadcast) {
            out.push(subnet_broadcast);
        }
    }
    for ip in own {
        let [a, b, c, d] = ip.octets();
        for host in 1..=254u8 {
            let target = Ipv4Addr::new(a, b, c, host);
            if host != d && !out.contains(&target) {
                out.push(target);
            }
        }
    }
    out
}

fn discover_ticket(code: &str, port: u16, targets: &[Ipv4Addr]) -> Result<String, AppError> {
    let code = normalize_code(code)?;
    let socket =
        UdpSocket::bind("0.0.0.0:0").map_err(|error| sync_error("discovery_failed", error))?;
    socket
        .set_broadcast(true)
        .map_err(|error| sync_error("discovery_failed", error))?;
    socket
        .set_read_timeout(Some(Duration::from_millis(300)))
        .map_err(|error| sync_error("discovery_failed", error))?;
    let probe = build_probe(&code);
    let deadline = Instant::now() + Duration::from_secs(DISCOVERY_SECONDS);
    let mut buffer = [0u8; 1024];
    let mut next_round = Instant::now();
    tracing::info!(targets = targets.len(), "sync discovery started");
    while Instant::now() < deadline {
        if Instant::now() >= next_round {
            for target in targets {
                // Unreachable hosts in the sweep fail silently; that is expected.
                let _ = socket.send_to(probe.as_bytes(), SocketAddr::from((*target, port)));
            }
            next_round = Instant::now() + Duration::from_secs(1);
        }
        match socket.recv_from(&mut buffer) {
            Ok((length, peer)) => {
                let payload = String::from_utf8_lossy(&buffer[..length]);
                if let Some(ticket) = parse_reply(payload.trim()) {
                    tracing::info!(%peer, "sync discovery answered");
                    return Ok(ticket.to_string());
                }
            }
            Err(error)
                if matches!(
                    error.kind(),
                    std::io::ErrorKind::WouldBlock
                        | std::io::ErrorKind::TimedOut
                        | std::io::ErrorKind::ConnectionReset
                ) => {}
            Err(error) => return Err(sync_error("discovery_failed", error)),
        }
    }
    Err(sync_error("no_answer", "no device answered the code"))
}

/// The hosts to try, in order: the announced one first.
fn ticket_hosts(ticket: &SyncTicket) -> Vec<String> {
    let mut hosts = vec![ticket.host.clone()];
    for alt in &ticket.alt_hosts {
        if !hosts.contains(alt) {
            hosts.push(alt.clone());
        }
    }
    hosts
}

pub async fn fetch_bundle(ticket_or_url: &str) -> Result<SyncBundle, AppError> {
    let (urls, token) = if is_http_url(ticket_or_url) {
        (vec![ticket_or_url.to_string()], None)
    } else {
        let ticket = parse_ticket(ticket_or_url)?;
        let urls = ticket_hosts(&ticket)
            .iter()
            .map(|host| host_http_url(host, ticket.port))
            .collect();
        (urls, Some(ticket.token))
    };
    let client = reqwest::Client::builder()
        .connect_timeout(CONNECT_TIMEOUT)
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|error| sync_error("unreachable", error))?;
    let mut last_error = String::new();
    let mut response = None;
    for url in &urls {
        let mut request = client.get(url);
        if let Some(token) = &token {
            request = request.header("Authorization", format!("Bearer {token}"));
        }
        match request.send().await {
            Ok(found) => {
                tracing::info!(%url, status = %found.status(), "sync peer answered");
                response = Some(found);
                break;
            }
            Err(error) => {
                tracing::warn!(%url, %error, "sync peer unreachable at this address");
                last_error = error.to_string();
            }
        }
    }
    let response = response.ok_or_else(|| sync_error("unreachable", last_error))?;
    let status = response.status();
    if !status.is_success() {
        let code = match status.as_u16() {
            401 | 403 => "token_rejected",
            404 => "not_available",
            409 => "already_used",
            410 => "expired",
            _ => "peer_error",
        };
        return Err(sync_error(code, status));
    }
    if let Some(length) = response.content_length() {
        if length as usize > max_wire_bytes() {
            return Err(sync_error("too_large", format!("announced {length} bytes")));
        }
    }
    let encrypted = response
        .headers()
        .get("X-VGC-Sync-Encryption")
        .and_then(|value| value.to_str().ok())
        .map(|value| value.eq_ignore_ascii_case("aes-256-gcm"))
        .unwrap_or(false);

    let mut wire = Vec::new();
    let mut body = response;
    while let Some(chunk) = body
        .chunk()
        .await
        .map_err(|error| sync_error("interrupted", error))?
    {
        if wire.len() + chunk.len() > max_wire_bytes() {
            return Err(sync_error("too_large", "transfer limit exceeded"));
        }
        wire.extend_from_slice(&chunk);
    }

    let plain = if encrypted {
        let token = token.ok_or_else(|| sync_error("ticket_invalid", "encrypted without token"))?;
        decrypt_bundle(&token, &wire)?
    } else {
        wire
    };
    validate_payload(&plain)?;
    let bundle: SyncBundle =
        serde_json::from_slice(&plain).map_err(|error| sync_error("corrupt", error))?;
    validate_bundle(&bundle)?;
    Ok(bundle)
}

pub async fn fetch_by_code(code: &str) -> Result<SyncBundle, AppError> {
    let code = normalize_code(code)?;
    let ticket = tokio::task::spawn_blocking(move || {
        discover_ticket(&code, DISCOVERY_PORT, &discovery_targets(&lan_addresses()))
    })
    .await
    .map_err(|error| sync_error("discovery_failed", error))??;
    fetch_bundle(&ticket).await
}

struct SessionHandle {
    code: String,
    token: String,
    expires_at: DateTime<Utc>,
    deadline: Instant,
    cancel: AtomicBool,
    state: Mutex<SyncState>,
    error: Mutex<Option<String>>,
    teams: u32,
    settings: u32,
    ui_stores: u32,
    sink: Option<SyncEventSink>,
}

impl SessionHandle {
    fn status(&self) -> SyncSessionStatus {
        SyncSessionStatus {
            code: self.code.clone(),
            state: self
                .state
                .lock()
                .map(|state| *state)
                .unwrap_or(SyncState::Error),
            expires_at: self.expires_at.to_rfc3339(),
            teams: self.teams,
            settings: self.settings,
            ui_stores: self.ui_stores,
            error: self.error.lock().ok().and_then(|error| error.clone()),
        }
    }

    fn set_state(&self, state: SyncState) {
        if let Ok(mut current) = self.state.lock() {
            *current = state;
        }
        if let Some(sink) = &self.sink {
            sink(self.status());
        }
    }

    /// `code` is one of the sync error codes the UI translates.
    fn set_error(&self, code: &'static str, detail: impl std::fmt::Display) {
        tracing::warn!(code, %detail, "sync session failed");
        if let Ok(mut error) = self.error.lock() {
            *error = Some(code.to_string());
        }
        self.set_state(SyncState::Error);
    }

    fn is_cancelled(&self) -> bool {
        self.cancel.load(Ordering::Relaxed)
    }

    fn expired(&self) -> bool {
        Instant::now() >= self.deadline
    }
}

/// Tracks the temporary LAN sessions so the UI can show their state, cancel
/// them, and let the sender know when the receiver imported the bundle.
#[derive(Default, Clone)]
pub struct SyncManager {
    sessions: Arc<Mutex<HashMap<String, Arc<SessionHandle>>>>,
}

impl SyncManager {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn start(
        &self,
        bundle: SyncBundle,
        sink: Option<SyncEventSink>,
    ) -> Result<SyncSession, AppError> {
        let hosts: Vec<String> = lan_addresses().iter().map(Ipv4Addr::to_string).collect();
        if hosts.is_empty() {
            return Err(sync_error("no_lan", "no private IPv4 address"));
        }
        tracing::info!(?hosts, "sync session announces these addresses");
        self.start_inner(
            bundle,
            sink,
            &hosts,
            SYNC_SESSION_SECONDS,
            Some(DISCOVERY_PORT),
        )
    }

    fn start_inner(
        &self,
        bundle: SyncBundle,
        sink: Option<SyncEventSink>,
        hosts: &[String],
        ttl_seconds: u64,
        discovery_port: Option<u16>,
    ) -> Result<SyncSession, AppError> {
        let payload = serde_json::to_vec(&bundle).map_err(|error| sync_error("corrupt", error))?;
        validate_payload(&payload)?;
        let server =
            Server::http("0.0.0.0:0").map_err(|error| sync_error("server_failed", error))?;
        let port = server
            .server_addr()
            .to_ip()
            .map(|address| address.port())
            .ok_or_else(|| sync_error("server_failed", "no port"))?;
        let code = generate_code();
        let token = generate_token();
        let wire = encrypt_bundle(&token, &payload)?;
        let ticket = SyncTicket {
            version: SYNC_TICKET_VERSION,
            code: code.clone(),
            token: token.clone(),
            host: hosts[0].clone(),
            port,
            alt_hosts: hosts[1..].to_vec(),
        };
        let url = ticket_http_url(&ticket);
        let expires_at = Utc::now() + ChronoDuration::seconds(ttl_seconds as i64);
        let ui_stores = serde_json::from_str::<serde_json::Value>(&bundle.ui_json)
            .ok()
            .and_then(|value| value.as_object().map(|object| object.len() as u32))
            .unwrap_or(0);
        let handle = Arc::new(SessionHandle {
            code: code.clone(),
            token,
            expires_at,
            deadline: Instant::now() + Duration::from_secs(ttl_seconds),
            cancel: AtomicBool::new(false),
            state: Mutex::new(SyncState::Waiting),
            error: Mutex::new(None),
            teams: bundle.teams.len() as u32,
            settings: bundle.settings.len() as u32,
            ui_stores,
            sink: sink.clone(),
        });
        {
            let mut sessions = self
                .sessions
                .lock()
                .map_err(|_| sync_error("server_failed", "session registry poisoned"))?;
            sessions.retain(|_, session| !session.expired());
            sessions.insert(code.clone(), handle.clone());
        }
        if let Some(sink) = &sink {
            sink(handle.status());
        }

        let server = Arc::new(server);
        let worker_handle = handle.clone();
        std::thread::spawn(move || serve_bundle(server, worker_handle, wire));

        if let Some(discovery_port) = discovery_port {
            let discovery_ticket = ticket.clone();
            let discovery_handle = handle.clone();
            std::thread::spawn(move || {
                serve_discovery(discovery_port, &discovery_ticket, discovery_handle)
            });
        }

        Ok(SyncSession {
            version: SYNC_TICKET_VERSION,
            code,
            ticket: format_ticket(&ticket),
            url,
            expires_at: expires_at.to_rfc3339(),
            teams: bundle.teams.len() as u32,
            settings: bundle.settings.len() as u32,
            ui_stores,
        })
    }

    pub fn status(&self, code: &str) -> Result<SyncSessionStatus, AppError> {
        self.session(code).map(|session| session.status())
    }

    fn session(&self, code: &str) -> Result<Arc<SessionHandle>, AppError> {
        let code = normalize_code(code)?;
        self.sessions
            .lock()
            .map_err(|_| sync_error("server_failed", "session registry poisoned"))?
            .get(&code)
            .cloned()
            .ok_or_else(|| AppError::Sync("session_not_found".into()))
    }

    pub fn cancel(&self, code: &str) -> Result<SyncSessionStatus, AppError> {
        let session = self.session(code)?;
        session.cancel.store(true, Ordering::Relaxed);
        session.set_state(SyncState::Cancelled);
        Ok(session.status())
    }

    pub fn mark_imported(&self, code: &str) -> Result<SyncSessionStatus, AppError> {
        let session = self.session(code)?;
        session.set_state(SyncState::Imported);
        Ok(session.status())
    }

    #[cfg(test)]
    fn start_loopback(
        &self,
        bundle: SyncBundle,
        ttl_seconds: u64,
    ) -> Result<SyncSession, AppError> {
        self.start_inner(bundle, None, &["127.0.0.1".to_string()], ttl_seconds, None)
    }
}

fn bearer_token(request: &tiny_http::Request) -> Option<String> {
    request
        .headers()
        .iter()
        .find(|header| header.field.equiv("Authorization"))
        .and_then(|header| header.value.as_str().strip_prefix("Bearer "))
        .map(|token| token.trim().to_string())
}

fn tokens_match(provided: &str, expected: &str) -> bool {
    provided.len() == expected.len() && bool::from(provided.as_bytes().ct_eq(expected.as_bytes()))
}

fn serve_bundle(server: Arc<Server>, handle: Arc<SessionHandle>, payload: Vec<u8>) {
    let mut served = false;
    while !handle.is_cancelled() && !handle.expired() {
        let request = match server.recv_timeout(Duration::from_millis(250)) {
            Ok(Some(request)) => request,
            Ok(None) => continue,
            Err(_) => break,
        };
        let path = request.url().split('?').next().unwrap_or_default();
        if path != BUNDLE_PATH && path != LEGACY_BUNDLE_PATH {
            let _ = request.respond(Response::from_string("not found").with_status_code(404));
            continue;
        }
        let provided = bearer_token(&request);
        let authorized = provided
            .as_deref()
            .map(|token| tokens_match(token, &handle.token))
            .unwrap_or(false);
        if !authorized {
            tracing::warn!(peer = ?request.remote_addr(), "sync request with a wrong token");
            let _ = request.respond(Response::from_string("unauthorized").with_status_code(401));
            continue;
        }
        if handle.expired() {
            let _ = request.respond(Response::from_string("expired").with_status_code(410));
            handle.set_state(SyncState::Expired);
            break;
        }
        if served {
            let _ = request.respond(Response::from_string("already used").with_status_code(409));
            continue;
        }
        served = true;
        tracing::info!(peer = ?request.remote_addr(), "sync bundle requested");
        handle.set_state(SyncState::Connected);
        handle.set_state(SyncState::Transferring);
        let content_type = Header::from_bytes("Content-Type", "application/octet-stream")
            .expect("static content-type header");
        let encryption = Header::from_bytes("X-VGC-Sync-Encryption", "aes-256-gcm")
            .expect("static encryption header");
        let no_store =
            Header::from_bytes("Cache-Control", "no-store").expect("static cache-control header");
        let version = Header::from_bytes("X-VGC-Sync-Version", SYNC_TICKET_VERSION.to_string())
            .expect("static sync version header");
        match request.respond(
            Response::from_data(payload.clone())
                .with_header(content_type)
                .with_header(encryption)
                .with_header(no_store)
                .with_header(version),
        ) {
            Ok(()) => handle.set_state(SyncState::Received),
            Err(error) => handle.set_error("interrupted", error),
        }
        break;
    }
    if !served && !handle.is_cancelled() {
        handle.set_state(SyncState::Expired);
    }
}

/// The ticket a code probe gets back: the address on the prober's /24 goes
/// first, so the receiver dials the one it can reach.
fn ticket_for_peer(ticket: &SyncTicket, peer: Ipv4Addr) -> SyncTicket {
    let mut hosts = ticket_hosts(ticket);
    let same_subnet = |host: &String| {
        host.parse::<Ipv4Addr>()
            .map(|ip| ip.octets()[..3] == peer.octets()[..3])
            .unwrap_or(false)
    };
    if let Some(index) = hosts.iter().position(same_subnet) {
        let preferred = hosts.remove(index);
        hosts.insert(0, preferred);
    }
    SyncTicket {
        host: hosts[0].clone(),
        alt_hosts: hosts[1..].to_vec(),
        ..ticket.clone()
    }
}

fn serve_discovery(port: u16, ticket: &SyncTicket, handle: Arc<SessionHandle>) {
    let socket = match UdpSocket::bind(("0.0.0.0", port)) {
        Ok(socket) => socket,
        Err(error) => {
            tracing::warn!(%error, "sync discovery unavailable; the QR still works");
            return;
        }
    };
    let _ = socket.set_read_timeout(Some(Duration::from_millis(400)));
    let mut buffer = [0u8; 512];
    while !handle.is_cancelled() && !handle.expired() {
        match socket.recv_from(&mut buffer) {
            Ok((length, peer)) => {
                let payload = String::from_utf8_lossy(&buffer[..length]);
                if parse_probe(payload.trim()) == Some(handle.code.as_str()) {
                    // 0.8.0–0.9.6 answered with the bare HTTP URL: the receiver
                    // only accepts a ticket (the token travels in it), so the
                    // code never worked. Reply with the ticket.
                    let reply = match peer.ip() {
                        std::net::IpAddr::V4(ip) => format_ticket(&ticket_for_peer(ticket, ip)),
                        _ => format_ticket(ticket),
                    };
                    tracing::info!(%peer, "sync code probe answered");
                    let _ = socket.send_to(build_reply(&reply).as_bytes(), peer);
                }
            }
            Err(error)
                if matches!(
                    error.kind(),
                    std::io::ErrorKind::WouldBlock
                        | std::io::ErrorKind::TimedOut
                        | std::io::ErrorKind::ConnectionReset
                ) => {}
            Err(_) => break,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::format::Format;
    use crate::domain::team::{Team, TeamMember};
    use std::collections::HashMap;

    fn empty_bundle() -> SyncBundle {
        SyncBundle {
            schema: SYNC_SCHEMA,
            app_version: "0.6.2".into(),
            exported_at: Utc::now().to_rfc3339(),
            teams: vec![Team {
                id: None,
                name: "Sync test".into(),
                format: Format::mc(),
                build_mode: crate::domain::team::BuildMode::Champions,
                notes: None,
                favorite: false,
                members: (0..6)
                    .map(|index| TeamMember::empty(format!("pkm{index}")))
                    .collect(),
                created_at: None,
                updated_at: None,
            }],
            settings: HashMap::from([("language".to_string(), "es".to_string())]),
            ui_json: "{\"vgc-ui\":{}}".into(),
        }
    }

    #[test]
    fn codes_are_normalized_and_use_the_unambiguous_alphabet() {
        assert_eq!(normalize_code(" abcd2345 ").unwrap(), "ABCD2345");
        assert!(normalize_code("ABC").is_err());
        assert!(normalize_code("ABCD-234").is_err());
        assert!(normalize_code("ABCD2340").is_err());
        for _ in 0..200 {
            let code = generate_code();
            assert_eq!(code.len(), 8);
            assert!(code.bytes().all(|byte| SYNC_CODE_ALPHABET.contains(&byte)));
        }
    }

    #[test]
    fn tokens_have_128_bits_and_are_unique() {
        let first = generate_token();
        let second = generate_token();
        assert_eq!(first.len(), 32);
        assert!(first.bytes().all(|byte| byte.is_ascii_hexdigit()));
        assert_ne!(first, second);
    }

    #[test]
    fn tickets_round_trip_and_reject_invalid_fields() {
        let ticket = SyncTicket {
            version: 3,
            code: "AB23CD45".into(),
            token: "a".repeat(32),
            host: "192.168.1.20".into(),
            port: 47821,
            alt_hosts: Vec::new(),
        };
        let encoded = format_ticket(&ticket);
        assert_eq!(parse_ticket(&encoded).unwrap(), ticket);
        assert_eq!(
            ticket_http_url(&ticket),
            "http://192.168.1.20:47821/sync/v1/bundle"
        );
        assert!(parse_ticket("vgcreporter://sync?v=2&code=AB23CD45&token=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa&host=1.2.3.4&port=1").is_err());
        assert!(parse_ticket("vgcreporter://sync?v=3&code=AB23CD&token=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa&host=1.2.3.4&port=1").is_err());
        assert!(parse_ticket(
            "vgcreporter://sync?v=3&code=AB23CD45&token=short&host=1.2.3.4&port=1"
        )
        .is_err());
        assert!(parse_ticket("vgcreporter://sync?v=3&code=AB23CD45&token=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa&host=bad/host&port=1").is_err());
        assert!(parse_ticket("vgcreporter://sync?v=3&code=AB23CD45&token=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa&host=1.2.3.4&port=0").is_err());
    }

    #[test]
    fn discovery_probe_and_reply_round_trip() {
        assert_eq!(parse_probe(&build_probe("ABCD2345")), Some("ABCD2345"));
        assert_eq!(parse_probe("other"), None);
        let ticket = format_ticket(&SyncTicket {
            version: SYNC_TICKET_VERSION,
            code: "AB23CD45".into(),
            token: "a".repeat(32),
            host: "192.168.1.5".into(),
            port: 8080,
            alt_hosts: Vec::new(),
        });
        assert_eq!(parse_reply(&build_reply(&ticket)), Some(ticket.as_str()));
        assert_eq!(parse_reply("VGCREP2 TICKET file:///etc/passwd"), None);
    }

    #[test]
    fn payload_limit_and_schema_are_enforced() {
        assert!(validate_payload(&vec![0u8; SYNC_MAX_PAYLOAD_BYTES + 1]).is_err());
        let mut bundle = empty_bundle();
        bundle.schema = 99;
        assert!(validate_bundle(&bundle).is_err());
    }

    #[tokio::test]
    async fn loopback_server_serves_once_and_rejects_a_bad_token() {
        let manager = SyncManager::new();
        let session = manager
            .start_loopback(empty_bundle(), 30)
            .expect("start loopback");
        let ticket = parse_ticket(&session.ticket).expect("ticket");
        let url = ticket_http_url(&ticket);

        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(2))
            .build()
            .expect("test client");
        let forbidden = client
            .get(&url)
            .header("Authorization", format!("Bearer {}", "0".repeat(32)))
            .send()
            .await
            .expect("forbidden request");
        assert_eq!(forbidden.status().as_u16(), 401);

        let missing = client
            .get(&url)
            .send()
            .await
            .expect("unauthenticated request");
        assert_eq!(missing.status().as_u16(), 401);

        let fetched = fetch_bundle(&session.ticket).await.expect("fetch bundle");
        assert_eq!(fetched.schema, SYNC_SCHEMA);

        // The temporary server stops after the first successful transfer. A
        // second request either finds the socket closed or gets 409 while the
        // worker is still shutting down; it must never receive the payload.
        if let Ok(second) = client
            .get(&url)
            .header("Authorization", format!("Bearer {}", ticket.token))
            .send()
            .await
        {
            assert_ne!(second.status().as_u16(), 200);
        }
        assert_eq!(
            manager.status(&session.code).unwrap().state,
            SyncState::Received
        );
        manager.mark_imported(&session.code).unwrap();
        assert_eq!(
            manager.status(&session.code).unwrap().state,
            SyncState::Imported
        );
    }

    #[tokio::test]
    async fn fetch_ticket_returns_the_bundle_and_honours_the_token() {
        let manager = SyncManager::new();
        let session = manager
            .start_loopback(empty_bundle(), 30)
            .expect("start loopback");
        let fetched = fetch_bundle(&session.ticket).await.expect("fetch ticket");
        assert_eq!(
            fetched.settings.get("language").map(String::as_str),
            Some("es")
        );
    }

    #[test]
    fn tickets_carry_alternative_hosts_and_old_tickets_still_parse() {
        let ticket = SyncTicket {
            version: SYNC_TICKET_VERSION,
            code: "AB23CD45".into(),
            token: "b".repeat(32),
            host: "192.168.1.10".into(),
            port: 50000,
            alt_hosts: vec!["10.0.0.4".into()],
        };
        let encoded = format_ticket(&ticket);
        assert!(encoded.ends_with("&alt=10.0.0.4"));
        assert_eq!(parse_ticket(&encoded).unwrap(), ticket);
        let old = "vgcreporter://sync?v=3&code=AB23CD45&token=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb&host=192.168.1.10&port=50000";
        assert!(parse_ticket(old).unwrap().alt_hosts.is_empty());
    }

    #[test]
    fn lan_addresses_skip_vpn_and_link_local_and_put_the_routed_one_first() {
        let listed = vec![
            Ipv4Addr::new(169, 254, 128, 16),
            Ipv4Addr::new(100, 121, 86, 23),
            Ipv4Addr::new(172, 20, 0, 1),
            Ipv4Addr::new(192, 168, 1, 10),
            Ipv4Addr::LOCALHOST,
        ];
        assert_eq!(
            order_lan_addresses(None, listed.clone()),
            vec![Ipv4Addr::new(192, 168, 1, 10), Ipv4Addr::new(172, 20, 0, 1)]
        );
        assert_eq!(
            order_lan_addresses(Some(Ipv4Addr::new(172, 20, 0, 1)), listed)[0],
            Ipv4Addr::new(172, 20, 0, 1)
        );
        assert!(order_lan_addresses(Some(Ipv4Addr::new(100, 121, 86, 23)), vec![]).is_empty());
    }

    #[test]
    fn discovery_reaches_the_subnet_even_without_broadcast() {
        let targets = discovery_targets(&[Ipv4Addr::new(192, 168, 1, 10)]);
        assert_eq!(targets[0], Ipv4Addr::BROADCAST);
        assert!(targets.contains(&Ipv4Addr::new(192, 168, 1, 255)));
        assert!(targets.contains(&Ipv4Addr::new(192, 168, 1, 37)));
        assert!(!targets.contains(&Ipv4Addr::new(192, 168, 1, 10)));
        assert_eq!(targets.len(), 2 + 253);
    }

    #[test]
    fn the_code_reply_puts_the_prober_subnet_first() {
        let ticket = SyncTicket {
            version: SYNC_TICKET_VERSION,
            code: "AB23CD45".into(),
            token: "c".repeat(32),
            host: "10.0.0.4".into(),
            port: 50000,
            alt_hosts: vec!["192.168.1.10".into()],
        };
        let reply = ticket_for_peer(&ticket, Ipv4Addr::new(192, 168, 1, 77));
        assert_eq!(reply.host, "192.168.1.10");
        assert_eq!(reply.alt_hosts, vec!["10.0.0.4".to_string()]);
    }

    /// 0.8.0–0.9.6: the sender answered the code with the bare HTTP URL and
    /// the receiver threw it away, so sync by code never worked.
    #[tokio::test]
    async fn sync_by_code_finds_the_sender_and_fetches_the_bundle() {
        let manager = SyncManager::new();
        let port = 47_891;
        let session = manager
            .start_inner(
                empty_bundle(),
                None,
                &["127.0.0.1".to_string()],
                30,
                Some(port),
            )
            .expect("start with discovery");
        let code = session.code.clone();
        let ticket = tokio::task::spawn_blocking(move || {
            discover_ticket(&code, port, &[Ipv4Addr::LOCALHOST])
        })
        .await
        .unwrap()
        .expect("the sender answers the code");
        let bundle = fetch_bundle(&ticket).await.expect("fetch by code");
        assert_eq!(
            bundle.settings.get("language").map(String::as_str),
            Some("es")
        );
    }

    #[tokio::test]
    async fn fetch_tries_the_alternative_hosts_when_the_first_fails() {
        let manager = SyncManager::new();
        let session = manager.start_loopback(empty_bundle(), 30).expect("start");
        let mut ticket = parse_ticket(&session.ticket).unwrap();
        ticket.alt_hosts = vec![ticket.host.clone()];
        ticket.host = "0.0.0.1".into();
        let bundle = fetch_bundle(&format_ticket(&ticket))
            .await
            .expect("falls back");
        assert_eq!(bundle.schema, SYNC_SCHEMA);
    }

    #[test]
    fn errors_are_codes_the_ui_translates() {
        let code = |error: AppError| match error {
            AppError::Sync(code) => code,
            other => panic!("expected a sync code, got {other:?}"),
        };
        assert_eq!(code(normalize_code("x").unwrap_err()), "code_invalid");
        assert_eq!(code(parse_ticket("hello").unwrap_err()), "ticket_invalid");
        assert_eq!(
            code(parse_ticket("vgcreporter://sync?v=2&code=AB23CD45").unwrap_err()),
            "version_mismatch"
        );
    }

    /// Real network: announces this machine's LAN addresses, finds the
    /// session by code through the /24 sweep and fetches over the LAN IP.
    /// `cargo test --lib live_lan_sync -- --ignored --nocapture`
    #[tokio::test]
    #[ignore]
    async fn live_lan_sync_round_trip() {
        let own = lan_addresses();
        println!("lan addresses: {own:?}");
        assert!(!own.is_empty(), "no LAN address");
        let hosts: Vec<String> = own.iter().map(Ipv4Addr::to_string).collect();
        let manager = SyncManager::new();
        let session = manager
            .start_inner(empty_bundle(), None, &hosts, 30, Some(DISCOVERY_PORT))
            .expect("start");
        println!(
            "ticket: {}",
            session.ticket.split("&token=").next().unwrap_or_default()
        );
        let code = session.code.clone();
        let started = Instant::now();
        let ticket = tokio::task::spawn_blocking(move || {
            discover_ticket(&code, DISCOVERY_PORT, &discovery_targets(&own))
        })
        .await
        .unwrap()
        .expect("found by code over the LAN");
        println!("discovered in {:?}", started.elapsed());
        let bundle = fetch_bundle(&ticket).await.expect("fetched over the LAN");
        assert_eq!(bundle.schema, SYNC_SCHEMA);
    }
}
