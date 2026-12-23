import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { AppComponent } from './app';

describe('AppComponent', () => {
  it('starts on welcome screen and creates new levels with an empty tileset', () => {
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
      mapWidth: 16,
      mapHeight: 12,
      tileWidth: 16,
      tileHeight: 16,
    });
    expect(comp.project.hasActiveProject()).toBe(true);
    expect(comp.project.atlas.tileCount).toBe(0);
    expect(comp.tools.activeTileId()).toBe(0);
    expect(comp.project.dirty()).toBe(false);

    // Modifying marks dirty and blocks beforeunload
    comp.project.addEmptyTile();
    expect(comp.project.atlas.tileCount).toBe(1);
    expect(comp.project.dirty()).toBe(true);

    const unloadEv = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent;
    comp.onBeforeUnload(unloadEv);
    expect(unloadEv.defaultPrevented).toBe(true);
  });
});
