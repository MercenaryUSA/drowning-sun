// No console window beside the game: MercLauncher starts this exe directly.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod save;

use save::SaveFile;
use serde_json::{Map, Value};
use std::time::Duration;
use tauri::{AppHandle, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_window_state::StateFlags;

const SIZE: (f64, f64) = (1600.0, 900.0);

// The first flag is wry's own default (it is replaced when arguments are set). The others let the
// music start with the menu and prefer the dedicated GPU on laptops.
const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection \
     --autoplay-policy=no-user-gesture-required --force_high_performance_gpu";

fn show(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main")
        && !w.is_visible().unwrap_or(false)
    {
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// The page calls this once its first frame is drawn, so the player never sees a blank window.
#[tauri::command]
fn ready(app: AppHandle) {
    show(&app);
}

#[tauri::command]
fn quit(window: WebviewWindow) {
    let _ = window.close(); // a normal close, so size and position are remembered
}

#[tauri::command]
fn toggle_fullscreen(window: WebviewWindow) {
    let on = !window.is_fullscreen().unwrap_or(false);
    let _ = window.set_fullscreen(on);
    // Started straight into fullscreen, Windows has no smaller size to go back to.
    if !on
        && !window.is_maximized().unwrap_or(false)
        && let (Ok(size), Ok(Some(monitor))) = (window.outer_size(), window.current_monitor())
        && size.width >= monitor.size().width
        && size.height >= monitor.size().height
    {
        let _ = window.set_size(tauri::LogicalSize::new(SIZE.0, SIZE.1));
        let _ = window.center();
    }
}

#[tauri::command]
fn save(file: State<SaveFile>, data: Map<String, Value>) -> Result<(), String> {
    file.write(&data).map_err(|e| e.to_string())
}

fn main() {
    tauri::Builder::default()
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::all() & !StateFlags::VISIBLE)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![ready, quit, toggle_fullscreen, save])
        .setup(|app| {
            let file = SaveFile::new(app.path().app_data_dir()?);
            // Hand the save to the page before its script runs, so loading stays synchronous.
            let init = format!("window.__SAVE__ = {};", Value::Object(file.load()));
            app.manage(file);
            WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
                .title("Drowning Sun")
                .inner_size(SIZE.0, SIZE.1)
                .min_inner_size(960.0, 600.0)
                .center()
                .visible(false)
                .background_color(tauri::window::Color(3, 8, 23, 255))
                .additional_browser_args(BROWSER_ARGS)
                .browser_accelerator_keys(false)
                .initialization_script(init)
                .build()?;
            // If the page never reports in, show the window anyway.
            let app = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_secs(6));
                show(&app);
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("could not start Drowning Sun");
}
