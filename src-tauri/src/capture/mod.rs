//! Screen capture abstraction for Windows (DXGI) & macOS (ScreenCaptureKit).

pub struct CapturedFrame {
    pub width: u32,
    pub height: u32,
    pub data: Vec<u8>,
}

pub trait ScreenCapturer: Send + Sync {
    fn next_frame(&mut self) -> Result<CapturedFrame, String>;
}

#[cfg(target_os = "windows")]
pub fn create_capturer() -> Result<Box<dyn ScreenCapturer>, String> {
    Err("Windows DXGI capturer will be implemented in Giai đoạn 3".to_string())
}

#[cfg(target_os = "macos")]
pub fn create_capturer() -> Result<Box<dyn ScreenCapturer>, String> {
    Err("macOS ScreenCaptureKit capturer will be implemented in Giai đoạn 3".to_string())
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
pub fn create_capturer() -> Result<Box<dyn ScreenCapturer>, String> {
    Err("Unsupported OS".to_string())
}
