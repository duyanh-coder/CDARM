use tauri::App;

/// Khởi tạo System Tray / Menu Bar cho bản Host Agent chạy ngầm (Desktop).
#[cfg(not(target_os = "android"))]
pub fn init_tray(app: &App) -> tauri::Result<()> {
    use tauri::{
        menu::{Menu, MenuItem},
        tray::TrayIconBuilder,
        Manager,
    };

    let show_item = MenuItem::with_id(app, "show", "Open CDARM", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "quit", "Quit Background Agent", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show_item, &quit_item])?;

    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip("CDARM — Background Host Agent")
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.show();
                    let _ = win.set_focus();
                }
            }
            "quit" => {
                app.exit(0);
            }
            _ => {}
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    let _tray = builder.build(app)?;

    Ok(())
}

#[cfg(target_os = "android")]
pub fn init_tray(_app: &App) -> tauri::Result<()> {
    Ok(())
}
