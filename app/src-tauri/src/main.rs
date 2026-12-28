//! The desktop app: a window with the page, and a native dialog to save files.
//! Everything else is done by the page itself.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use percent_encoding::percent_decode_str;
use std::path::Path;
use tauri::ipc::{InvokeBody, Request};
use tauri::WebviewWindow;

/// The file name to offer, from its percent-encoded form, without any folder.
fn offered_name(header: &str) -> String {
    let name = percent_decode_str(header).decode_utf8_lossy();
    name.rsplit(['/', '\\']).next().unwrap_or_default().to_owned()
}

/// Saves the request's bytes where the user says. The name to offer is the
/// `name` header, percent-encoded; its ending says the kind of file. False
/// where they cancelled.
#[tauri::command]
async fn save(window: WebviewWindow, request: Request<'_>) -> Result<bool, String> {
    let InvokeBody::Raw(bytes) = request.body() else { return Err("no file to save".into()) };
    let header = request.headers().get("name").ok_or("no name for the file")?;
    let name = offered_name(header.to_str().map_err(|e| e.to_string())?);
    let kind = Path::new(&name).extension().and_then(|e| e.to_str()).unwrap_or("3mf");
    let dialog = rfd::AsyncFileDialog::new().set_parent(&window).set_file_name(&name);
    let dialog = dialog.add_filter(kind.to_uppercase(), &[kind]);
    let Some(to) = dialog.save_file().await else { return Ok(false) };
    std::fs::write(to.path(), bytes).map_err(|e| e.to_string())?;
    Ok(true)
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![save])
        .run(tauri::generate_context!())
        .expect("the window opens");
}

#[cfg(test)]
mod tests {
    use super::offered_name;

    #[test]
    fn names_come_back_without_a_folder() {
        assert_eq!(offered_name("bin-2x2x6.3mf"), "bin-2x2x6.3mf");
        assert_eq!(offered_name("K%C3%A4stchen.stl"), "Kästchen.stl");
        assert_eq!(offered_name("..%2F..%5Cx.stl"), "x.stl");
    }
}
