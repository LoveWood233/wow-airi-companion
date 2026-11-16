"""Place unmodified RGBA PNGs into a PSD with an explicit canvas and layer origins.

The version 2 manifest contains canvas_size: [width, height] and
layers_bottom_to_top: [{name, source, visible, origin: [left, top]}].
Sources can have different dimensions. Negative origins preserve the full layer
raster outside the document canvas. The report identifies visible clipping.
No image is resized, cropped, painted, composited, or written by this tool.
"""

import argparse
import hashlib
import importlib.metadata
import json
from pathlib import Path
import sys
import tempfile


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def integer_pair(value, name, positive=False):
    if (
        not isinstance(value, list)
        or len(value) != 2
        or any(type(number) is not int for number in value)
        or (positive and any(number <= 0 for number in value))
    ):
        raise ValueError(f"{name} must contain two {'positive ' if positive else ''}integers.")
    return tuple(value)


def load_manifest(path):
    document = json.loads(path.read_text(encoding="utf-8"))
    if document.get("version") != 2:
        raise ValueError("This packer requires manifest version 2.")
    size = integer_pair(document.get("canvas_size"), "canvas_size", positive=True)
    if any(number > 30000 for number in size):
        raise ValueError("PSD canvas dimensions cannot exceed 30000 pixels.")
    entries = document.get("layers_bottom_to_top")
    if not isinstance(entries, list) or not entries:
        raise ValueError("The manifest must contain a non-empty layer list.")
    names = set()
    for entry in entries:
        if not isinstance(entry, dict):
            raise ValueError("Each layer entry must be an object.")
        name = entry.get("name")
        if not isinstance(name, str) or not name or name in names:
            raise ValueError("Every layer needs a unique, non-empty name.")
        if not isinstance(entry.get("source"), str) or not entry["source"]:
            raise ValueError(f"Layer {name!r} needs a source path.")
        if not isinstance(entry.get("visible"), bool):
            raise ValueError(f"Layer {name!r} needs a boolean visibility value.")
        integer_pair(entry.get("origin"), f"Layer {name!r} origin")
        names.add(name)
    return size, entries


def read_sources(entries, manifest_dir, image_api):
    sources = []
    for entry in entries:
        path = (manifest_dir / entry["source"]).resolve(strict=True)
        original_bytes = path.read_bytes()
        with image_api.open(path) as image:
            if image.format != "PNG" or image.mode != "RGBA":
                raise ValueError(f"Source must be an RGBA PNG: {path}")
            image.load()
            sources.append({
                "entry": entry,
                "path": path,
                "image": image.copy(),
                "png_sha256": sha256(original_bytes),
                "rgba_sha256": sha256(image.tobytes()),
                "alpha_bbox": image.getchannel("A").getbbox(),
            })
    return sources


