//! Cross-platform Screen Capture & Video Frame Pipeline (Windows DXGI/GDI & macOS ScreenCaptureKit via xcap).

#[cfg(not(target_os = "android"))]
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
#[cfg(not(target_os = "android"))]
use jpeg_encoder::{ColorType, Encoder};
use serde::{Deserialize, Serialize};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use std::thread::JoinHandle;
#[cfg(not(target_os = "android"))]
use std::thread;
#[cfg(not(target_os = "android"))]
use std::time::{Duration, Instant};
use tauri::AppHandle;
#[cfg(not(target_os = "android"))]
use tauri::Emitter;
#[cfg(not(target_os = "android"))]
use xcap::Monitor;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DisplayInfo {
    pub index: usize,
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub is_primary: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VideoFramePayload {
    pub display_index: usize,
    pub width: u32,
    pub height: u32,
    pub fps: u32,
    pub data_url: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum QualityMode {
    Auto,
    Smooth,
    Sharp,
}

impl QualityMode {
    pub fn from_str(s: &str) -> Self {
        match s {
            "smooth" => Self::Smooth,
            "sharp" => Self::Sharp,
            _ => Self::Auto,
        }
    }

    pub fn jpeg_quality(self) -> u8 {
        match self {
            Self::Smooth => 55,
            Self::Auto => 70,
            Self::Sharp => 85,
        }
    }

    pub fn target_fps(self) -> u32 {
        match self {
            Self::Smooth => 30,
            Self::Auto => 20,
            Self::Sharp => 15,
        }
    }
}

/// Liệt kê tất cả màn hình hiện có trên Windows / macOS.
#[cfg(not(target_os = "android"))]
pub fn list_displays() -> Result<Vec<DisplayInfo>, String> {
    let monitors = Monitor::all().map_err(|e| format!("Failed to enumerate monitors: {e}"))?;
    let mut result = Vec::with_capacity(monitors.len());
    for (idx, m) in monitors.into_iter().enumerate() {
        let name = m.name().unwrap_or_else(|_| format!("Display {}", idx + 1));
        let width = m.width().unwrap_or(1920);
        let height = m.height().unwrap_or(1080);
        let is_primary = m.is_primary().unwrap_or(idx == 0);
        result.push(DisplayInfo {
            index: idx,
            name,
            width,
            height,
            is_primary,
        });
    }
    Ok(result)
}

#[cfg(target_os = "android")]
pub fn list_displays() -> Result<Vec<DisplayInfo>, String> {
    Ok(vec![])
}

/// Chụp 1 frame từ màn hình `display_index` và nén thành JPEG base64 data URL.
#[cfg(not(target_os = "android"))]
pub fn capture_jpeg_frame(
    display_index: usize,
    quality: QualityMode,
) -> Result<(u32, u32, String), String> {
    let monitors = Monitor::all().map_err(|e| format!("Monitor::all error: {e}"))?;
    if monitors.is_empty() {
        return Err("No displays found".to_string());
    }
    let monitor = monitors
        .get(display_index)
        .or_else(|| monitors.first())
        .ok_or_else(|| "Display index out of range".to_string())?;

    let image = monitor
        .capture_image()
        .map_err(|e| format!("Screen capture failed: {e}"))?;

    let width = image.width();
    let height = image.height();
    let raw_rgba = image.into_raw();

    let mut jpeg_buf = Vec::with_capacity((width * height / 6) as usize);
    let encoder = Encoder::new(&mut jpeg_buf, quality.jpeg_quality());
    encoder
        .encode(&raw_rgba, width as u16, height as u16, ColorType::Rgba)
        .map_err(|e| format!("JPEG encode failed: {e}"))?;

    let data_url = format!("data:image/jpeg;base64,{}", BASE64.encode(&jpeg_buf));
    Ok((width, height, data_url))
}

#[cfg(target_os = "android")]
pub fn capture_jpeg_frame(
    _display_index: usize,
    _quality: QualityMode,
) -> Result<(u32, u32, String), String> {
    Err("Screen capture host is only supported on Desktop (Windows/macOS)".to_string())
}

#[derive(Debug, Clone)]
pub struct StreamConfig {
    pub display_index: usize,
    pub quality: QualityMode,
}

/// Quản lý luồng capture nền phát event `cdarm://video-frame` tới UI.
pub struct CaptureStreamManager {
    running: Arc<AtomicBool>,
    config: Arc<Mutex<StreamConfig>>,
    worker: Option<JoinHandle<()>>,
}

impl CaptureStreamManager {
    pub fn new() -> Self {
        Self {
            running: Arc::new(AtomicBool::new(false)),
            config: Arc::new(Mutex::new(StreamConfig {
                display_index: 0,
                quality: QualityMode::Auto,
            })),
            worker: None,
        }
    }

    pub fn update_config(&self, display_index: usize, quality: QualityMode) {
        if let Ok(mut cfg) = self.config.lock() {
            cfg.display_index = display_index;
            cfg.quality = quality;
        }
    }

    #[cfg(target_os = "android")]
    pub fn start(&mut self, _app: AppHandle, _display_index: usize, _quality: QualityMode) {}

    #[cfg(not(target_os = "android"))]
    pub fn start(&mut self, app: AppHandle, display_index: usize, quality: QualityMode) {
        self.stop();
        self.update_config(display_index, quality);
        self.running.store(true, Ordering::SeqCst);

        let running = Arc::clone(&self.running);
        let config = Arc::clone(&self.config);

        let handle = thread::spawn(move || {
            let mut frame_count: u32 = 0;
            let mut fps_timer = Instant::now();
            let mut measured_fps: u32 = 0;

            while running.load(Ordering::SeqCst) {
                let tick_start = Instant::now();
                let (disp_idx, qual) = config
                    .lock()
                    .map(|c| (c.display_index, c.quality))
                    .unwrap_or((0, QualityMode::Auto));

                if let Ok((width, height, data_url)) = capture_jpeg_frame(disp_idx, qual) {
                    frame_count += 1;
                    let elapsed = fps_timer.elapsed();
                    if elapsed >= Duration::from_secs(1) {
                        measured_fps = ((frame_count as f64) / elapsed.as_secs_f64()).round() as u32;
                        frame_count = 0;
                        fps_timer = Instant::now();
                    }

                    let payload = VideoFramePayload {
                        display_index: disp_idx,
                        width,
                        height,
                        fps: if measured_fps > 0 {
                            measured_fps
                        } else {
                            qual.target_fps()
                        },
                        data_url,
                    };
                    let _ = app.emit("cdarm://video-frame", payload);
                }

                let frame_budget = Duration::from_millis(1000 / qual.target_fps().max(1) as u64);
                let spent = tick_start.elapsed();
                if spent < frame_budget {
                    thread::sleep(frame_budget - spent);
                }
            }
        });

        self.worker = Some(handle);
    }

    pub fn stop(&mut self) {
        self.running.store(false, Ordering::SeqCst);
        if let Some(handle) = self.worker.take() {
            let _ = handle.join();
        }
    }
}

impl Drop for CaptureStreamManager {
    fn drop(&mut self) {
        self.stop();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quality_mode_mapping_works() {
        assert_eq!(QualityMode::from_str("smooth"), QualityMode::Smooth);
        assert_eq!(QualityMode::from_str("sharp"), QualityMode::Sharp);
        assert_eq!(QualityMode::from_str("unknown"), QualityMode::Auto);
        assert_eq!(QualityMode::Smooth.jpeg_quality(), 55);
        assert_eq!(QualityMode::Sharp.jpeg_quality(), 85);
    }
}
