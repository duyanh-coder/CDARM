use serde::{Deserialize, Serialize};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HostPermissions {
    pub mouse_keyboard: bool,
    pub clipboard: bool,
    pub file_transfer: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct HostInfoDto {
    pub id: String,
    pub pin: String,
    pub local_ip: String,
    pub relay_addr: String,
    pub relay_connected: bool,
    pub os: &'static str,
    pub agent_running: bool,
    pub unattended_enabled: bool,
    pub unattended_password_set: bool,
    pub auto_accept: bool,
    pub auto_start: bool,
    pub permissions: HostPermissions,
}

pub struct AppStateInner {
    pub id: String,
    pub pin: String,
    pub relay_addr: String,
    pub relay_connected: bool,
    pub agent_running: bool,
    pub unattended_enabled: bool,
    pub unattended_password_hash: Option<u64>,
    pub auto_accept: bool,
    pub auto_start: bool,
    pub permissions: HostPermissions,
}

pub struct AppState(pub Arc<Mutex<AppStateInner>>);

impl AppState {
    pub fn new() -> Self {
        Self(Arc::new(Mutex::new(AppStateInner {
            id: generate_device_id(),
            pin: generate_pin(),
            relay_addr: String::new(),
            relay_connected: false,
            agent_running: true,
            unattended_enabled: false,
            unattended_password_hash: None,
            auto_accept: false,
            auto_start: true,
            permissions: HostPermissions {
                mouse_keyboard: true,
                clipboard: true,
                file_transfer: true,
            },
        })))
    }
}

pub fn current_os() -> &'static str {
    #[cfg(target_os = "windows")]
    {
        "windows"
    }
    #[cfg(target_os = "macos")]
    {
        "macos"
    }
    #[cfg(target_os = "android")]
    {
        "android"
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "android")))]
    {
        "other"
    }
}

/// Lấy địa chỉ IP LAN hiện tại của máy (không gửi gói tin ra ngoài).
pub fn get_local_lan_ip() -> String {
    if let Ok(sock) = std::net::UdpSocket::bind("0.0.0.0:0") {
        if sock.connect("8.8.8.8:80").is_ok() {
            if let Ok(addr) = sock.local_addr() {
                return addr.ip().to_string();
            }
        }
    }
    "127.0.0.1".to_string()
}

/// Sinh mã 9 chữ số dựa trên hostname + thời gian khởi tạo (sẽ lưu persistent ở Giai đoạn 5).
pub fn generate_device_id() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(482_910_357);
    let num = ((nanos % 900_000_000) + 100_000_000) as u64;
    let s = num.to_string();
    format!("{} {} {}", &s[0..3], &s[3..6], &s[6..9])
}

/// Sinh mã PIN 6 ký tự dễ đọc (loại bỏ ký tự dễ nhầm 0/O, 1/I).
pub fn generate_pin() -> String {
    const CHARS: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let mut seed = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(0x5EED_1234);

    let mut pin = String::with_capacity(6);
    for _ in 0..6 {
        seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        let idx = ((seed >> 32) as usize) % CHARS.len();
        pin.push(CHARS[idx] as char);
    }
    pin
}

/// Hash tạm thời cho Unattended Password (không lưu plaintext).
pub fn hash_secret(secret: &str) -> u64 {
    let mut hash: u64 = 0xcbf29ce484222325;
    for byte in secret.as_bytes() {
        hash ^= *byte as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}
