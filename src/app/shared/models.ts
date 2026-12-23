export type ToolId =
  | 'tile-placer'
  | 'stamp'
  | 'autotile'
  | 'entity'
  | 'pencil'
  | 'eraser'
  | 'line'
  | 'rect'
  | 'bucket'
  | 'offset'
  | 'eyedropper'
  | 'extract-tile';

export type RotationQuarter = 0 | 1 | 2 | 3;

export type ExportFormat = 'lozetJson' | 'tiledTmj' | 'divyrBundle';

export type DockTab = 'tileset' | 'layers' | 'palette' | 'autotile';

export interface TileMetadata {
  name: string;
  tags: string[];
  solid: boolean;
  properties: Record<string, string | number | boolean>;
}

export interface MapEntity {
  id: string;
  name: string;
  kind: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  properties: Record<string, string | number | boolean>;
}

export interface BaseLayer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  solo: boolean;
}

export interface TileLayer extends BaseLayer {
  type: 'tile';
  parallaxX: number;
  parallaxY: number;
  solid: boolean;
  cells: Uint32Array;
  /** Optional freehand RGBA pixel canvas (worldW × worldH × 4) for unmapped cells. */
  freehandPixels?: Uint8ClampedArray | null;
  freehandVersion?: number;
}

export interface EntityLayer extends BaseLayer {
  type: 'entity';
  entities: MapEntity[];
}

export type MapLayer = TileLayer | EntityLayer;

export interface TerrainRuleSet {
  id: string;
  name: string;
  /** Maps 4-bit cardinal mask string ("0".."15", bits N=1, E=2, S=4, W=8) to variant tileIds. */
  rules: Record<string, number[]>;
}

export interface LastExportConfig {
  directory: string;
  baseName: string;
  format: ExportFormat;
}

export interface StampBrush {
  width: number;
  height: number;
  /** Row-major packed Uint32 cell values */
  cells: number[];
}

export interface CellDelta {
  index: number;
  before: number;
  after: number;
}

export interface SerializedTileLayer {
  type: 'tile';
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  solo: boolean;
  parallaxX: number;
  parallaxY: number;
  solid: boolean;
  cells: number[];
  freehandPngBase64?: string | null;
}

export interface SerializedEntityLayer {
  type: 'entity';
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  solo: boolean;
  entities: MapEntity[];
}

export type SerializedLayer = SerializedTileLayer | SerializedEntityLayer;

export interface ProjectManifest {
  schemaVersion: number;
  name: string;
  tileWidth: number;
  tileHeight: number;
  mapWidth: number;
  mapHeight: number;
  tilesetColumns: number;
  tileCount: number;
  layers: SerializedLayer[];
  tileMeta: Record<string, TileMetadata>;
  terrains: TerrainRuleSet[];
  palette: string[];
  lastExport: LastExportConfig | null;
}

export interface LoadedTmap {
  manifest: ProjectManifest;
  tilesetPngBase64: string;
}

export interface ImportRequest {
  path: string;
  tileWidth: number;
  tileHeight: number;
  margin: number;
  spacing: number;
  deduplicate: boolean;
  detectTransforms: boolean;
}

export interface ImportStats {
  scannedCells: number;
  nonEmptyCells: number;
  uniqueTiles: number;
  exactDuplicatesRemoved: number;
  transformMatches: number;
}

export interface ImportResult {
  tilesetPngBase64: string;
  columns: number;
  tileCount: number;
  mapWidth: number;
  mapHeight: number;
  cells: number[];
  stats: ImportStats;
}

export interface ExportRequest {
  directory: string;
  baseName: string;
  format: ExportFormat;
  manifest: ProjectManifest;
  tilesetPngBase64: string;
}

export interface ExportResult {
  writtenFiles: string[];
}

export interface ToastMessage {
  id: number;
  text: string;
  kind: 'info' | 'success' | 'error';
}
