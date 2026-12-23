use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use image::{DynamicImage, ImageFormat, RgbaImage};
use serde_json::{json, Value};
use std::fs;
use std::io::Cursor;
use std::path::Path;

use crate::commands::project_io::atomic_write;
use crate::models::{unpack_cell, ExportFormat, ExportRequest, ExportResult, LayerData};

// Tiled GID transform flags
const TILED_FLIP_H: u32 = 0x8000_0000;
const TILED_FLIP_V: u32 = 0x4000_0000;
const TILED_FLIP_D: u32 = 0x2000_0000;

/// Maps Lozet (flipH, flipV, rotCW) to Tiled (tiledH, tiledV, tiledD) using exact
/// basis-vector matching on the unit square {(0,0), (1,0), (0,1)}.
///
/// Lozet order: flipH -> flipV -> rotCW.
/// Tiled order: flipD (transpose) -> flipH -> flipV.
pub fn lozet_to_tiled_flags(flip_h: bool, flip_v: bool, rot: u8) -> u32 {
    let apply_lozet = |x: i32, y: i32| -> (i32, i32) {
        let x1 = if flip_h { 1 - x } else { x };
        let y1 = if flip_v { 1 - y } else { y };
        match rot & 0b11 {
            0 => (x1, y1),
            1 => (1 - y1, x1),
            2 => (1 - x1, 1 - y1),
            3 => (y1, 1 - x1),
            _ => unreachable!(),
        }
    };
    let target = (
        apply_lozet(0, 0),
        apply_lozet(1, 0),
        apply_lozet(0, 1),
    );

    for d in [false, true] {
        for h in [false, true] {
            for v in [false, true] {
                let apply_tiled = |x: i32, y: i32| -> (i32, i32) {
                    let (mut tx, mut ty) = if d { (y, x) } else { (x, y) };
                    if h {
                        tx = 1 - tx;
                    }
                    if v {
                        ty = 1 - ty;
                    }
                    (tx, ty)
                };
                if (apply_tiled(0, 0), apply_tiled(1, 0), apply_tiled(0, 1)) == target {
                    let mut flags = 0u32;
                    if h {
                        flags |= TILED_FLIP_H;
                    }
                    if v {
                        flags |= TILED_FLIP_V;
                    }
                    if d {
                        flags |= TILED_FLIP_D;
                    }
                    return flags;
                }
            }
        }
    }
    0
}

fn export_lozet_json(req: &ExportRequest, png_bytes: &[u8]) -> Result<ExportResult, String> {
    let dir = Path::new(&req.directory);
    fs::create_dir_all(dir).map_err(|e| format!("No se pudo crear carpeta destino: {e}"))?;

    let tileset_name = format!("{}_tileset.png", req.base_name);
    let tileset_path = dir.join(&tileset_name);
    let json_path = dir.join(format!("{}.json", req.base_name));

    atomic_write(&tileset_path, png_bytes)?;

    let payload = json!({
        "format": "lozet-map",
        "version": req.manifest.schema_version,
        "name": req.manifest.name,
        "tileWidth": req.manifest.tile_width,
        "tileHeight": req.manifest.tile_height,
        "mapWidth": req.manifest.map_width,
        "mapHeight": req.manifest.map_height,
        "tilesetImage": tileset_name,
        "tilesetColumns": req.manifest.tileset_columns,
        "tileCount": req.manifest.tile_count,
        "layers": req.manifest.layers,
        "tileMeta": req.manifest.tile_meta,
        "terrains": req.manifest.terrains,
        "palette": req.manifest.palette,
    });
    let json_bytes = serde_json::to_vec_pretty(&payload)
        .map_err(|e| format!("Error serializando JSON: {e}"))?;
    atomic_write(&json_path, &json_bytes)?;

    Ok(ExportResult {
        written_files: vec![
            tileset_path.display().to_string(),
            json_path.display().to_string(),
        ],
    })
}

