"""Read PNG dimensions and alpha bounds. Write JSON only, without editing images."""

import argparse
import hashlib
import json
import os
from pathlib import Path

import numpy as np
from PIL import Image


ORDER = [
    ("cape-back", "CapeBack"), ("hair-back", "HairBack"),
    ("leg-right", "LegR"), ("leg-left", "LegL"),
    ("upper-arm-right", "UpperArmR"), ("upper-arm-left", "UpperArmL"),
    ("torso", "Torso"), ("forearm-hand-right", "ForearmHandR"),
    ("forearm-hand-left", "ForearmHandL"), ("ear-right", "EarR"),
    ("ear-left", "EarL"), ("face-skin", "FaceSkin"),
    ("eye-white-right", "EyeWhiteR"), ("eye-white-left", "EyeWhiteL"),
    ("iris-right", "IrisR"), ("iris-left", "IrisL"),
    ("eye-line-lower-right", "EyeLineLowerR"), ("eye-line-lower-left", "EyeLineLowerL"),
    ("eye-lash-upper-right", "EyeLashUpperR"), ("eye-lash-upper-left", "EyeLashUpperL"),
    ("brow-right", "BrowR"), ("brow-left", "BrowL"),
    ("mouth-inner", "MouthInner"), ("lip-lower", "LipLower"), ("lip-upper", "LipUpper"),
    ("hair-side-right", "HairSideR"), ("hair-side-left", "HairSideL"),
    ("hair-bangs", "HairBangs"), ("hood-shell", "HoodShell"),
]
ORIGINS = {"FaceSkin": [30, -30], "EyeWhiteL": [25, -40], "EyeWhiteR": [26, -27]}
NOTES = {
    "UpperArmL": "待修：当前素材位于画面右侧且尺寸偏大。须确认角色左右命名、肩部和肘部比例后再注册。",
    "ForearmHandL": "待修：源图存在残余半透明云，需 imagegen 修复，不能以预览隐藏代替素材修复。",
    "Torso": "待修：当前躯干略长。需在 Cubism 缩放并重新检查颈部、腰部和肩部衔接。",
}
CANDIDATES = {
    "upper-arm-left": "upper-arm-left-clean",
    "forearm-hand-left": "forearm-hand-left-clean",
    "hair-bangs": "hair-bangs-clean",
    "torso": "torso-short",
}


def bbox_at(alpha, threshold):
    ys, xs = np.nonzero(alpha >= threshold)
    return None if not len(xs) else [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path, default=Path(__file__).parent.parent / "layers")
    parser.add_argument("--output", type=Path, default=Path(__file__).with_name("alpha-bounds.json"))
    parser.add_argument("--refresh-layout", action="store_true", help="Add newly discovered PNGs while preserving saved registration fields.")
    args = parser.parse_args()
    output = args.output.resolve()
    directory = args.directory.resolve(strict=True)
    layers = []
    before_hashes = {}
    paths = sorted(directory.glob("*.png"))
    reusable_cape = Path(__file__).parent.parent.parent / "layers" / "cape-back-v1.png"
    if reusable_cape.exists():
        paths.append(reusable_cape.resolve())
    for path in paths:
        payload = path.read_bytes()
        before_hashes[path] = hashlib.sha256(payload).hexdigest()
        with Image.open(path) as image:
            if image.format != "PNG" or image.mode != "RGBA":
                raise ValueError(f"Expected an RGBA PNG: {path}")
            alpha = np.asarray(image.getchannel("A"))
            layers.append({
                "file": path.name,
                "source": Path(os.path.relpath(path, output.parent)).as_posix(),
                "size": list(image.size),
                "bytes": len(payload),
                "sha256": before_hashes[path],
                "alpha_bbox_1": bbox_at(alpha, 1),
                "alpha_bbox_16": bbox_at(alpha, 16),
                "alpha_bbox_128": bbox_at(alpha, 128),
                "pixels_alpha_1_to_15": int(np.count_nonzero((alpha > 0) & (alpha < 16))),
                "pixels_alpha_16_plus": int(np.count_nonzero(alpha >= 16)),
            })
    for path, before in before_hashes.items():
        if hashlib.sha256(path.read_bytes()).hexdigest() != before:
            raise ValueError(f"Source PNG changed during inspection: {path}")
    report = {
        "scope": "Read-only source PNG dimensions, alpha bounds, and source hashes. No model or rig validation.",
        "pixel_policy": "No PNG writes, raster edits, compositing, cropping, scaling, or repainting.",
        "threshold_policy": "Bounding boxes use alpha >= threshold, with exclusive right/bottom edges.",
        "source_pngs_unchanged": True,
        "layer_count": len(layers),
        "layers": layers,
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if args.refresh_layout:
        path = output.with_name("draft-layout.json")
        document = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {
            "version": 2,
            "canvas_size": [1143, 1376],
            "reference_source": "../../concept-v2.png",
            "registration_status": "draft-needs-Cubism-adjustment-and-validation",
            "model_transform_policy": "Preview only. Apply scale/mirror in Cubism. PSD packing uses origins only and preserves raster pixels.",
            "expected_layer_names": [name for _, name in ORDER],
            "layers_bottom_to_top": [],
        }
        existing = {entry["name"]: entry for entry in document["layers_bottom_to_top"]}
        by_file = {entry["file"]: entry for entry in layers}
        entries = []
        for stem, name in ORDER:
            preferred = CANDIDATES.get(stem)
            filename = f"{preferred}.png" if preferred and f"{preferred}.png" in by_file else f"{stem}.png"
            if name == "CapeBack" and filename not in by_file and "cape-back-v1.png" in by_file:
                filename = "cape-back-v1.png"
            if filename not in by_file:
                continue
            source = by_file[filename]["source"]
            entry = existing.pop(name, None) or {
                "name": name, "source": source, "visible": name != "MouthInner",
                "origin": ORIGINS.get(name, [0, 0]),
                "model_transform": {"scale": 1, "mirror_x": False},
                "note": NOTES.get(name, "初始原点未经目视确认，需检查对应部件和遮挡关系。"),
            }
            if entry["source"] != source:
                entry["source"] = source
                entry["note"] = "已选择修正候选，仍需目视确认位置与部件衔接。"
                if name == "Torso":
                    entry["origin"] = [30, -60]
            if name == "CapeBack":
                entry["note"] = "复用 v1 原始披风 PNG，未修改字节。"
            entries.append(entry)
        entries.extend(existing.values())
        document["layers_bottom_to_top"] = entries
        path.write_text(json.dumps(document, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"output": str(output), "source_layers": len(layers), "source_pngs_unchanged": True}))


if __name__ == "__main__":
    main()
