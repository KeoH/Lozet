use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use image::{DynamicImage, ImageFormat, RgbaImage};
use std::collections::HashMap;
use std::io::Cursor;

use crate::models::{pack_cell, ImportRequest, ImportResult, ImportStats};

#[derive(Clone, Copy)]
pub struct DeduplicateOptions {
    pub tile_width: u32,
    pub tile_height: u32,
    pub margin: u32,
    pub spacing: u32,
    pub deduplicate: bool,
    pub detect_transforms: bool,
}

fn fnv1a_64(bytes: &[u8]) -> u64 {
    let mut hash: u64 = 0xcbf29ce484222325;
    for &b in bytes {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

fn is_fully_transparent(pixels: &[u8]) -> bool {
    pixels.chunks_exact(4).all(|px| px[3] == 0)
}

/// Forward transform matching TS `mapTilePixelToCellPixel` and Canvas renderer:
/// 1) apply flipH / flipV, 2) apply clockwise rotation (0=0°, 1=90°, 2=180°, 3=270°).
fn transform_tile_pixels(
    src: &[u8],
    tw: u32,
    th: u32,
    flip_h: bool,
    flip_v: bool,
    rot: u8,
) -> Vec<u8> {
    let mut out = vec![0u8; src.len()];
    let w = tw as usize;
    let h = th as usize;
    for ty in 0..h {
        for tx in 0..w {
            let x1 = if flip_h { w - 1 - tx } else { tx };
            let y1 = if flip_v { h - 1 - ty } else { ty };
            let (dx, dy) = match rot & 0b11 {
                0 => (x1, y1),
                1 => (h - 1 - y1, x1),
                2 => (w - 1 - x1, h - 1 - y1),
                3 => (y1, w - 1 - x1),
                _ => unreachable!(),
            };
            let si = (ty * w + tx) * 4;
            let di = (dy * w + dx) * 4;
            out[di..di + 4].copy_from_slice(&src[si..si + 4]);
        }
    }
    out
}

fn extract_tile(img: &RgbaImage, ox: u32, oy: u32, tw: u32, th: u32) -> Vec<u8> {
    let mut buf = Vec::with_capacity((tw * th * 4) as usize);
    for y in 0..th {
        for x in 0..tw {
            let px = img.get_pixel(ox + x, oy + y);
            buf.extend_from_slice(&px.0);
        }
    }
    buf
}

pub fn encode_rgba_png_base64(img: &RgbaImage) -> Result<String, String> {
    let mut out = Cursor::new(Vec::<u8>::new());
    DynamicImage::ImageRgba8(img.clone())
        .write_to(&mut out, ImageFormat::Png)
        .map_err(|e| format!("Error codificando tileset PNG: {e}"))?;
    Ok(BASE64.encode(out.into_inner()))
}

pub fn deduplicate_rgba_image(
    img: &RgbaImage,
    opts: DeduplicateOptions,
) -> Result<ImportResult, String> {
    if opts.tile_width == 0 || opts.tile_height == 0 {
        return Err("El tamaño del tile debe ser mayor que 0".into());
    }
    let img_w = img.width();
    let img_h = img.height();
    let usable_w = img_w.saturating_sub(opts.margin);
    let usable_h = img_h.saturating_sub(opts.margin);
    if usable_w < opts.tile_width || usable_h < opts.tile_height {
        return Err("La imagen es más pequeña que un tile con el margen indicado".into());
    }

    let step_x = opts.tile_width + opts.spacing;
    let step_y = opts.tile_height + opts.spacing;
    let map_width = (usable_w - opts.tile_width) / step_x + 1;
    let map_height = (usable_h - opts.tile_height) / step_y + 1;

    let allow_90 = opts.tile_width == opts.tile_height;
    let mut unique_tiles: Vec<Vec<u8>> = Vec::new();
    // Maps hash of raw pixels (either canonical or transformed variant) -> list of (tile_id, flip_h, flip_v, rot)
    let mut lookup: HashMap<u64, Vec<(u32, bool, bool, u8)>> = HashMap::new();
    let mut cells: Vec<u32> = Vec::with_capacity((map_width * map_height) as usize);

    let mut non_empty_cells = 0usize;
    let mut exact_duplicates_removed = 0usize;
    let mut transform_matches = 0usize;

    let transforms: Vec<(bool, bool, u8)> = if opts.detect_transforms {
        let mut list = vec![
            (false, false, 0),
            (true, false, 0),
            (false, true, 0),
            (false, false, 2),
        ];
        if allow_90 {
            list.extend_from_slice(&[
                (false, false, 1),
                (false, false, 3),
                (true, false, 1),
                (false, true, 1),
            ]);
        }
        list
    } else {
        vec![(false, false, 0)]
    };

    for row in 0..map_height {
        for col in 0..map_width {
            let ox = opts.margin + col * step_x;
            let oy = opts.margin + row * step_y;
            let tile_pixels = extract_tile(img, ox, oy, opts.tile_width, opts.tile_height);

            if is_fully_transparent(&tile_pixels) {
                cells.push(0);
                continue;
            }
            non_empty_cells += 1;

            if opts.deduplicate {
                let h = fnv1a_64(&tile_pixels);
                let mut matched: Option<(u32, bool, bool, u8)> = None;
                if let Some(candidates) = lookup.get(&h) {
                    for &(tid, fh, fv, rot) in candidates {
                        let canonical = &unique_tiles[(tid - 1) as usize];
                        let candidate_pixels = if !fh && !fv && rot == 0 {
                            canonical.clone()
                        } else {
                            transform_tile_pixels(
                                canonical,
                                opts.tile_width,
                                opts.tile_height,
                                fh,
                                fv,
                                rot,
                            )
                        };
                        if candidate_pixels == tile_pixels {
                            matched = Some((tid, fh, fv, rot));
                            break;
                        }
                    }
                }

                if let Some((tid, fh, fv, rot)) = matched {
                    if !fh && !fv && rot == 0 {
                        exact_duplicates_removed += 1;
                    } else {
                        transform_matches += 1;
                    }
                    cells.push(pack_cell(tid, fh, fv, rot));
                    continue;
                }
            }

            // Register as new canonical tile
            let tid = (unique_tiles.len() + 1) as u32;
            if opts.deduplicate {
                for &(fh, fv, rot) in &transforms {
                    let variant = if !fh && !fv && rot == 0 {
                        tile_pixels.clone()
                    } else {
                        transform_tile_pixels(
                            &tile_pixels,
                            opts.tile_width,
                            opts.tile_height,
                            fh,
                            fv,
                            rot,
                        )
                    };
                    let vh = fnv1a_64(&variant);
                    lookup.entry(vh).or_default().push((tid, fh, fv, rot));
                }
            }
            unique_tiles.push(tile_pixels);
            cells.push(pack_cell(tid, false, false, 0));
        }
    }

    let tile_count = unique_tiles.len() as u32;
    let columns = if tile_count == 0 {
        1
    } else {
        (tile_count as f64).sqrt().ceil().clamp(1.0, 16.0) as u32
    };
    let rows = if tile_count == 0 {
        1
    } else {
        tile_count.div_ceil(columns)
    };

    let mut atlas = RgbaImage::new(columns * opts.tile_width, rows * opts.tile_height);
    for (idx, pixels) in unique_tiles.iter().enumerate() {
        let col = (idx as u32) % columns;
        let row = (idx as u32) / columns;
        let ox = col * opts.tile_width;
        let oy = row * opts.tile_height;
        for y in 0..opts.tile_height {
            for x in 0..opts.tile_width {
                let pi = ((y * opts.tile_width + x) * 4) as usize;
                atlas.put_pixel(
                    ox + x,
                    oy + y,
                    image::Rgba([pixels[pi], pixels[pi + 1], pixels[pi + 2], pixels[pi + 3]]),
                );
            }
        }
    }

    let tileset_png_base64 = encode_rgba_png_base64(&atlas)?;
    Ok(ImportResult {
        tileset_png_base64,
        columns,
        tile_count,
        map_width,
        map_height,
        cells,
        stats: ImportStats {
            scanned_cells: (map_width * map_height) as usize,
            non_empty_cells,
            unique_tiles: unique_tiles.len(),
            exact_duplicates_removed,
            transform_matches,
        },
    })
}

#[tauri::command]
pub fn import_and_deduplicate(request: ImportRequest) -> Result<ImportResult, String> {
    let img = image::open(&request.path)
        .map_err(|e| format!("No se pudo abrir la imagen {}: {e}", request.path))?
        .to_rgba8();
    deduplicate_rgba_image(
        &img,
        DeduplicateOptions {
            tile_width: request.tile_width,
            tile_height: request.tile_height,
            margin: request.margin,
            spacing: request.spacing,
            deduplicate: request.deduplicate,
            detect_transforms: request.detect_transforms,
        },
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::unpack_cell;

    fn make_asym_tile() -> Vec<u8> {
        // 4x4 asymmetric tile with unique corners so every D4 variant is distinct
        let mut px = vec![0u8; 4 * 4 * 4];
        let set = |buf: &mut [u8], x: usize, y: usize, rgba: [u8; 4]| {
            let i = (y * 4 + x) * 4;
            buf[i..i + 4].copy_from_slice(&rgba);
        };
        set(&mut px, 0, 0, [255, 0, 0, 255]);
        set(&mut px, 1, 0, [255, 200, 0, 255]);
        set(&mut px, 3, 0, [0, 255, 0, 255]);
        set(&mut px, 0, 3, [0, 0, 255, 255]);
        px
    }

    fn blit(img: &mut RgbaImage, ox: u32, oy: u32, tile: &[u8], size: u32) {
        for y in 0..size {
            for x in 0..size {
                let i = ((y * size + x) * 4) as usize;
                img.put_pixel(ox + x, oy + y, image::Rgba([tile[i], tile[i + 1], tile[i + 2], tile[i + 3]]));
            }
        }
    }

    #[test]
    fn deduplicates_exact_and_d4_transforms_with_lossless_reconstruction() {
        let base = make_asym_tile();
        let fh = transform_tile_pixels(&base, 4, 4, true, false, 0);
        let rot90 = transform_tile_pixels(&base, 4, 4, false, false, 1);
        let fh_rot90 = transform_tile_pixels(&base, 4, 4, true, false, 1);

        // 3x2 map: [base, base, fh] / [rot90, empty, fh_rot90]
        let mut mockup = RgbaImage::new(12, 8);
        blit(&mut mockup, 0, 0, &base, 4);
        blit(&mut mockup, 4, 0, &base, 4);
        blit(&mut mockup, 8, 0, &fh, 4);
        blit(&mut mockup, 0, 4, &rot90, 4);
        // (4, 4) stays transparent
        blit(&mut mockup, 8, 4, &fh_rot90, 4);

        let res = deduplicate_rgba_image(
            &mockup,
            DeduplicateOptions {
                tile_width: 4,
                tile_height: 4,
                margin: 0,
                spacing: 0,
                deduplicate: true,
                detect_transforms: true,
            },
        )
        .unwrap();

        assert_eq!(res.map_width, 3);
        assert_eq!(res.map_height, 2);
        assert_eq!(res.tile_count, 1);
        assert_eq!(res.stats.scanned_cells, 6);
        assert_eq!(res.stats.non_empty_cells, 5);
        assert_eq!(res.stats.exact_duplicates_removed, 1);
        assert_eq!(res.stats.transform_matches, 3);
        assert_eq!(res.cells[4], 0);

        // Verify every cell reconstructs the exact original pixels
        let atlas_bytes = BASE64.decode(&res.tileset_png_base64).unwrap();
        let atlas = image::load_from_memory(&atlas_bytes).unwrap().to_rgba8();
        let canonical = extract_tile(&atlas, 0, 0, 4, 4);
        for (idx, &cell) in res.cells.iter().enumerate() {
            let col = (idx as u32) % 3;
            let row = (idx as u32) / 3;
            let expected = extract_tile(&mockup, col * 4, row * 4, 4, 4);
            let (tid, is_fh, is_fv, rot) = unpack_cell(cell);
            if tid == 0 {
                assert!(is_fully_transparent(&expected));
            } else {
                assert_eq!(tid, 1);
                let reconstructed = transform_tile_pixels(&canonical, 4, 4, is_fh, is_fv, rot);
                assert_eq!(reconstructed, expected, "mismatch at cell index {idx}");
            }
        }
    }
}
