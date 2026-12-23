use serde::{Deserialize, Serialize};
use std::collections::HashMap;

pub const TILE_ID_MASK: u32 = 0x0FFF_FFFF;
pub const FLIP_H_BIT: u32 = 1 << 28;
pub const FLIP_V_BIT: u32 = 1 << 29;
pub const ROT_SHIFT: u32 = 30;

pub fn pack_cell(tile_id: u32, flip_h: bool, flip_v: bool, rotation: u8) -> u32 {
    if tile_id == 0 {
        return 0;
    }
    let id = tile_id & TILE_ID_MASK;
    let fh = if flip_h { FLIP_H_BIT } else { 0 };
    let fv = if flip_v { FLIP_V_BIT } else { 0 };
    let rot = ((rotation & 0b11) as u32) << ROT_SHIFT;
    id | fh | fv | rot
}

pub fn unpack_cell(cell: u32) -> (u32, bool, bool, u8) {
    let tile_id = cell & TILE_ID_MASK;
    if tile_id == 0 {
        return (0, false, false, 0);
    }
    let flip_h = (cell & FLIP_H_BIT) != 0;
    let flip_v = (cell & FLIP_V_BIT) != 0;
    let rotation = ((cell >> ROT_SHIFT) & 0b11) as u8;
    (tile_id, flip_h, flip_v, rotation)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    pub identifier: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TileMetadata {
    pub name: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub solid: bool,
    #[serde(default)]
    pub properties: HashMap<String, serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EntityData {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    #[serde(default = "default_entity_color")]
    pub color: String,
    #[serde(default)]
    pub properties: HashMap<String, serde_json::Value>,
}

fn default_entity_color() -> String {
    "#f59e0b".to_string()
}

fn default_parallax() -> f64 {
    1.0
}

fn default_opacity() -> f64 {
    1.0
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum LayerData {
    Tile {
        id: String,
        name: String,
        visible: bool,
        locked: bool,
        #[serde(default = "default_opacity")]
        opacity: f64,
        #[serde(default)]
        solo: bool,
        #[serde(default = "default_parallax")]
        parallax_x: f64,
        #[serde(default = "default_parallax")]
        parallax_y: f64,
        #[serde(default)]
        solid: bool,
        cells: Vec<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        freehand_png_base64: Option<String>,
    },
    Entity {
        id: String,
        name: String,
        visible: bool,
        locked: bool,
        #[serde(default = "default_opacity")]
        opacity: f64,
        #[serde(default)]
        solo: bool,
        #[serde(default)]
        entities: Vec<EntityData>,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TerrainRuleSet {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub rules: HashMap<String, Vec<u32>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LastExportConfig {
    pub directory: String,
    pub base_name: String,
    pub format: ExportFormat,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectManifest {
    pub schema_version: u32,
    pub name: String,
    pub tile_width: u32,
    pub tile_height: u32,
    pub map_width: u32,
    pub map_height: u32,
    pub tileset_columns: u32,
    pub tile_count: u32,
    pub layers: Vec<LayerData>,
    #[serde(default)]
    pub tile_meta: HashMap<String, TileMetadata>,
    #[serde(default)]
    pub terrains: Vec<TerrainRuleSet>,
    #[serde(default)]
    pub palette: Vec<String>,
    #[serde(default)]
    pub last_export: Option<LastExportConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadedTmap {
    pub manifest: ProjectManifest,
    pub tileset_png_base64: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportRequest {
    pub path: String,
    pub tile_width: u32,
    pub tile_height: u32,
    #[serde(default)]
    pub margin: u32,
    #[serde(default)]
    pub spacing: u32,
    #[serde(default = "default_true")]
    pub deduplicate: bool,
    #[serde(default)]
    pub detect_transforms: bool,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportStats {
    pub scanned_cells: usize,
    pub non_empty_cells: usize,
    pub unique_tiles: usize,
    pub exact_duplicates_removed: usize,
    pub transform_matches: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResult {
    pub tileset_png_base64: String,
    pub columns: u32,
    pub tile_count: u32,
    pub map_width: u32,
    pub map_height: u32,
    pub cells: Vec<u32>,
    pub stats: ImportStats,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ExportFormat {
    LozetJson,
    TiledTmj,
    DivyrBundle,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportRequest {
    pub directory: String,
    pub base_name: String,
    pub format: ExportFormat,
    pub manifest: ProjectManifest,
    pub tileset_png_base64: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub written_files: Vec<String>,
}
