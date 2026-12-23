# Lozet

Editor de tilesets, tilemaps y niveles pixel-perfect de **KeoH Game Suite** (`dev.lozet.studio`).

Inspirado en **Pyxel Edit** y ampliado con herramientas modernas de diseño de niveles:

- **Tiles instanciados en vivo:** edita píxeles directamente sobre el nivel y todas las instancias se actualizan al instante (incluso si están rotadas o espejadas).
- **Transformaciones sin duplicación:** celdas `Uint32Array` con bit-packing (`tileId` de 28 bits, `flipH`, `flipV`, `rotation` 0/90/180/270).
- **Montaje rápido de niveles:** Tile Placer con modificadores, pinceles multitile (*Stamps*), auto-tiling 4-bit (NESW) y capas de entidades.
- **Pixel art sobre el mapa:** lápiz, goma, línea, rectángulo, bote de pintura consciente del tile (`Shift` para expandir a vecinos), desplazamiento cíclico *wrap-around* y *Palette Shading* con *hue-shifting*.
- **Importación inteligente en Rust:** troceado de PNG/mockups con deduplicación exacta y detección opcional de rotaciones/espejados `D4`.
- **Persistencia y exportación:** proyectos `.tmap` (ZIP con `project.json` + `tileset.png`), exportación atómica a **Lozet JSON + PNG**, **Tiled `.tmj` + PNG** y **Divyr `.tilemap.json` + `.dfpg`**, con atajo global `Ctrl+Shift+E` para repetir la última exportación.

## Requisitos

- Node.js 22+ y `pnpm`
- Rust stable + dependencias Linux de Tauri (`libwebkit2gtk-4.1-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`, etc.)
- Python 3 + Pillow (solo para regenerar iconos con `make icons`)

## Comandos principales

```bash
make install          # Instalar dependencias JS/TS con pnpm
make icons            # Regenerar iconos PNG/ICO en src-tauri/icons/
make install-desktop  # Instalar .desktop e iconos hicolor (Ubuntu/Wayland)
make web              # Ejecutar frontend en navegador (http://localhost:1460)
make dev              # Ejecutar app de escritorio Tauri + Angular
make build            # Compilar frontend de producción
make check            # Verificar workspace Rust
make test             # Ejecutar tests Vitest + Rust
make bundle           # Generar paquetes Linux (.deb, .rpm, .AppImage)
```

## Atajos rápidos

| Atajo | Acción |
| :--- | :--- |
| `B` / `1` | Tile Placer |
| `M` / `2` | Stamp Multitile |
| `A` / `3` | Auto-Tile (4-bit NESW) |
| `O` / `4` | Entidades |
| `P` / `5` | Lápiz (píxel en vivo) |
| `E` / `6` | Goma (píxel en vivo) |
| `L` / `7` | Línea |
| `U` / `8` | Rectángulo |
| `F` / `9` | Bote de pintura (`Shift` expande a vecinos) |
| `W` | Offset Wrap |
| `I` | Cuentagotas de color |
| `R` / `H` / `V` | Rotar 90° / Espejar H / Espejar V |
| `G` / `K` | Rejilla / Colisiones |
| `Space` + arrastre | Desplazar vista (*pan*) |
| `Ctrl+Z` / `Ctrl+Y` | Deshacer / Rehacer |
| `Ctrl+S` / `Ctrl+O` | Guardar / Abrir `.tmap` |
| `Ctrl+Shift+E` | Repetir última exportación |
