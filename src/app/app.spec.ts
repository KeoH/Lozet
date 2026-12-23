import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { AppComponent } from './app';
import { setFreehandPixel } from './core/engine/freehand-ops';
import { hexToRgba } from './core/engine/pixel-ops';

describe('AppComponent', () => {
  it('starts on welcome screen, allows direct canvas drawing, and extracts tiles with undo/redo', () => {
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideZonelessChangeDetection()],
    });
    const fixture = TestBed.createComponent(AppComponent);
    const comp = fixture.componentInstance;
    expect(comp.project.hasActiveProject()).toBe(false);
    expect(comp.project.layers().length).toBe(0);

    comp.project.createNewProject({
      name: 'Nivel Vacío',
      mapWidth: 4,
      mapHeight: 4,
      tileWidth: 8,
      tileHeight: 8,
    });
    expect(comp.project.hasActiveProject()).toBe(true);
    expect(comp.project.atlas.tileCount).toBe(0);
    expect(comp.tools.activeTileId()).toBe(0);
    expect(comp.tools.activeTool()).toBe('pencil');
    expect(comp.project.dirty()).toBe(false);

    // Draw directly on cell (0,0) without creating a tile first
    const layer = comp.project.activeTileLayer()!;
    const buf = comp.project.ensureFreehandBuffer(layer);
    const before = new Uint8ClampedArray(buf);
    setFreehandPixel(buf, 32, 32, 2, 3, hexToRgba('#f59e0b'));
    comp.project.commitFreehandChange(layer.id, before, new Uint8ClampedArray(buf), 'Lápiz libre');
    expect(comp.project.dirty()).toBe(true);

    const unloadEv = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent;
    comp.onBeforeUnload(unloadEv);
    expect(unloadEv.defaultPrevented).toBe(true);

    // Extract drawn cell into the Tileset collection
    const extracted = comp.project.extractCellsToTileset(0, 0, 0, 0);
    expect(extracted).toBe(1);
    expect(comp.project.atlas.tileCount).toBe(1);
    expect(comp.tools.activeTileId()).toBe(1);
    expect(layer.cells[0]).toBe(1);
    expect(comp.project.atlas.getPixelHex(1, 2, 3)).toBe('#f59e0b');

    // Undo restores freehand pixels and clears tile from atlas
    comp.history.undo();
    expect(comp.project.atlas.tileCount).toBe(0);
    expect(layer.cells[0]).toBe(0);

    // Redo extracts it back cleanly
    comp.history.redo();
    expect(comp.project.atlas.tileCount).toBe(1);
    expect(layer.cells[0]).toBe(1);
  });
});
