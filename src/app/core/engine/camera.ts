export const ZOOM_STEPS = [0.5, 1, 2, 3, 4, 6, 8, 12, 16, 24];

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export function createCamera(x = 0, y = 0, zoom = 3): CameraState {
  return { x, y, zoom };
}

export function screenToWorld(
  cam: CameraState,
  sx: number,
  sy: number,
): { x: number; y: number } {
  return {
    x: (sx - cam.x) / cam.zoom,
    y: (sy - cam.y) / cam.zoom,
  };
}

export function worldToScreen(
  cam: CameraState,
  wx: number,
  wy: number,
): { x: number; y: number } {
  return {
    x: wx * cam.zoom + cam.x,
    y: wy * cam.zoom + cam.y,
  };
}

export function screenToTile(
  cam: CameraState,
  sx: number,
  sy: number,
  tileWidth: number,
  tileHeight: number,
): { tx: number; ty: number; px: number; py: number } {
  const w = screenToWorld(cam, sx, sy);
  const tx = Math.floor(w.x / tileWidth);
  const ty = Math.floor(w.y / tileHeight);
  const px = Math.floor(w.x - tx * tileWidth);
  const py = Math.floor(w.y - ty * tileHeight);
  return { tx, ty, px, py };
}

export function zoomAtScreenPoint(
  cam: CameraState,
  nextZoom: number,
  sx: number,
  sy: number,
): CameraState {
  const clamped = Math.max(ZOOM_STEPS[0], Math.min(ZOOM_STEPS[ZOOM_STEPS.length - 1], nextZoom));
  const world = screenToWorld(cam, sx, sy);
  return {
    zoom: clamped,
    x: Math.round(sx - world.x * clamped),
    y: Math.round(sy - world.y * clamped),
  };
}

export function stepZoom(current: number, direction: 1 | -1): number {
  if (direction > 0) {
    for (const z of ZOOM_STEPS) {
      if (z > current + 0.001) return z;
    }
    return ZOOM_STEPS[ZOOM_STEPS.length - 1];
  }
  for (let i = ZOOM_STEPS.length - 1; i >= 0; i--) {
    if (ZOOM_STEPS[i] < current - 0.001) return ZOOM_STEPS[i];
  }
  return ZOOM_STEPS[0];
}

export function fitCameraToMap(
  viewWidth: number,
  viewHeight: number,
  worldWidth: number,
  worldHeight: number,
): CameraState {
  const pad = 48;
  const availW = Math.max(64, viewWidth - pad * 2);
  const availH = Math.max(64, viewHeight - pad * 2);
  const raw = Math.min(availW / worldWidth, availH / worldHeight);
  let chosen = ZOOM_STEPS[0];
  for (const step of ZOOM_STEPS) {
    if (step <= raw) chosen = step;
  }
  return {
    zoom: chosen,
    x: Math.round((viewWidth - worldWidth * chosen) / 2),
    y: Math.round((viewHeight - worldHeight * chosen) / 2),
  };
}
