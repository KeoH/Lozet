mod commands;
mod models;

use models::AppInfo;
use tauri::Manager;

#[tauri::command]
fn get_app_info() -> AppInfo {
    AppInfo {
        name: "Lozet".into(),
        version: env!("CARGO_PKG_VERSION").into(),
        identifier: "dev.lozet.studio".into(),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            if let Some(win) = app.get_webview_window("main") {
                if let Some(icon) = app.default_window_icon().cloned() {
                    let _ = win.set_icon(icon);
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_app_info,
            commands::project_io::save_tmap_project,
            commands::project_io::load_tmap_project,
            commands::deduplicator::import_and_deduplicate,
            commands::exporter::export_project,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Lozet");
}