fn export_tiled_tmj(req: &ExportRequest, png_bytes: &[u8]) -> Result<ExportResult, String> {
    let dir = Path::new(&req.directory);
    fs::create_dir_all(dir).map_err(|e| format!("No se pudo crear carpeta destino: {e}"))?;

    let tileset_name = format!("{}_tileset.png", req.base_name);
    let tileset_path = dir.join(&tileset_name);
    let tmj_path = dir.join(format!("{}.tmj", req.base_name));
    atomic_write(&tileset_path, png_bytes)?;

    let mut tiled_layers: Vec<Value> = Vec::new();
    let mut next_layer_id = 1u32;
    let mut next_obj_id = 1u32;

    for layer in &req.manifest.layers {
        match layer {
            LayerData::Tile {
                name,
                visible,
                opacity,
                parallax_x,
                parallax_y,
                solid,
                cells,
                ..
            } => {
                let data: Vec<u32> = cells
                    .iter()
                    .map(|&cell| {
                        let (tid, fh, fv, rot) = unpack_cell(cell);
                        if tid == 0 {
                            0
                        } else {
                            tid | lozet_to_tiled_flags(fh, fv, rot)
                        }
                    })
                    .collect();
                tiled_layers.push(json!({
                    "id": next_layer_id,
                    "name": name,
                    "type": "tilelayer",
                    "width": req.manifest.map_width,
                    "height": req.manifest.map_height,
                    "visible": visible,
                    "opacity": opacity,
                    "x": 0,
                    "y": 0,
                    "parallaxx": parallax_x,
                    "parallaxy": parallax_y,
                    "properties": [
                        { "name": "solid", "type": "bool", "value": solid }
                    ],
                    "data": data,
                }));
                next_layer_id += 1;
            }
            LayerData::Entity {
                name,
                visible,
                opacity,
                entities,
                ..
            } => {
                let objects: Vec<Value> = entities
                    .iter()
                    .map(|ent| {
                        let props: Vec<Value> = ent
                            .properties
                            .iter()
                            .map(|(k, v)| {
                                let t = match v {
                                    Value::Bool(_) => "bool",
                                    Value::Number(n) if n.is_i64() || n.is_u64() => "int",
                                    Value::Number(_) => "float",
                                    _ => "string",
                                };
                                json!({ "name": k, "type": t, "value": v })
                            })
                            .collect();
                        let obj = json!({
                            "id": next_obj_id,
                            "name": ent.name,
                            "type": ent.kind,
                            "x": ent.x,
                            "y": ent.y,
                            "width": ent.width,
                            "height": ent.height,
                            "rotation": 0,
                            "visible": true,
                            "properties": props,
                        });
                        next_obj_id += 1;
                        obj
                    })
                    .collect();
                tiled_layers.push(json!({
                    "id": next_layer_id,
                    "name": name,
                    "type": "objectgroup",
                    "draworder": "topdown",
                    "visible": visible,
                    "opacity": opacity,
                    "x": 0,
                    "y": 0,
                    "objects": objects,
                }));
                next_layer_id += 1;
            }
        }
    }

    let img_w = req.manifest.tileset_columns.max(1) * req.manifest.tile_width;
    let rows = if req.manifest.tile_count == 0 {
        1
    } else {
        req.manifest
            .tile_count
            .div_ceil(req.manifest.tileset_columns.max(1))
    };
    let img_h = rows * req.manifest.tile_height;

    let tiles_meta: Vec<Value> = req
        .manifest
        .tile_meta
        .iter()
        .filter_map(|(k, meta)| {
            let tid = k.parse::<u32>().ok()?;
            if tid == 0 {
                return None;
            }
            let mut props = vec![
                json!({ "name": "solid", "type": "bool", "value": meta.solid }),
                json!({ "name": "tags", "type": "string", "value": meta.tags.join(",") }),
            ];
            for (pk, pv) in &meta.properties {
                props.push(json!({ "name": pk, "type": "string", "value": pv }));
            }
            Some(json!({
                "id": tid - 1,
                "type": meta.name,
                "properties": props,
            }))
        })
        .collect();

    let tmj = json!({
        "compressionlevel": -1,
        "height": req.manifest.map_height,
        "infinite": false,
        "layers": tiled_layers,
        "nextlayerid": next_layer_id,
        "nextobjectid": next_obj_id,
        "orientation": "orthogonal",
        "renderorder": "right-down",
        "tiledversion": "1.10.2",
        "tileheight": req.manifest.tile_height,
        "tilesets": [
            {
                "firstgid": 1,
                "name": req.base_name,
                "image": tileset_name,
                "imagewidth": img_w,
                "imageheight": img_h,
                "columns": req.manifest.tileset_columns.max(1),
                "margin": 0,
                "spacing": 0,
                "tilecount": req.manifest.tile_count,
                "tilewidth": req.manifest.tile_width,
                "tileheight": req.manifest.tile_height,
                "tiles": tiles_meta,
            }
        ],
        "tilewidth": req.manifest.tile_width,
        "type": "map",
        "version": "1.10",
        "width": req.manifest.map_width,
    });

    let tmj_bytes =
        serde_json::to_vec_pretty(&tmj).map_err(|e| format!("Error serializando .tmj: {e}"))?;
    atomic_write(&tmj_path, &tmj_bytes)?;

    Ok(ExportResult {
        written_files: vec![
            tileset_path.display().to_string(),
            tmj_path.display().to_string(),
        ],
    })
}

