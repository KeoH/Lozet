use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use std::fs::{self, File};
use std::io::{Cursor, Read, Write};
use std::path::{Path, PathBuf};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::models::{LoadedTmap, ProjectManifest};

const MANIFEST_ENTRY: &str = "project.json";
const TILESET_ENTRY: &str = "tileset.png";

/// Writes `bytes` atomically to `path` via a sibling temporary file + rename.
pub fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    fs::create_dir_all(parent).map_err(|e| format!("No se pudo crear directorio: {e}"))?;

    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("output");
    let pid = std::process::id();
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let tmp_path: PathBuf = parent.join(format!(".{file_name}.{pid}.{nanos}.tmp"));

    {
        let mut f = File::create(&tmp_path)
            .map_err(|e| format!("No se pudo crear archivo temporal {}: {e}", tmp_path.display()))?;
        f.write_all(bytes)
            .map_err(|e| format!("Error escribiendo archivo temporal: {e}"))?;
        f.sync_all()
            .map_err(|e| format!("Error sincronizando archivo temporal: {e}"))?;
    }

    if let Err(e) = fs::rename(&tmp_path, path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("No se pudo renombrar archivo a {}: {e}", path.display()));
    }
    Ok(())
}

pub fn save_tmap_to_path(
    path: &Path,
    manifest: &ProjectManifest,
    tileset_png_base64: &str,
) -> Result<(), String> {
    let png_bytes = BASE64
        .decode(tileset_png_base64.trim())
        .map_err(|e| format!("PNG base64 inválido: {e}"))?;
    let json_bytes = serde_json::to_vec_pretty(manifest)
        .map_err(|e| format!("Error serializando project.json: {e}"))?;

    let mut buffer = Cursor::new(Vec::<u8>::new());
    {
        let mut zip = ZipWriter::new(&mut buffer);
        let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

        zip.start_file(MANIFEST_ENTRY, opts)
            .map_err(|e| format!("Error creando entrada ZIP {MANIFEST_ENTRY}: {e}"))?;
        zip.write_all(&json_bytes)
            .map_err(|e| format!("Error escribiendo {MANIFEST_ENTRY}: {e}"))?;

        zip.start_file(TILESET_ENTRY, opts)
            .map_err(|e| format!("Error creando entrada ZIP {TILESET_ENTRY}: {e}"))?;
        zip.write_all(&png_bytes)
            .map_err(|e| format!("Error escribiendo {TILESET_ENTRY}: {e}"))?;

        zip.finish()
            .map_err(|e| format!("Error finalizando archivo .tmap: {e}"))?;
    }

    atomic_write(path, buffer.get_ref())
}

pub fn load_tmap_from_path(path: &Path) -> Result<LoadedTmap, String> {
    let file = File::open(path)
        .map_err(|e| format!("No se pudo abrir {}: {e}", path.display()))?;
    let mut archive =
        ZipArchive::new(file).map_err(|e| format!("Archivo .tmap inválido (no es ZIP): {e}"))?;

    let mut json_str = String::new();
    {
        let mut manifest_entry = archive
            .by_name(MANIFEST_ENTRY)
            .map_err(|_| format!("El archivo .tmap no contiene {MANIFEST_ENTRY}"))?;
        manifest_entry
            .read_to_string(&mut json_str)
            .map_err(|e| format!("Error leyendo {MANIFEST_ENTRY}: {e}"))?;
    }
    let manifest: ProjectManifest = serde_json::from_str(&json_str)
        .map_err(|e| format!("JSON inválido en {MANIFEST_ENTRY}: {e}"))?;

    let mut png_bytes = Vec::new();
    {
        let mut tileset_entry = archive
            .by_name(TILESET_ENTRY)
            .map_err(|_| format!("El archivo .tmap no contiene {TILESET_ENTRY}"))?;
        tileset_entry
            .read_to_end(&mut png_bytes)
            .map_err(|e| format!("Error leyendo {TILESET_ENTRY}: {e}"))?;
    }

    Ok(LoadedTmap {
        manifest,
        tileset_png_base64: BASE64.encode(png_bytes),
    })
}

#[tauri::command]
pub fn save_tmap_project(
    path: String,
    manifest: ProjectManifest,
    tileset_png_base64: String,
) -> Result<(), String> {
    save_tmap_to_path(Path::new(&path), &manifest, &tileset_png_base64)
}

#[tauri::command]
pub fn load_tmap_project(path: String) -> Result<LoadedTmap, String> {
    load_tmap_from_path(Path::new(&path))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::LayerData;
    use std::collections::HashMap;
    use tempfile::tempdir;

    #[test]
    fn tmap_roundtrip_preserves_manifest_and_png() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("demo.tmap");

        let img = image::RgbaImage::from_pixel(16, 16, image::Rgba([245, 158, 11, 255]));
        let mut png_buf = Cursor::new(Vec::new());
        image::DynamicImage::ImageRgba8(img)
            .write_to(&mut png_buf, image::ImageFormat::Png)
            .unwrap();
        let png_b64 = BASE64.encode(png_buf.into_inner());

        let manifest = ProjectManifest {
            schema_version: 1,
            name: "Dungeon Test".into(),
            tile_width: 16,
            tile_height: 16,
            map_width: 2,
            map_height: 2,
            tileset_columns: 1,
            tile_count: 1,
            layers: vec![LayerData::Tile {
                id: "l1".into(),
                name: "Ground".into(),
                visible: true,
                locked: false,
                opacity: 1.0,
                solo: false,
                parallax_x: 1.0,
                parallax_y: 1.0,
                solid: true,
                cells: vec![1, 0, 1 | crate::models::FLIP_H_BIT, 0],
                freehand_png_base64: None,
            }],
            tile_meta: HashMap::new(),
            terrains: vec![],
            palette: vec!["#f59e0b".into()],
            last_export: None,
        };

        save_tmap_to_path(&path, &manifest, &png_b64).unwrap();
        let loaded = load_tmap_from_path(&path).unwrap();
        assert_eq!(loaded.manifest.name, "Dungeon Test");
        assert_eq!(loaded.manifest.tile_count, 1);
        assert_eq!(loaded.tileset_png_base64, png_b64);
        match &loaded.manifest.layers[0] {
            LayerData::Tile { cells, solid, .. } => {
                assert!(*solid);
                assert_eq!(cells, &vec![1, 0, 1 | crate::models::FLIP_H_BIT, 0]);
            }
            _ => panic!("Expected tile layer"),
        }
    }
}
