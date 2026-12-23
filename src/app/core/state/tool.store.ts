import { Injectable, computed, signal } from '@angular/core';
import type { RotationQuarter, StampBrush, ToolId } from '../../shared/models';
import { generateShadingRamp } from '../engine/palette-shading';

const DEFAULT_PALETTE = [
  '#0d1017',
  '#1e2433',
  '#334155',
  '#475569',
  '#94a3b8',
  '#e6edf3',
  '#78350f',
  '#92400e',
  '#d97706',
  '#f59e0b',
  '#fbbf24',
  '#fef3c7',
  '#0f766e',
  '#14b8a6',
  '#2dd4bf',
  '#15803d',
  '#22c55e',
  '#4ade80',
  '#0284c7',
  '#38bdf8',
  '#7dd3fc',
  '#b91c1c',
  '#ef4444',
  '#8b5cf6',
];

@Injectable({ providedIn: 'root' })
export class ToolStore {
  readonly activeTool = signal<ToolId>('tile-placer');
  readonly activeTileId = signal(1);
  readonly activeStamp = signal<StampBrush | null>(null);
  readonly activeTerrainId = signal<string | null>(null);

  readonly brushFlipH = signal(false);
  readonly brushFlipV = signal(false);
  readonly brushRotation = signal<RotationQuarter>(0);

  readonly activeColor = signal('#f59e0b');
  readonly palette = signal<string[]>([...DEFAULT_PALETTE]);
  readonly shadingRamp = computed(() => generateShadingRamp(this.activeColor(), 3));

  readonly showGrid = signal(true);
  readonly showPixelGrid = signal(true);
  readonly showCollisions = signal(false);
  readonly highlightInstances = signal(true);
  readonly snapEntitiesToGrid = signal(true);

  readonly fillRectShape = signal(false);

  setTool(tool: ToolId): void {
    this.activeTool.set(tool);
  }

  rotateCW(): void {
    this.brushRotation.update((r) => ((r + 1) & 0b11) as RotationQuarter);
  }

  toggleFlipH(): void {
    this.brushFlipH.update((v) => !v);
  }

  toggleFlipV(): void {
    this.brushFlipV.update((v) => !v);
  }

  resetTransform(): void {
    this.brushFlipH.set(false);
    this.brushFlipV.set(false);
    this.brushRotation.set(0);
  }

  setColor(hex: string): void {
    this.activeColor.set(hex.toLowerCase());
  }

  addColorToPalette(hex: string): void {
    const norm = hex.toLowerCase();
    this.palette.update((list) => (list.includes(norm) ? list : [...list, norm]));
  }

  removeColorFromPalette(hex: string): void {
    const norm = hex.toLowerCase();
    this.palette.update((list) => (list.length <= 1 ? list : list.filter((c) => c !== norm)));
  }

  selectSingleTile(tileId: number): void {
    this.activeTileId.set(tileId);
    this.activeStamp.set(null);
  }
}