fn export_divyr_bundle(req: &ExportRequest, png_bytes: &[u8]) -> Result<ExportResult, String> {
    let dir = Path::new(&req.directory);
    fs::create_dir_all(dir).map_err(|e| format!("No se pudo crear carpeta destino: {e}"))?;

    let dfpg_name = format!("{}.dfpg", req.base_name);
    let dfpg_dir = dir.join(&dfpg_name);
    fs::create_dir_all(&dfpg_dir)
        .map_err(|e| format!("No se pudo crear carpeta {}: {e}", dfpg_dir.display()))?;

    let atlas_img = image::load_from_memory(png_bytes)
        .map_err(|e| format!("Error decodificando PNG del tileset: {e}"))?
        .to_rgba8();

    let mut written_files: Vec<String> = Vec::new();
    let mut graphs: Vec<Value> = Vec::new();
    let cols = req.manifest.tileset_columns.max(1);
    let tw = req.manifest.tile_width;
    let th = req.manifest.tile_height;

    for tid in 1..=req.manifest.tile_count {
        let idx = tid - 1;
        let col = idx % cols;
        let row = idx / cols;
        let ox = col * tw;
        let oy = row * th;
        let mut tile_img = RgbaImage::new(tw, th);
        for y in 0..th {
            for x in 0..tw {
                if ox + x < atlas_img.width() && oy + y < atlas_img.height() {
                    tile_img.put_pixel(x, y, *atlas_img.get_pixel(ox + x, oy + y));
                }
            }
        }
        let filename = format!("tile_{tid:04}.png");
        let tile_path = dfpg_dir.join(&filename);
        let mut buf = Cursor::new(Vec::<u8>::new());
        DynamicImage::ImageRgba8(tile_img)
            .write_to(&mut buf, ImageFormat::Png)
            .map_err(|e| format!("Error codificando {filename}: {e}"))?;
        atomic_write(&tile_path, buf.get_ref())?;

        let alias = req
            .manifest
            .tile_meta
            .get(&tid.to_string())
            .map(|m| m.name.clone())
            .filter(|n| !n.trim().is_empty())
            .unwrap_or_else(|| format!("tile_{tid:04}"));

        graphs.push(json!({
            "id": tid,
            "alias": alias,
            "image": filename,
        }));
    }

    let atlas_json_path = dfpg_dir.join("atlas.json");
    let atlas_json = json!({
        "version": "1.0",
        "name": req.base_name,
        "graphs": graphs,
    });
    let atlas_bytes = serde_json::to_vec_pretty(&atlas_json)
        .map_err(|e| format!("Error serializando atlas.json: {e}"))?;
    atomic_write(&atlas_json_path, &atlas_bytes)?;
    written_files.push(atlas_json_path.display().to_string());

    let mut divyr_layers: Vec<Value> = Vec::new();
    let mut divyr_entities: Vec<Value> = Vec::new();
    let map_w = req.manifest.map_width as usize;
    let map_h = req.manifest.map_height as usize;

    for layer in &req.manifest.layers {
        match layer {
            LayerData::Tile {
                name,
                parallax_x,
                parallax_y,
                solid,
                cells,
                ..
            } => {
                let mut rows: Vec<Vec<u32>> = Vec::with_capacity(map_h);
                for y in 0..map_h {
                    let mut row = Vec::with_capacity(map_w);
                    for x in 0..map_w {
                        let cell = cells.get(y * map_w + x).copied().unwrap_or(0);
                        let (tid, _, _, _) = unpack_cell(cell);
                        row.push(tid);
                    }
                    rows.push(row);
                }
                divyr_layers.push(json!({
                    "name": name,
                    "parallax_x": parallax_x,
                    "parallax_y": parallax_y,
                    "solid": solid,
                    "tiles": rows,
                }));
            }
            LayerData::Entity { name, entities, .. } => {
                for ent in entities {
                    divyr_entities.push(json!({
                        "layer": name,
                        "id": ent.id,
                        "name": ent.name,
                        "kind": ent.kind,
                        "x": ent.x,
                        "y": ent.y,
                        "width": ent.width,
                        "height": ent.height,
                        "properties": ent.properties,
                    }));
                }
            }
        }
    }

    let tilemap_path = dir.join(format!("{}.tilemap.json", req.base_name));
    let tilemap = json!({
        "version": "1.0",
        "width": req.manifest.map_width,
        "height": req.manifest.map_height,
        "tile_size": req.manifest.tile_width,
        "fpg": dfpg_name,
        "layers": divyr_layers,
        "entities": divyr_entities,
    });
    let tilemap_bytes = serde_json::to_vec_pretty(&tilemap)
        .map_err(|e| format!("Error serializando .tilemap.json: {e}"))?;
    atomic_write(&tilemap_path, &tilemap_bytes)?;
    written_files.push(tilemap_path.display().to_string());

    Ok(ExportResult { written_files })
}

