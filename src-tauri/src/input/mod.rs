//! Input injection abstraction for Windows (SendInput) & macOS (CGEvent).

pub enum RemoteInputEvent {
    MouseMove { norm_x: f32, norm_y: f32 },
    MouseClick { button: u8, pressed: bool },
    KeyPress { key_code: u32, pressed: bool },
}

pub trait InputInjector: Send + Sync {
    fn inject(&mut self, event: RemoteInputEvent) -> Result<(), String>;
}
