#!/usr/bin/env python3
"""Generates Lozet PNG and ICO desktop icons using Pillow (zero external binaries)."""

from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "src-tauri" / "icons"
SIZE = 512


def render_master() -> Image.Image:
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Rounded obsidian studio badge
    pad = 24
    draw.rounded_rectangle(
        [pad, pad, SIZE - pad, SIZE - pad],
        radius=104,
        fill=(19, 23, 34, 255),
        outline=(51, 61, 84, 255),
        width=12,
    )

    # Soft amber & teal glow
    glow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([216, 60, 456, 300], fill=(245, 158, 11, 52))
    gd.ellipse([72, 210, 310, 448], fill=(45, 212, 191, 40))
    img = Image.alpha_composite(img, glow)
    draw = ImageDraw.Draw(img)

    # Subtle inner grid border
    draw.rounded_rectangle(
        [92, 92, 420, 420],
        radius=44,
        outline=(36, 44, 61, 255),
        width=8,
    )

    # Top-left tile (slate)
    draw.rounded_rectangle(
        [108, 108, 244, 244],
        radius=28,
        fill=(36, 44, 61, 255),
        outline=(60, 72, 100, 255),
        width=8,
    )
    draw.rounded_rectangle([140, 140, 172, 172], radius=6, fill=(79, 93, 125, 180))

    # Top-right tile (elevated amber hero loseta)
    draw.rounded_rectangle(
        [272, 88, 424, 240],
        radius=32,
        fill=(245, 158, 11, 255),
    )
    draw.rounded_rectangle([298, 114, 344, 160], radius=8, fill=(254, 243, 199, 145))
    draw.rounded_rectangle([358, 114, 396, 152], radius=8, fill=(254, 243, 199, 85))
    draw.rounded_rectangle([298, 174, 336, 212], radius=8, fill=(146, 64, 14, 85))

    # Bottom-left tile (teal accent loseta)
    draw.rounded_rectangle(
        [108, 268, 244, 404],
        radius=28,
        fill=(20, 184, 166, 255),
    )
    draw.rounded_rectangle([136, 296, 176, 336], radius=8, fill=(204, 251, 241, 130))

    # Bottom-right tile (dark pixel-edit preview tile)
    draw.rounded_rectangle(
        [268, 268, 404, 404],
        radius=28,
        fill=(26, 32, 48, 255),
        outline=(51, 61, 84, 255),
        width=8,
    )
    draw.rounded_rectangle([304, 304, 332, 332], radius=4, fill=(245, 158, 11, 255))
    draw.rounded_rectangle([340, 304, 368, 332], radius=4, fill=(45, 212, 191, 220))
    draw.rounded_rectangle([304, 340, 332, 368], radius=4, fill=(45, 212, 191, 140))

    return img


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    master = render_master()
    targets = {
        "32x32.png": 32,
        "64x64.png": 64,
        "128x128.png": 128,
        "128x128@2x.png": 256,
        "icon.png": 512,
    }
    for name, px in targets.items():
        resized = master.resize((px, px), Image.Resampling.LANCZOS)
        resized.save(OUT / name, format="PNG")
    master.save(
        OUT / "icon.ico",
        format="ICO",
        sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    print(f"Generated icons in {OUT}")


if __name__ == "__main__":
    main()
