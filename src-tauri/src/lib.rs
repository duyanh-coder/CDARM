pub mod capture;
pub mod input;
pub mod network;
pub mod state;
pub mod tray;

use capture::{CaptureStreamManager, DisplayInfo, QualityMode, VideoFramePayload};
use input::{inject_remote_input, RemoteInputEvent};
use state::{current_os, generate_pin, hash_secret, AppState, HostInfoDto, HostPermissions};
use std::sync::Mutex;
use tauri::{AppHandle, State};

pub struct CaptureState(pub Mutex<CaptureStreamManager>);

fn to_dto(inner: &state::AppStateInner) -> HostInfoDto {
    HostInfoDto {
        id: inner.id.clone(),
        pin: inner.pin.clone(),
        os: current_os(),
        agent_running: inner.agent_running,
        unattended_enabled: inner.unattended_enabled,
        unattended_password_set: inner.unattended_password_hash.is_some(),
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
fn send_remote_input(
    event: RemoteInputEvent,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let allowed = {
        let guard = state.0.lock().map_err(|_| "State lock poisoned".to_string())?;
        guard.agent_running && guard.permissions.mouse_keyboard
    };
    if !allowed {
        return Err("Mouse & Keyboard control is disabled on Host".to_string());
    }
    inject_remote_input(event)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::new())
        .manage(CaptureState(Mutex::new(CaptureStreamManager::new())))
        .setup(|app| {
            tray::init_tray(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_host_info,
            refresh_pin,
            set_agent_running,
            set_unattended_access,
            set_host_permissions,
            verify_incoming_auth,
            list_displays,
            capture_snapshot,
            start_capture_stream,
            update_capture_stream,
            stop_capture_stream,
            send_remote_input
        ])
        .run(tauri::generate_context!())
        .expect("error while running CDARM application");
}