pub fn export_project_impl(request: &ExportRequest) -> Result<ExportResult, String> {
    let png_bytes = BASE64
        .decode(request.tileset_png_base64.trim())
        .map_err(|e| format!("PNG base64 inválido: {e}"))?;
    match request.format {
        ExportFormat::LozetJson => export_lozet_json(request, &png_bytes),
        ExportFormat::TiledTmj => export_tiled_tmj(request, &png_bytes),
        ExportFormat::DivyrBundle => export_divyr_bundle(request, &png_bytes),
    }
}

#[tauri::command]
pub fn export_project(request: ExportRequest) -> Result<ExportResult, String> {
    export_project_impl(&request)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{pack_cell, EntityData, ProjectManifest, TileMetadata};
    use std::collections::HashMap;
    use tempfile::tempdir;

    fn sample_request(dir: &Path, format: ExportFormat) -> ExportRequest {
        let mut img = RgbaImage::new(32, 16);
        for y in 0..16 {
            for x in 0..16 {
                img.put_pixel(x, y, image::Rgba([56, 217, 169, 255]));
                img.put_pixel(16 + x, y, image::Rgba([245, 158, 11, 255]));
            }
        }
        let mut buf = Cursor::new(Vec::new());
        DynamicImage::ImageRgba8(img)
            .write_to(&mut buf, ImageFormat::Png)
            .unwrap();

        let mut tile_meta = HashMap::new();
        tile_meta.insert(
            "1".into(),
            TileMetadata {
                name: "grass".into(),
                tags: vec!["ground".into()],
                solid: true,
                properties: HashMap::new(),
            },
        );

        ExportRequest {
            directory: dir.display().to_string(),
            base_name: "level1".into(),
            format,
            manifest: ProjectManifest {
                schema_version: 1,
                name: "Level 1".into(),
                tile_width: 16,
                tile_height: 16,
                map_width: 2,
                map_height: 2,
                tileset_columns: 2,
                tile_count: 2,
                layers: vec![
                    LayerData::Tile {
                        id: "ground".into(),
                        name: "ground".into(),
                        visible: true,
                        locked: false,
                        opacity: 1.0,
                        solo: false,
                        parallax_x: 1.0,
                        parallax_y: 1.0,
                        solid: true,
                        cells: vec![pack_cell(1, false, false, 0), pack_cell(2, true, false, 1), 0, 1],
                        freehand_png_base64: None,
                    },
                    LayerData::Entity {
                        id: "ents".into(),
                        name: "entities".into(),
                        visible: true,
                        locked: false,
                        opacity: 1.0,
                        solo: false,
                        entities: vec![EntityData {
                            id: "e1".into(),
                            name: "Player".into(),
                            kind: "spawn".into(),
                            x: 16.0,
                            y: 0.0,
                            width: 16.0,
                            height: 16.0,
                            color: "#2dd4bf".into(),
                            properties: HashMap::new(),
                        }],
                    },
                ],
                tile_meta,
                terrains: vec![],
                palette: vec!["#f59e0b".into()],
                last_export: None,
            },
            tileset_png_base64: BASE64.encode(buf.into_inner()),
        }
    }

    #[test]
    fn tiled_flag_conversion_matches_all_d4_transforms() {
        for fh in [false, true] {
            for fv in [false, true] {
                for rot in 0u8..4 {
                    let flags = lozet_to_tiled_flags(fh, fv, rot);
                    let th = (flags & TILED_FLIP_H) != 0;
                    let tv = (flags & TILED_FLIP_V) != 0;
                    let td = (flags & TILED_FLIP_D) != 0;
                    for (x, y) in [(0, 0), (1, 0), (0, 1), (1, 1)] {
                        let lx1 = if fh { 1 - x } else { x };
                        let ly1 = if fv { 1 - y } else { y };
                        let lozet = match rot {
                            0 => (lx1, ly1),
                            1 => (1 - ly1, lx1),
                            2 => (1 - lx1, 1 - ly1),
                            3 => (ly1, 1 - lx1),
                            _ => unreachable!(),
                        };
                        let (mut tx, mut ty) = if td { (y, x) } else { (x, y) };
                        if th {
                            tx = 1 - tx;
                        }
                        if tv {
                            ty = 1 - ty;
                        }
                        assert_eq!(lozet, (tx, ty), "mismatch for fh={fh} fv={fv} rot={rot}");
                    }
                }
            }
        }
    }

    #[test]
    fn exports_lozet_json_tiled_tmj_and_divyr_bundle() {
        let dir = tempdir().unwrap();

        // Lozet JSON
        let r1 = export_project_impl(&sample_request(dir.path(), ExportFormat::LozetJson)).unwrap();
        assert_eq!(r1.written_files.len(), 2);
        let j: Value = serde_json::from_slice(&fs::read(dir.path().join("level1.json")).unwrap()).unwrap();
        assert_eq!(j["format"], "lozet-map");

        // Tiled TMJ
        let r2 = export_project_impl(&sample_request(dir.path(), ExportFormat::TiledTmj)).unwrap();
        assert_eq!(r2.written_files.len(), 2);
        let tmj: Value = serde_json::from_slice(&fs::read(dir.path().join("level1.tmj")).unwrap()).unwrap();
        assert_eq!(tmj["layers"][0]["type"], "tilelayer");
        assert_eq!(tmj["layers"][1]["type"], "objectgroup");
        let cell1 = tmj["layers"][0]["data"][1].as_u64().unwrap() as u32;
        assert_eq!(cell1, 2 | lozet_to_tiled_flags(true, false, 1));

        // Divyr Bundle
        let r3 = export_project_impl(&sample_request(dir.path(), ExportFormat::DivyrBundle)).unwrap();
        assert_eq!(r3.written_files.len(), 2);
        let dmap: Value =
            serde_json::from_slice(&fs::read(dir.path().join("level1.tilemap.json")).unwrap()).unwrap();
        assert_eq!(dmap["version"], "1.0");
        assert_eq!(dmap["fpg"], "level1.dfpg");
        assert_eq!(dmap["layers"][0]["tiles"][0][1], 2);
        assert!(dir.path().join("level1.dfpg/tile_0001.png").exists());
        assert!(dir.path().join("level1.dfpg/tile_0002.png").exists());
        let atlas: Value =
            serde_json::from_slice(&fs::read(dir.path().join("level1.dfpg/atlas.json")).unwrap()).unwrap();
        assert_eq!(atlas["graphs"][0]["alias"], "grass");
    }
}
