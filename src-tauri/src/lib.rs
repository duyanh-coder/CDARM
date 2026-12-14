pub mod capture;
pub mod input;
pub mod network;
pub mod state;
pub mod tray;

use state::{current_os, generate_pin, hash_secret, AppState, HostInfoDto, HostPermissions};
use tauri::State;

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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::new())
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
            verify_incoming_auth
        ])
        .run(tauri::generate_context!())
        .expect("error while running CDARM application");
}
