"""Check PSD placement with existing PNGs, without creating or editing images.

Run with --dependency-dir pointing to the isolated requirements-psd.txt packages.
"""

import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


TOOL = Path(__file__).with_name("pack-psd-v3.py")
SOURCE_ROOT = TOOL.parent.parent / "source"
MOUTH = SOURCE_ROOT / "layers" / "mouth-closed-v1.png"
CONCEPT = SOURCE_ROOT / "concept-v1.png"
DEPENDENCY_DIR = None

specification = importlib.util.spec_from_file_location("pack_psd_v3", TOOL)
packer = importlib.util.module_from_spec(specification)
specification.loader.exec_module(packer)


class PsdPlacementTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="psd-placement-tests-")
        self.addCleanup(self.temporary.cleanup)
        self.directory = Path(self.temporary.name)
        self.manifest_path = self.directory / "layers.json"
        self.output_path = self.directory / "layers.psd"
        self.report_path = self.directory / "report.json"
        self.document = {
            "version": 2,
            "canvas_size": [1500, 1800],
            "layers_bottom_to_top": [
                {"name": "Concept", "source": str(CONCEPT), "visible": True, "origin": [100, 120]},
                {"name": "Mouth", "source": str(MOUTH), "visible": False, "origin": [200, 220]},
            ],
        }

    def write_manifest(self):
        self.manifest_path.write_text(json.dumps(self.document), encoding="utf-8")

    def run_packer(self, *extra):
        self.write_manifest()
        command = [
            sys.executable, str(TOOL), "--manifest", str(self.manifest_path),
            "--output", str(self.output_path), "--report", str(self.report_path),
        ]
        if DEPENDENCY_DIR:
            command.extend(["--dependency-dir", str(DEPENDENCY_DIR)])
        return subprocess.run(command + list(extra), capture_output=True, text=True)

    def test_heterogeneous_dimensions_and_positive_origins_roundtrip(self):
        hashes = {path: hashlib.sha256(path.read_bytes()).hexdigest() for path in [CONCEPT, MOUTH]}
        result = self.run_packer()
        self.assertEqual(result.returncode, 0, result.stderr)
        report = json.loads(self.report_path.read_text(encoding="utf-8"))
        self.assertEqual(report["canvas_size"], [1500, 1800])
        self.assertEqual([layer["size"] for layer in report["layers"]], [[1144, 1375], [1143, 1376]])
        self.assertEqual([layer["origin"] for layer in report["layers"]], [[100, 120], [200, 220]])
        self.assertEqual([layer["visible"] for layer in report["layers"]], [True, False])
        self.assertEqual(report["layers_with_pixels_outside_canvas"], [])
        self.assertTrue(all(layer["rgba_roundtrip_identical"] for layer in report["layers"]))
        for path, before in hashes.items():
            self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), before)

    def test_negative_origin_preserves_pixels_and_reports_clipping(self):
        self.document["layers_bottom_to_top"][0]["origin"] = [-500, -500]
        result = self.run_packer()
        self.assertEqual(result.returncode, 0, result.stderr)
        report = json.loads(self.report_path.read_text(encoding="utf-8"))
        self.assertEqual(report["layers"][0]["origin"], [-500, -500])
        self.assertEqual(report["layers"][0]["size"], [1144, 1375])
        self.assertTrue(report["layers"][0]["rgba_roundtrip_identical"])
        self.assertEqual(report["layers_with_pixels_outside_canvas"], ["Concept"])

    def test_invalid_canvas_and_boolean_origin_are_rejected(self):
        for key, value in [("canvas_size", [0, 1800]), ("canvas_size", [30001, 1800])]:
            with self.subTest(value=value):
                self.document[key] = value
                self.write_manifest()
                with self.assertRaises(ValueError):
                    packer.load_manifest(self.manifest_path)
        self.document["canvas_size"] = [1500, 1800]
        self.document["layers_bottom_to_top"][0]["origin"] = [True, 120]
        self.write_manifest()
        with self.assertRaises(ValueError):
            packer.load_manifest(self.manifest_path)

    def test_duplicate_names_and_version_one_are_rejected(self):
        self.document["layers_bottom_to_top"][1]["name"] = "Concept"
        self.write_manifest()
        with self.assertRaises(ValueError):
            packer.load_manifest(self.manifest_path)
        self.document["layers_bottom_to_top"][1]["name"] = "Mouth"
        self.document["version"] = 1
        self.write_manifest()
        with self.assertRaises(ValueError):
            packer.load_manifest(self.manifest_path)

    def test_existing_output_is_not_replaced_without_force(self):
        self.output_path.write_bytes(b"existing output sentinel")
        result = self.run_packer()
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.output_path.read_bytes(), b"existing output sentinel")
        self.assertFalse(self.report_path.exists())

    def test_report_cannot_overwrite_a_source_png(self):
        original = MOUTH.read_bytes()
        self.report_path = MOUTH
        result = self.run_packer("--force")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(MOUTH.read_bytes(), original)
        self.assertFalse(self.output_path.exists())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument("--dependency-dir", type=Path)
    options, unittest_arguments = parser.parse_known_args()
    DEPENDENCY_DIR = options.dependency_dir
    unittest.main(argv=[sys.argv[0], *unittest_arguments])
