//! Cross-platform Input Injection (Windows SendInput & macOS CGEvent via enigo) + Smart Work Keymap.

use crate::state::current_os;
#[cfg(not(target_os = "android"))]
use enigo::{Axis, Button, Coordinate, Direction, Enigo, Key, Keyboard, Mouse, Settings};
use serde::{Deserialize, Serialize};
#[cfg(not(target_os = "android"))]
use xcap::Monitor;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum RemoteInputEvent {
    MouseMove {
        norm_x: f64,
        norm_y: f64,
        display_index: usize,
    },
    MouseButton {
        button: String,
        pressed: bool,
    },
    MouseWheel {
        delta_x: i32,
        delta_y: i32,
    },
    KeyAction {
        key: String,
        pressed: bool,
        ctrl: bool,
        alt: bool,
        shift: bool,
        meta: bool,
        smart_keymap: bool,
        source_os: String,
    },
    TextInput {
        text: String,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct MappedModifiers {
    pub ctrl: bool,
    pub alt: bool,
    pub shift: bool,
    pub meta: bool,
}

/// Ánh xạ tổ hợp phím tắt làm việc giữa Windows (Ctrl) và macOS (Cmd/Meta).
pub fn map_shortcut_modifiers(
    ctrl: bool,
    alt: bool,
    shift: bool,
    meta: bool,
    smart_keymap: bool,
    source_os: &str,
    host_os: &str,
) -> MappedModifiers {
    if !smart_keymap || source_os == host_os {
        return MappedModifiers {
            ctrl,
            alt,
            shift,
            meta,
        };
    }

    if source_os == "macos" && host_os == "windows" {
        return MappedModifiers {
            ctrl: meta || ctrl,
            alt,
            shift,
            meta: false,
        };
    }

    if source_os == "windows" && host_os == "macos" {
        return MappedModifiers {
            ctrl: false,
            alt,
            shift,
            meta: ctrl || meta,
        };
    }

    MappedModifiers {
        ctrl,
        alt,
        shift,
        meta,
    }
}

/// Chuyển tọa độ chuẩn hóa [0.0..1.0] sang tọa độ pixel tuyệt đối của màn hình đích.
pub fn normalize_to_screen_coords(
    norm_x: f64,
    norm_y: f64,
    origin_x: i32,
    origin_y: i32,
    width: u32,
    height: u32,
) -> (i32, i32) {
    let clamped_x = norm_x.clamp(0.0, 1.0);
    let clamped_y = norm_y.clamp(0.0, 1.0);
    let px = origin_x + (clamped_x * (width.saturating_sub(1)) as f64).round() as i32;
    let py = origin_y + (clamped_y * (height.saturating_sub(1)) as f64).round() as i32;
    (px, py)
}

#[cfg(not(target_os = "android"))]
fn map_mouse_button(name: &str) -> Button {
    match name {
        "right" => Button::Right,
        "middle" => Button::Middle,
        _ => Button::Left,
    }
}

#[cfg(not(target_os = "android"))]
fn map_dom_key(key: &str) -> Option<Key> {
    match key {
        "Enter" => Some(Key::Return),
        "Tab" => Some(Key::Tab),
        "Backspace" => Some(Key::Backspace),
        "Escape" => Some(Key::Escape),
        "Delete" => Some(Key::Delete),
        " " | "Space" => Some(Key::Space),
        "ArrowUp" => Some(Key::UpArrow),
        "ArrowDown" => Some(Key::DownArrow),
        "ArrowLeft" => Some(Key::LeftArrow),
        "ArrowRight" => Some(Key::RightArrow),
        "Home" => Some(Key::Home),
        "End" => Some(Key::End),
        "PageUp" => Some(Key::PageUp),
        "PageDown" => Some(Key::PageDown),
        "Control" => Some(Key::Control),
        "Shift" => Some(Key::Shift),
        "Alt" => Some(Key::Alt),
        "Meta" => Some(Key::Meta),
        "CapsLock" => Some(Key::CapsLock),
        "F1" => Some(Key::F1),
        "F2" => Some(Key::F2),
        "F3" => Some(Key::F3),
        "F4" => Some(Key::F4),
        "F5" => Some(Key::F5),
        "F6" => Some(Key::F6),
        "F7" => Some(Key::F7),
        "F8" => Some(Key::F8),
        "F9" => Some(Key::F9),
        "F10" => Some(Key::F10),
        "F11" => Some(Key::F11),
        "F12" => Some(Key::F12),
        _ => {
            let mut chars = key.chars();
            let ch = chars.next()?;
            if chars.next().is_none() {
                Some(Key::Unicode(ch))
            } else {
                None
            }
        }
    }
}

#[cfg(not(target_os = "android"))]
pub fn inject_remote_input(event: RemoteInputEvent) -> Result<(), String> {
    let mut enigo =
        Enigo::new(&Settings::default()).map_err(|e| format!("Enigo init failed: {e}"))?;

    match event {
        RemoteInputEvent::MouseMove {
            norm_x,
            norm_y,
            display_index,
        } => {
            let monitors = Monitor::all().map_err(|e| format!("Monitor::all error: {e}"))?;
            let monitor = monitors
                .get(display_index)
                .or_else(|| monitors.first())
                .ok_or_else(|| "No monitor available".to_string())?;
            let ox = monitor.x().unwrap_or(0);
            let oy = monitor.y().unwrap_or(0);
            let w = monitor.width().unwrap_or(1920);
            let h = monitor.height().unwrap_or(1080);
            let (px, py) = normalize_to_screen_coords(norm_x, norm_y, ox, oy, w, h);
            enigo
                .move_mouse(px, py, Coordinate::Abs)
                .map_err(|e| format!("move_mouse failed: {e}"))?;
        }
        RemoteInputEvent::MouseButton { button, pressed } => {
            let dir = if pressed {
                Direction::Press
            } else {
                Direction::Release
            };
            enigo
                .button(map_mouse_button(&button), dir)
                .map_err(|e| format!("mouse button failed: {e}"))?;
        }
        RemoteInputEvent::MouseWheel { delta_x, delta_y } => {
            if delta_y != 0 {
                enigo
                    .scroll(delta_y, Axis::Vertical)
                    .map_err(|e| format!("scroll Y failed: {e}"))?;
            }
            if delta_x != 0 {
                enigo
                    .scroll(delta_x, Axis::Horizontal)
                    .map_err(|e| format!("scroll X failed: {e}"))?;
            }
        }
        RemoteInputEvent::TextInput { text } => {
            enigo
                .text(&text)
                .map_err(|e| format!("text input failed: {e}"))?;
        }
        RemoteInputEvent::KeyAction {
            key,
            pressed,
            ctrl,
            alt,
            shift,
            meta,
            smart_keymap,
            source_os,
        } => {
            let mapped = map_shortcut_modifiers(
                ctrl,
                alt,
                shift,
                meta,
                smart_keymap,
                &source_os,
                current_os(),
            );
            let Some(k) = map_dom_key(&key) else {
                return Ok(());
            };
            let dir = if pressed {
                Direction::Press
            } else {
                Direction::Release
            };

            if pressed {
                if mapped.ctrl {
                    let _ = enigo.key(Key::Control, Direction::Press);
                }
                if mapped.alt {
                    let _ = enigo.key(Key::Alt, Direction::Press);
                }
                if mapped.shift {
                    let _ = enigo.key(Key::Shift, Direction::Press);
                }
                if mapped.meta {
                    let _ = enigo.key(Key::Meta, Direction::Press);
                }
            }

            let _ = enigo.key(k, dir);

            if !pressed {
                if mapped.meta {
                    let _ = enigo.key(Key::Meta, Direction::Release);
                }
                if mapped.shift {
                    let _ = enigo.key(Key::Shift, Direction::Release);
                }
                if mapped.alt {
                    let _ = enigo.key(Key::Alt, Direction::Release);
                }
                if mapped.ctrl {
                    let _ = enigo.key(Key::Control, Direction::Release);
                }
            }
        }
    }

    Ok(())
}

#[cfg(target_os = "android")]
pub fn inject_remote_input(_event: RemoteInputEvent) -> Result<(), String> {
    Err("Input injection host is only supported on Desktop".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalized_coords_clamp_and_scale() {
        assert_eq!(normalize_to_screen_coords(0.0, 0.0, 0, 0, 1920, 1080), (0, 0));
        assert_eq!(
            normalize_to_screen_coords(1.0, 1.0, 1920, 0, 1920, 1080),
            (3839, 1079)
        );
        assert_eq!(
            normalize_to_screen_coords(0.5, 0.5, 0, 0, 1001, 1001),
            (500, 500)
        );
    }

    #[test]
    fn smart_keymap_translates_ctrl_and_cmd() {
        let mac_to_win = map_shortcut_modifiers(false, false, false, true, true, "macos", "windows");
        assert!(mac_to_win.ctrl);
        assert!(!mac_to_win.meta);

        let win_to_mac = map_shortcut_modifiers(true, false, false, false, true, "windows", "macos");
        assert!(!win_to_mac.ctrl);
        assert!(win_to_mac.meta);
    }
}
