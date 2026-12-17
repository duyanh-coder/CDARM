//! Networking, UDP LAN Discovery & E2EE Session Transport (ChaCha20-Poly1305).

use crate::capture::{capture_jpeg_frame, QualityMode, VideoFramePayload};
use crate::input::{inject_remote_input, RemoteInputEvent};
use crate::state::{current_os, hash_secret};
use chacha20poly1305::{
    aead::{Aead, KeyInit},
    ChaCha20Poly1305, Key, Nonce,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::net::SocketAddr;
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream, UdpSocket};
use tokio::sync::{mpsc, oneshot, Mutex};

pub const DEFAULT_SIGNALING_PORT: u16 = 21115;
pub const DEFAULT_DISCOVERY_PORT: u16 = 21116;

const MSG_VIDEO_FRAME: u8 = 1;
const MSG_INPUT_EVENT: u8 = 2;
const MSG_PING: u8 = 3;
const MSG_CLIPBOARD: u8 = 4;
const MSG_FILE_TRANSFER: u8 = 5;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileTransferPayload {
    pub file_name: String,
    pub size: usize,
    pub data_base64: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileReceivedEvent {
    pub file_name: String,
    pub saved_path: String,
    pub size: usize,
}

#[derive(Debug, Clone)]
pub enum OutboundPacket {
    Input(RemoteInputEvent),
    Clipboard(String),
    File(FileTransferPayload),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LanPeerInfo {
    pub id: String,
    pub name: String,
    pub os: String,
    pub ip: String,
    pub port: u16,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IncomingRequestPayload {
    pub request_id: String,
    pub caller_id: String,
    pub caller_name: String,
    pub caller_os: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct AuthChallenge {
    host_id: String,
    host_os: String,
    nonce: [u8; 16],
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct AuthResponse {
    caller_id: String,
    caller_name: String,
    caller_os: String,
    secret: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct AuthDecision {
    accepted: bool,
    reason: String,
}

pub struct NetworkManagerInner {
    pub pending_requests: HashMap<String, oneshot::Sender<bool>>,
    pub client_outbound_tx: Option<mpsc::Sender<OutboundPacket>>,
    pub client_disconnect_tx: Option<oneshot::Sender<()>>,
}

pub struct NetworkState(pub Arc<Mutex<NetworkManagerInner>>);

impl NetworkState {
    pub fn new() -> Self {
        Self(Arc::new(Mutex::new(NetworkManagerInner {
            pending_requests: HashMap::new(),
            client_outbound_tx: None,
            client_disconnect_tx: None,
        })))
    }
}

/// Làm sạch tên file và lưu vào thư mục `Downloads/CDARM`.
pub fn save_received_file(file_name: &str, data_base64: &str) -> Result<String, String> {
    use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
    let clean_name = std::path::Path::new(file_name)
        .file_name()
        .and_then(|s| s.to_str())
        .filter(|s| !s.is_empty())
        .unwrap_or("received_file.bin");

    let base_dir = std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| std::path::PathBuf::from("."))
        .join("Downloads")
        .join("CDARM");

    std::fs::create_dir_all(&base_dir).map_err(|e| format!("Cannot create Downloads/CDARM: {e}"))?;
    let bytes = BASE64
        .decode(data_base64)
        .map_err(|e| format!("Invalid base64 file data: {e}"))?;

    let dest = base_dir.join(clean_name);
    std::fs::write(&dest, &bytes).map_err(|e| format!("Cannot write file: {e}"))?;
    Ok(dest.to_string_lossy().to_string())
}

/// Sinh khóa phiên 256-bit từ secret (PIN/Password) và nonce ngẫu nhiên.
pub fn derive_session_key(secret: &str, nonce: &[u8; 16]) -> [u8; 32] {
    let mut hasher = Sha256::new();
    hasher.update(b"CDARM-E2EE-V1:");
    hasher.update(secret.as_bytes());
    hasher.update(nonce);
    let digest = hasher.finalize();
    let mut key = [0u8; 32];
    key.copy_from_slice(&digest);
    key
}

fn seq_to_nonce(seq: u64, direction: u8) -> [u8; 12] {
    let mut n = [0u8; 12];
    n[0] = direction;
    n[4..12].copy_from_slice(&seq.to_be_bytes());
    n
}

pub fn encrypt_packet(key: &[u8; 32], seq: u64, direction: u8, plaintext: &[u8]) -> Result<Vec<u8>, String> {
    let cipher = ChaCha20Poly1305::new(Key::from_slice(key));
    let nonce_bytes = seq_to_nonce(seq, direction);
    cipher
        .encrypt(Nonce::from_slice(&nonce_bytes), plaintext)
        .map_err(|_| "AEAD encryption failed".to_string())
}

pub fn decrypt_packet(key: &[u8; 32], seq: u64, direction: u8, ciphertext: &[u8]) -> Result<Vec<u8>, String> {
    let cipher = ChaCha20Poly1305::new(Key::from_slice(key));
    let nonce_bytes = seq_to_nonce(seq, direction);
    cipher
        .decrypt(Nonce::from_slice(&nonce_bytes), ciphertext)
        .map_err(|_| "AEAD decryption failed (invalid key or tampered packet)".to_string())
}

async fn read_line_exact(stream: &mut TcpStream) -> Result<String, String> {
    let mut buf = Vec::with_capacity(256);
    let mut byte = [0u8; 1];
    loop {
        let n = stream.read(&mut byte).await.map_err(|e| e.to_string())?;
        if n == 0 {
            return Err("EOF before newline".to_string());
        }
        if byte[0] == b'\n' {
            break;
        }
        if buf.len() >= 8192 {
            return Err("Control line too long".to_string());
        }
        buf.push(byte[0]);
    }
    String::from_utf8(buf).map_err(|e| e.to_string())
}

async fn write_plain_msg<T: Serialize>(stream: &mut TcpStream, msg: &T) -> Result<(), String> {
    let bytes = serde_json::to_vec(msg).map_err(|e| e.to_string())?;
    let len = (bytes.len() as u32).to_be_bytes();
    stream.write_all(&len).await.map_err(|e| e.to_string())?;
    stream.write_all(&bytes).await.map_err(|e| e.to_string())?;
    Ok(())
}

async fn read_plain_msg<T: for<'de> Deserialize<'de>>(stream: &mut TcpStream) -> Result<T, String> {
    let mut len_buf = [0u8; 4];
    stream.read_exact(&mut len_buf).await.map_err(|e| e.to_string())?;
    let len = u32::from_be_bytes(len_buf) as usize;
    if len > 256 * 1024 {
        return Err("Control message too large".to_string());
    }
    let mut buf = vec![0u8; len];
    stream.read_exact(&mut buf).await.map_err(|e| e.to_string())?;
    serde_json::from_slice(&buf).map_err(|e| e.to_string())
}

async fn write_encrypted_frame<W: AsyncWriteExt + Unpin>(
    writer: &mut W,
    key: &[u8; 32],
    seq: u64,
    direction: u8,
    msg_type: u8,
    payload: &[u8],
) -> Result<(), String> {
    let mut plain = Vec::with_capacity(1 + payload.len());
    plain.push(msg_type);
    plain.extend_from_slice(payload);
    let cipher = encrypt_packet(key, seq, direction, &plain)?;
    let len = (cipher.len() as u32).to_be_bytes();
    writer.write_all(&len).await.map_err(|e| e.to_string())?;
    writer.write_all(&cipher).await.map_err(|e| e.to_string())?;
    Ok(())
}

async fn read_encrypted_frame<R: AsyncReadExt + Unpin>(
    reader: &mut R,
    key: &[u8; 32],
    seq: u64,
    direction: u8,
) -> Result<(u8, Vec<u8>), String> {
    let mut len_buf = [0u8; 4];
    reader.read_exact(&mut len_buf).await.map_err(|e| e.to_string())?;
    let len = u32::from_be_bytes(len_buf) as usize;
    if len > 16 * 1024 * 1024 {
        return Err("Encrypted frame too large".to_string());
    }
    let mut buf = vec![0u8; len];
    reader.read_exact(&mut buf).await.map_err(|e| e.to_string())?;
    let plain = decrypt_packet(key, seq, direction, &buf)?;
    if plain.is_empty() {
        return Err("Empty decrypted frame".to_string());
    }
    Ok((plain[0], plain[1..].to_vec()))
}

fn gen_nonce_16() -> [u8; 16] {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0x1234_5678_9ABC_DEF0);
    nanos.to_le_bytes()
}

/// Khởi chạy Host TCP Listener (21115) & UDP LAN Discovery Responder (21116).
pub fn start_host_network(
    app: AppHandle,
    app_state: Arc<std::sync::Mutex<crate::state::AppStateInner>>,
    net_state: Arc<Mutex<NetworkManagerInner>>,
) {
    // UDP Discovery Beacon
    let state_udp = Arc::clone(&app_state);
    tauri::async_runtime::spawn(async move {
        let Ok(sock) = UdpSocket::bind(("0.0.0.0", DEFAULT_DISCOVERY_PORT)).await else {
            return;
        };
        let mut buf = [0u8; 512];
        loop {
            let Ok((len, addr)) = sock.recv_from(&mut buf).await else {
                continue;
            };
            if &buf[..len] == b"CDARM_DISCOVER" {
                let (id, running) = state_udp
                    .lock()
                    .map(|g| (g.id.clone(), g.agent_running))
                    .unwrap_or_default();
                if !running {
                    continue;
                }
                let reply = serde_json::json!({
                    "id": id,
                    "name": format!("CDARM ({})", current_os()),
                    "os": current_os(),
                    "port": DEFAULT_SIGNALING_PORT
                });
                if let Ok(bytes) = serde_json::to_vec(&reply) {
                    let _ = sock.send_to(&bytes, addr).await;
                }
            }
        }
    });

    // TCP Host Session Listener (LAN Direct)
    let app_tcp = app.clone();
    let state_tcp = Arc::clone(&app_state);
    let net_tcp = Arc::clone(&net_state);
    tauri::async_runtime::spawn(async move {
        let Ok(listener) = TcpListener::bind(("0.0.0.0", DEFAULT_SIGNALING_PORT)).await else {
            return;
        };
        loop {
            let Ok((stream, addr)) = listener.accept().await else {
                continue;
            };
            let app_c = app_tcp.clone();
            let state_c = Arc::clone(&state_tcp);
            let net_c = Arc::clone(&net_tcp);
            tauri::async_runtime::spawn(async move {
                let _ = handle_incoming_peer(stream, addr, app_c, state_c, net_c).await;
            });
        }
    });

    // Relay Host Registration Loop (Internet / Cross-NAT via cdarm-relay)
    tauri::async_runtime::spawn(async move {
        loop {
            let (relay_addr, device_id, running) = app_state
                .lock()
                .map(|g| (g.relay_addr.trim().to_string(), g.id.replace(' ', ""), g.agent_running))
                .unwrap_or_default();

            if relay_addr.is_empty() || !running {
                if let Ok(mut g) = app_state.lock() {
                    g.relay_connected = false;
                }
                tokio::time::sleep(Duration::from_secs(2)).await;
                continue;
            }

            let target = if relay_addr.contains(':') {
                relay_addr
            } else {
                format!("{relay_addr}:21117")
            };

            if let Ok(Ok(mut stream)) =
                tokio::time::timeout(Duration::from_secs(5), TcpStream::connect(&target)).await
            {
                let reg_msg = serde_json::json!({
                    "action": "register_host",
                    "device_id": device_id
                });
                let line_out = format!("{reg_msg}\n");
                if stream.write_all(line_out.as_bytes()).await.is_ok() {
                    if let Ok(ack_line) = read_line_exact(&mut stream).await {
                        let ok = serde_json::from_str::<serde_json::Value>(ack_line.trim())
                            .map(|v| v["ok"].as_bool().unwrap_or(false))
                            .unwrap_or(false);
                        if ok {
                            if let Ok(mut g) = app_state.lock() {
                                g.relay_connected = true;
                            }
                            let fallback_addr: SocketAddr = "0.0.0.0:0".parse().unwrap();
                            let _ = handle_incoming_peer(
                                stream,
                                fallback_addr,
                                app.clone(),
                                Arc::clone(&app_state),
                                Arc::clone(&net_state),
                            )
                            .await;
                        }
                    }
                }
            }
            if let Ok(mut g) = app_state.lock() {
                g.relay_connected = false;
            }
            tokio::time::sleep(Duration::from_secs(2)).await;
        }
    });
}

async fn handle_incoming_peer(
    mut stream: TcpStream,
    _addr: SocketAddr,
    app: AppHandle,
    app_state: Arc<std::sync::Mutex<crate::state::AppStateInner>>,
    net_state: Arc<Mutex<NetworkManagerInner>>,
) -> Result<(), String> {
    let nonce = gen_nonce_16();
    let host_id = app_state
        .lock()
        .map(|g| g.id.clone())
        .unwrap_or_else(|_| "000 000 000".to_string());

    write_plain_msg(
        &mut stream,
        &AuthChallenge {
            host_id,
            host_os: current_os().to_string(),
            nonce,
        },
    )
    .await?;

    let resp: AuthResponse = read_plain_msg(&mut stream).await?;

    let (agent_running, pin_ok, unattended_ok, auto_accept) = {
        let g = app_state.lock().map_err(|_| "State poisoned".to_string())?;
        let pin_match = !resp.secret.is_empty() && resp.secret == g.pin;
        let unattended_match = g.unattended_enabled
            && g.unattended_password_hash
                .map(|h| hash_secret(resp.secret.trim()) == h)
                .unwrap_or(false);
        (g.agent_running, pin_match, unattended_match, g.auto_accept)
    };

    if !agent_running {
        let _ = write_plain_msg(
            &mut stream,
            &AuthDecision {
                accepted: false,
                reason: "Host background agent is paused".to_string(),
            },
        )
        .await;
        return Ok(());
    }

    if !pin_ok && !unattended_ok {
        let _ = write_plain_msg(
            &mut stream,
            &AuthDecision {
                accepted: false,
                reason: "Invalid PIN / Password".to_string(),
            },
        )
        .await;
        return Ok(());
    }

    // Nếu Unattended khớp hoặc bật Auto-Accept -> chấp nhận tự động; ngược lại hỏi người dùng trên Host UI
    let accepted = if unattended_ok || auto_accept {
        true
    } else {
        let req_id = format!("req-{}", u128::from_le_bytes(nonce));
        let (tx, rx) = oneshot::channel::<bool>();
        {
            let mut net = net_state.lock().await;
            net.pending_requests.insert(req_id.clone(), tx);
        }
        let _ = app.emit(
            "cdarm://incoming-request",
            IncomingRequestPayload {
                request_id: req_id.clone(),
                caller_id: resp.caller_id.clone(),
                caller_name: resp.caller_name.clone(),
                caller_os: resp.caller_os.clone(),
            },
        );
        match tokio::time::timeout(Duration::from_secs(30), rx).await {
            Ok(Ok(ans)) => ans,
            _ => {
                let mut net = net_state.lock().await;
                net.pending_requests.remove(&req_id);
                false
            }
        }
    };

    if !accepted {
        let _ = write_plain_msg(
            &mut stream,
            &AuthDecision {
                accepted: false,
                reason: "Connection rejected by Host".to_string(),
            },
        )
        .await;
        return Ok(());
    }

    write_plain_msg(
        &mut stream,
        &AuthDecision {
            accepted: true,
            reason: "OK".to_string(),
        },
    )
    .await?;

    let session_key = derive_session_key(&resp.secret, &nonce);
    let (mut reader, mut writer) = stream.into_split();

    // Task 1: Đọc Input, Clipboard & File từ Client (direction = 2)
    let state_in = Arc::clone(&app_state);
    let app_in = app.clone();
    let recv_task = tokio::spawn(async move {
        let mut seq: u64 = 0;
        loop {
            let Ok((msg_type, payload)) = read_encrypted_frame(&mut reader, &session_key, seq, 2).await else {
                break;
            };
            seq += 1;
            let (running, allow_input, allow_clip, allow_file) = state_in
                .lock()
                .map(|g| {
                    (
                        g.agent_running,
                        g.permissions.mouse_keyboard,
                        g.permissions.clipboard,
                        g.permissions.file_transfer,
                    )
                })
                .unwrap_or((false, false, false, false));

            if !running {
                continue;
            }

            if msg_type == MSG_INPUT_EVENT && allow_input {
                if let Ok(ev) = serde_json::from_slice::<RemoteInputEvent>(&payload) {
                    let _ = tokio::task::spawn_blocking(move || inject_remote_input(ev)).await;
                }
            } else if msg_type == MSG_CLIPBOARD && allow_clip {
                if let Ok(text) = String::from_utf8(payload) {
                    let _ = app_in.emit("cdarm://clipboard-update", text);
                }
            } else if msg_type == MSG_FILE_TRANSFER && allow_file {
                if let Ok(file_msg) = serde_json::from_slice::<FileTransferPayload>(&payload) {
                    if let Ok(saved_path) = save_received_file(&file_msg.file_name, &file_msg.data_base64) {
                        let _ = app_in.emit(
                            "cdarm://file-received",
                            FileReceivedEvent {
                                file_name: file_msg.file_name,
                                saved_path,
                                size: file_msg.size,
                            },
                        );
                    }
                }
            }
        }
    });

    // Task 2: Stream màn hình Host gửi tới Client (direction = 1)
    let mut seq_out: u64 = 0;
    loop {
        if recv_task.is_finished() {
            break;
        }
        let still_running = app_state.lock().map(|g| g.agent_running).unwrap_or(false);
        if !still_running {
            break;
        }

        let frame_res = tokio::task::spawn_blocking(|| capture_jpeg_frame(0, QualityMode::Auto)).await;
        if let Ok(Ok((width, height, data_url))) = frame_res {
            let payload = VideoFramePayload {
                display_index: 0,
                width,
                height,
                fps: 20,
                data_url,
            };
            if let Ok(bytes) = serde_json::to_vec(&payload) {
                if write_encrypted_frame(&mut writer, &session_key, seq_out, 1, MSG_VIDEO_FRAME, &bytes)
                    .await
                    .is_err()
                {
                    break;
                }
                seq_out += 1;
            }
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }

    recv_task.abort();
    Ok(())
}

/// Quét các máy CDARM đang mở trong mạng LAN qua UDP Broadcast (port 21116).
pub async fn discover_lan_peers(local_id: String) -> Result<Vec<LanPeerInfo>, String> {
    let sock = UdpSocket::bind("0.0.0.0:0").await.map_err(|e| e.to_string())?;
    sock.set_broadcast(true).map_err(|e| e.to_string())?;
    let _ = sock
        .send_to(b"CDARM_DISCOVER", ("255.255.255.255", DEFAULT_DISCOVERY_PORT))
        .await;

    let mut peers = Vec::new();
    let mut seen_ips = HashMap::new();
    let mut buf = [0u8; 1024];
    let deadline = tokio::time::Instant::now() + Duration::from_millis(450);

    while tokio::time::Instant::now() < deadline {
        let rem = deadline.saturating_duration_since(tokio::time::Instant::now());
        match tokio::time::timeout(rem, sock.recv_from(&mut buf)).await {
            Ok(Ok((len, addr))) => {
                if let Ok(val) = serde_json::from_slice::<serde_json::Value>(&buf[..len]) {
                    let id = val["id"].as_str().unwrap_or_default().to_string();
                    if id.is_empty() || id == local_id {
                        continue;
                    }
                    let ip = addr.ip().to_string();
                    if seen_ips.insert(ip.clone(), true).is_none() {
                        peers.push(LanPeerInfo {
                            id,
                            name: val["name"].as_str().unwrap_or("CDARM LAN Peer").to_string(),
                            os: val["os"].as_str().unwrap_or("windows").to_string(),
                            ip,
                            port: val["port"].as_u64().unwrap_or(DEFAULT_SIGNALING_PORT as u64) as u16,
                        });
                    }
                }
            }
            _ => break,
        }
    }

    Ok(peers)
}

/// Kết nối Client tới một máy Host qua IP/Host:Port hoặc qua Relay Server (nếu dùng mã 9 số) và bắt đầu nhận luồng video mã hóa E2EE.
pub async fn connect_remote_peer(
    app: AppHandle,
    net_state: Arc<Mutex<NetworkManagerInner>>,
    target_addr: String,
    caller_id: String,
    secret: String,
    relay_addr: Option<String>,
) -> Result<(), String> {
    let mut stream = if let Some(relay) = relay_addr.filter(|r| !r.trim().is_empty()) {
        let relay_target = if relay.contains(':') {
            relay
        } else {
            format!("{relay}:21117")
        };
        let mut relay_stream = tokio::time::timeout(Duration::from_secs(6), TcpStream::connect(&relay_target))
            .await
            .map_err(|_| format!("Relay timeout ({relay_target})"))?
            .map_err(|e| format!("Failed to connect to Relay {relay_target}: {e}"))?;

        let req = serde_json::json!({
            "action": "connect_to_host",
            "target_id": target_addr.replace(' ', "")
        });
        relay_stream
            .write_all(format!("{req}\n").as_bytes())
            .await
            .map_err(|e| e.to_string())?;
        let ack = read_line_exact(&mut relay_stream).await?;
        let ack_val: serde_json::Value = serde_json::from_str(ack.trim()).map_err(|e| e.to_string())?;
        if !ack_val["ok"].as_bool().unwrap_or(false) {
            return Err(ack_val["message"].as_str().unwrap_or("Relay rejected").to_string());
        }
        relay_stream
    } else {
        let addr = if target_addr.contains(':') {
            target_addr
        } else {
            format!("{target_addr}:{DEFAULT_SIGNALING_PORT}")
        };
        tokio::time::timeout(Duration::from_secs(5), TcpStream::connect(&addr))
            .await
            .map_err(|_| "Connection timed out".to_string())?
            .map_err(|e| format!("Failed to connect to {addr}: {e}"))?
    };

    let challenge: AuthChallenge = read_plain_msg(&mut stream).await?;
    write_plain_msg(
        &mut stream,
        &AuthResponse {
            caller_id,
            caller_name: format!("CDARM Client ({})", current_os()),
            caller_os: current_os().to_string(),
            secret: secret.clone(),
        },
    )
    .await?;

    let decision: AuthDecision = read_plain_msg(&mut stream).await?;
    if !decision.accepted {
        return Err(decision.reason);
    }

    let session_key = derive_session_key(&secret, &challenge.nonce);
    let (mut reader, mut writer) = stream.into_split();

    let (out_tx, mut out_rx) = mpsc::channel::<OutboundPacket>(128);
    let (disc_tx, mut disc_rx) = oneshot::channel::<()>();

    {
        let mut net = net_state.lock().await;
        net.client_outbound_tx = Some(out_tx);
        net.client_disconnect_tx = Some(disc_tx);
    }

    // Tách Reader và Writer thành 2 task độc lập để KHÔNG BAO GIỜ bị hủy ngang khi đang đọc frame (fix lỗi chuột chỉ di chuyển 1 lần)
    let net_cleanup = Arc::clone(&net_state);
    let writer_handle = tauri::async_runtime::spawn(async move {
        let mut seq_out: u64 = 0;
        loop {
            tokio::select! {
                _ = &mut disc_rx => {
                    break;
                }
                maybe_pkt = out_rx.recv() => {
                    let Some(pkt) = maybe_pkt else { break; };
                    let (msg_type, bytes_res) = match pkt {
                        OutboundPacket::Input(ev) => (MSG_INPUT_EVENT, serde_json::to_vec(&ev).map_err(|e| e.to_string())),
                        OutboundPacket::Clipboard(text) => (MSG_CLIPBOARD, Ok(text.into_bytes())),
                        OutboundPacket::File(file) => (MSG_FILE_TRANSFER, serde_json::to_vec(&file).map_err(|e| e.to_string())),
                    };
                    if let Ok(bytes) = bytes_res {
                        if write_encrypted_frame(&mut writer, &session_key, seq_out, 2, msg_type, &bytes).await.is_err() {
                            break;
                        }
                        seq_out += 1;
                    }
                }
            }
        }
    });

    tauri::async_runtime::spawn(async move {
        let mut seq_in: u64 = 0;
        loop {
            match read_encrypted_frame(&mut reader, &session_key, seq_in, 1).await {
                Ok((MSG_VIDEO_FRAME, payload)) => {
                    seq_in += 1;
                    if let Ok(video) = serde_json::from_slice::<VideoFramePayload>(&payload) {
                        let _ = app.emit("cdarm://video-frame", video);
                    }
                }
                Ok((MSG_PING, _)) => {
                    seq_in += 1;
                }
                _ => break,
            }
        }
        writer_handle.abort();
        let mut net = net_cleanup.lock().await;
        net.client_outbound_tx = None;
        net.client_disconnect_tx = None;
    });

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn e2ee_roundtrip_and_tamper_check() {
        let nonce = [7u8; 16];
        let key = derive_session_key("A7K9P2", &nonce);
        let msg = b"CDARM_SECRET_FRAME_DATA";
        let encrypted = encrypt_packet(&key, 0, 1, msg).expect("encrypt");
        assert_ne!(encrypted.as_slice(), msg);

        let decrypted = decrypt_packet(&key, 0, 1, &encrypted).expect("decrypt");
        assert_eq!(decrypted.as_slice(), msg);

        // Sai sequence hoặc sai key đều phải lỗi
        assert!(decrypt_packet(&key, 1, 1, &encrypted).is_err());
        let wrong_key = derive_session_key("WRONG", &nonce);
        assert!(decrypt_packet(&wrong_key, 0, 1, &encrypted).is_err());
    }
}