def verify_container(psd_path, sources, expected_size, psd_api):
    document = psd_api.open(psd_path)
    if document.size != expected_size or document.depth != 8 or document.pil_mode != "RGBA":
        raise ValueError("The PSD document does not match the expected RGBA canvas.")
    if len(document) != len(sources):
        raise ValueError("The PSD layer count differs from the manifest.")
    verified = []
    for layer, source in zip(document, sources, strict=True):
        entry = source["entry"]
        origin = tuple(entry["origin"])
        if layer.name != entry["name"] or layer.visible != entry["visible"]:
            raise ValueError(f"Layer name or visibility changed: {entry['name']}")
        if (layer.left, layer.top) != origin:
            raise ValueError(f"Layer origin changed: {layer.name}")
        if layer.opacity != 255 or layer.has_mask():
            raise ValueError(f"Unexpected opacity or mask on layer: {layer.name}")
        decoded = layer.topil(apply_icc=False)
        original = source["image"]
        if decoded is None or decoded.mode != "RGBA" or decoded.size != original.size:
            raise ValueError(f"Layer dimensions or mode changed: {layer.name}")
        if decoded.tobytes() != original.tobytes():
            raise ValueError(f"RGBA pixel data changed: {layer.name}")
        if sha256(source["path"].read_bytes()) != source["png_sha256"]:
            raise ValueError(f"Original source file changed: {source['path']}")
        alpha_bbox = source["alpha_bbox"]
        document_bbox = None if alpha_bbox is None else [
            alpha_bbox[0] + origin[0], alpha_bbox[1] + origin[1],
            alpha_bbox[2] + origin[0], alpha_bbox[3] + origin[1],
        ]
        inside_canvas = document_bbox is None or (
            document_bbox[0] >= 0 and document_bbox[1] >= 0
            and document_bbox[2] <= expected_size[0]
            and document_bbox[3] <= expected_size[1]
        )
        verified.append({
            "name": layer.name,
            "source": entry["source"],
            "size": list(original.size),
            "origin": list(origin),
            "visible": layer.visible,
            "opacity": layer.opacity,
            "source_alpha_bbox": alpha_bbox,
            "document_alpha_bbox": document_bbox,
            "nontransparent_pixels_inside_canvas": inside_canvas,
            "png_sha256": source["png_sha256"],
            "source_rgba_sha256": source["rgba_sha256"],
            "psd_layer_rgba_sha256": sha256(decoded.tobytes()),
            "rgba_roundtrip_identical": True,
        })
    return verified


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--report", type=Path)
    parser.add_argument("--dependency-dir", type=Path, help="Optional isolated Python package directory.")
    parser.add_argument("--force", action="store_true", help="Replace only the explicitly selected output/report files.")
    args = parser.parse_args()

    if args.dependency_dir:
        sys.path.insert(0, str(args.dependency_dir.resolve(strict=True)))
    try:
        from PIL import Image
        import psd_tools
        from psd_tools import PSDImage
        from psd_tools.constants import Compression
    except ImportError as error:
        raise RuntimeError("Install tools/requirements-psd.txt in an isolated Python environment.") from error
    if psd_tools.__version__ != "1.17.4":
        raise RuntimeError("Use psd-tools 1.17.4 from tools/requirements-psd.txt.")

    manifest = args.manifest.resolve(strict=True)
    output = args.output.resolve()
    report = (args.report or output.with_suffix(".validation.json")).resolve()
    if output.suffix.lower() != ".psd":
        raise ValueError("The output path must end with .psd.")
    if report == output:
        raise ValueError("The report and PSD paths must differ.")
    size, entries = load_manifest(manifest)
    sources = read_sources(entries, manifest.parent, Image)
    protected = {manifest, *(source["path"] for source in sources)}
    if output in protected or report in protected:
        raise ValueError("Output paths cannot overwrite the manifest or source images.")
    if not args.force and (output.exists() or report.exists()):
        raise FileExistsError("An output already exists. Choose another path or pass --force.")

    document = PSDImage.new("RGBA", size, color=(0, 0, 0, 0), depth=8)
    for source in sources:
        entry = source["entry"]
        left, top = entry["origin"]
        layer = document.create_pixel_layer(
            source["image"], name=entry["name"], top=top, left=left,
            compression=Compression.RLE,
        )
        layer.visible = entry["visible"]
    output.parent.mkdir(parents=True, exist_ok=True)
    report.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="psd-container-v3-", dir=output.parent) as temporary_dir:
        candidate = Path(temporary_dir) / output.name
        document.save(candidate)
        layers = verify_container(candidate, sources, size, PSDImage)
        result = {
            "scope": "PSD container packaging only. No Live2D rig, model, or runtime validation.",
            "container_validation_passed": True,
            "pixel_policy": "Unmodified RGBA bytes and dimensions. Placement only, no resizing, cropping, repainting, or source PNG writes.",
            "manifest_version": 2,
            "canvas_size": list(size),
            "layer_order": "bottom_to_top",
            "layer_count": len(layers),
            "output_file": output.name,
            "output_bytes": candidate.stat().st_size,
            "output_sha256": sha256(candidate.read_bytes()),
            "library_versions": {
                "psd-tools": psd_tools.__version__,
                "Pillow": Image.__version__,
                "numpy": importlib.metadata.version("numpy"),
            },
            "manifest_sha256": sha256(manifest.read_bytes()),
            "layers_with_pixels_outside_canvas": [
                layer["name"] for layer in layers
                if not layer["nontransparent_pixels_inside_canvas"]
            ],
            "layers": layers,
        }
        candidate.replace(output)
        report.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "output": str(output), "report": str(report),
        "layers_verified": len(layers), "all_rgba_bytes_identical": True,
        "layers_with_pixels_outside_canvas": result["layers_with_pixels_outside_canvas"],
    }, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"PSD packaging failed: {error}", file=sys.stderr)
        sys.exit(1)
