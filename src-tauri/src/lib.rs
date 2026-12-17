pub mod capture;
pub mod input;
pub mod network;
pub mod state;
pub mod tray;

use capture::{CaptureStreamManager, DisplayInfo, QualityMode, VideoFramePayload};
use input::{inject_remote_input, RemoteInputEvent};
use network::{FileTransferPayload, LanPeerInfo, NetworkState, OutboundPacket};
use state::{
    current_os, generate_pin, get_local_lan_ip, hash_secret, AppState, HostInfoDto, HostPermissions,
};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager, State};

pub struct CaptureState(pub Mutex<CaptureStreamManager>);

fn to_dto(inner: &state::AppStateInner) -> HostInfoDto {
    HostInfoDto {
        id: inner.id.clone(),
        pin: inner.pin.clone(),
        local_ip: get_local_lan_ip(),
        relay_addr: inner.relay_addr.clone(),
        relay_connected: inner.relay_connected,
        os: current_os(),
        agent_running: inner.agent_running,
        unattended_enabled: inner.unattended_enabled,
        unattended_password_set: inner.unattended_password_hash.is_some(),
        auto_accept: inner.auto_accept,
        auto_start: inner.auto_start,
        permissions: inner.permissions.clone(),
    }
}

#[tauri::command]
fn get_host_info(state: State<'_, AppState>) -> Result<HostInfoDto, String> {
    let guard = state.0.lock().map_err(|_| "State lock poisoned".to_string())?;
    Ok(to_dto(&guard))
}

#[tauri::command]
fn refresh_pin(state: State<'_, AppState>) -> Result<HostInfoDto, String> {
    let mut guard = state.0.lock().map_err(|_| "State lock poisoned".to_string())?;
    guard.pin = generate_pin();
    Ok(to_dto(&guard))
}

#[tauri::command]
fn set_agent_running(running: bool, state: State<'_, AppState>) -> Result<HostInfoDto, String> {
    let mut guard = state.0.lock().map_err(|_| "State lock poisoned".to_string())?;
    guard.agent_running = running;
    Ok(to_dto(&guard))
}

#[tauri::command]
fn set_unattended_access(
    enabled: bool,
    password: Option<String>,
    state: State<'_, AppState>,
) -> Result<HostInfoDto, String> {
    let mut guard = state.0.lock().map_err(|_| "State lock poisoned".to_string())?;
    guard.unattended_enabled = enabled;
    if let Some(pw) = password {
        if !pw.trim().is_empty() {
            guard.unattended_password_hash = Some(hash_secret(pw.trim()));
        }
    }
    Ok(to_dto(&guard))
}

#[tauri::command]
fn set_auto_accept(enabled: bool, state: State<'_, AppState>) -> Result<HostInfoDto, String> {
    let mut guard = state.0.lock().map_err(|_| "State lock poisoned".to_string())?;
    guard.auto_accept = enabled;
    Ok(to_dto(&guard))
}

#[tauri::command]
fn set_host_permissions(
    permissions: HostPermissions,
    state: State<'_, AppState>,
) -> Result<HostInfoDto, String> {
    let mut guard = state.0.lock().map_err(|_| "State lock poisoned".to_string())?;
    guard.permissions = permissions;
    Ok(to_dto(&guard))
}

#[tauri::command]
fn verify_incoming_auth(secret: String, state: State<'_, AppState>) -> Result<bool, String> {
    let guard = state.0.lock().map_err(|_| "State lock poisoned".to_string())?;
    if !guard.agent_running {
        return Ok(false);
    }
    if secret == guard.pin {
        return Ok(true);
    }
    if guard.unattended_enabled {
        if let Some(expected_hash) = guard.unattended_password_hash {
            return Ok(hash_secret(secret.trim()) == expected_hash);
        }
    }
    Ok(false)
}

#[tauri::command]
fn list_displays() -> Result<Vec<DisplayInfo>, String> {
    capture::list_displays()
}

#[tauri::command]
fn capture_snapshot(display_index: usize, quality: String) -> Result<VideoFramePayload, String> {
    let q = QualityMode::from_str(&quality);
    let (width, height, data_url) = capture::capture_jpeg_frame(display_index, q)?;
    Ok(VideoFramePayload {
        display_index,
        width,
        height,
        fps: q.target_fps(),
        data_url,
    })
}

#[tauri::command]
fn start_capture_stream(
    app: AppHandle,
    display_index: usize,
    quality: String,
    capture_state: State<'_, CaptureState>,
) -> Result<(), String> {
    let mut mgr = capture_state
        .0
        .lock()
        .map_err(|_| "Capture lock poisoned".to_string())?;
    mgr.start(app, display_index, QualityMode::from_str(&quality));
    Ok(())
}

#[tauri::command]
fn update_capture_stream(
    display_index: usize,
    quality: String,
    capture_state: State<'_, CaptureState>,
) -> Result<(), String> {
    let mgr = capture_state
        .0
        .lock()
        .map_err(|_| "Capture lock poisoned".to_string())?;
    mgr.update_config(display_index, QualityMode::from_str(&quality));
    Ok(())
}

#[tauri::command]
fn stop_capture_stream(capture_state: State<'_, CaptureState>) -> Result<(), String> {
    let mut mgr = capture_state
        .0
        .lock()
        .map_err(|_| "Capture lock poisoned".to_string())?;
    mgr.stop();
    Ok(())
}

#[tauri::command]
async fn send_remote_input(
    event: RemoteInputEvent,
    state: State<'_, AppState>,
    net_state: State<'_, NetworkState>,
) -> Result<(), String> {
    // Nếu đang có kết nối mạng tới máy khác -> gửi event qua TCP E2EE
    let tx_opt = {
        let net = net_state.0.lock().await;
        net.client_outbound_tx.clone()
    };
    if let Some(tx) = tx_opt {
        return tx
            .send(OutboundPacket::Input(event))
            .await
            .map_err(|e| format!("Send input failed: {e}"));
    }

    // Ngược lại (chế độ loopback cục bộ) -> inject trực tiếp nếu Host cho phép
    let allowed = {
        let guard = state.0.lock().map_err(|_| "State lock poisoned".to_string())?;
        guard.agent_running && guard.permissions.mouse_keyboard
    };
    if !allowed {
        return Err("Mouse & Keyboard control is disabled on Host".to_string());
    }
    inject_remote_input(event)
}

#[tauri::command]
async fn discover_lan_peers(state: State<'_, AppState>) -> Result<Vec<LanPeerInfo>, String> {
    let local_id = {
        let guard = state.0.lock().map_err(|_| "State lock poisoned".to_string())?;
        guard.id.clone()
    };
    network::discover_lan_peers(local_id).await
}

#[tauri::command]
fn set_relay_addr(relay_addr: String, state: State<'_, AppState>) -> Result<HostInfoDto, String> {
    let mut guard = state.0.lock().map_err(|_| "State lock poisoned".to_string())?;
    guard.relay_addr = relay_addr.trim().to_string();
    Ok(to_dto(&guard))
}

#[tauri::command]
async fn connect_remote_peer(
    app: AppHandle,
    target_addr: String,
    secret: String,
    use_relay: Option<bool>,
    state: State<'_, AppState>,
    net_state: State<'_, NetworkState>,
) -> Result<(), String> {
    let (caller_id, relay_addr) = {
        let guard = state.0.lock().map_err(|_| "State lock poisoned".to_string())?;
        let relay = if use_relay.unwrap_or(false) && !guard.relay_addr.trim().is_empty() {
            Some(guard.relay_addr.clone())
        } else {
            None
        };
        (guard.id.clone(), relay)
    };
    network::connect_remote_peer(
        app,
        Arc::clone(&net_state.0),
        target_addr,
        caller_id,
        secret,
        relay_addr,
    )
    .await
}

#[tauri::command]
async fn disconnect_remote_peer(net_state: State<'_, NetworkState>) -> Result<(), String> {
    let mut net = net_state.0.lock().await;
    if let Some(tx) = net.client_disconnect_tx.take() {
        let _ = tx.send(());
    }
    net.client_outbound_tx = None;
    Ok(())
}

#[tauri::command]
async fn send_clipboard_text(text: String, net_state: State<'_, NetworkState>) -> Result<(), String> {
    let tx_opt = {
        let net = net_state.0.lock().await;
        net.client_outbound_tx.clone()
    };
    if let Some(tx) = tx_opt {
        tx.send(OutboundPacket::Clipboard(text))
            .await
            .map_err(|e| format!("Send clipboard failed: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
async fn send_remote_file(
    file_name: String,
    size: usize,
    data_base64: String,
    net_state: State<'_, NetworkState>,
) -> Result<(), String> {
    let tx_opt = {
        let net = net_state.0.lock().await;
        net.client_outbound_tx.clone()
    };
    if let Some(tx) = tx_opt {
        tx.send(OutboundPacket::File(FileTransferPayload {
            file_name,
            size,
            data_base64,
        }))
        .await
        .map_err(|e| format!("Send file failed: {e}"))?;
        return Ok(());
    }
    // Fallback loopback local: lưu trực tiếp vào Downloads/CDARM
    let _ = network::save_received_file(&file_name, &data_base64)?;
    Ok(())
}

#[tauri::command]
async fn respond_incoming_request(
    request_id: String,
    accepted: bool,
    net_state: State<'_, NetworkState>,
) -> Result<(), String> {
    let mut net = net_state.0.lock().await;
    if let Some(tx) = net.pending_requests.remove(&request_id) {
        let _ = tx.send(accepted);
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::new())
        .manage(CaptureState(Mutex::new(CaptureStreamManager::new())))
        .manage(NetworkState::new())
        .setup(|app| {
            tray::init_tray(app)?;
            let app_state = app.state::<AppState>();
            let net_state = app.state::<NetworkState>();
            network::start_host_network(
                app.handle().clone(),
                Arc::clone(&app_state.0),
                Arc::clone(&net_state.0),
            );
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_host_info,
            refresh_pin,
            set_agent_running,
            set_unattended_access,
            set_auto_accept,
            set_host_permissions,
            verify_incoming_auth,
            list_displays,
            capture_snapshot,
            start_capture_stream,
            update_capture_stream,
            stop_capture_stream,
            send_remote_input,
            discover_lan_peers,
            set_relay_addr,
            connect_remote_peer,
            disconnect_remote_peer,
            respond_incoming_request,
            send_clipboard_text,
            send_remote_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running CDARM application");
}
