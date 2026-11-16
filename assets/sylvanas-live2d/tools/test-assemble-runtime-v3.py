"""Check v3 motion ownership, return poses, and real resource preservation."""

import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
import zipfile


TOOLS = Path(__file__).resolve().parent
ASSETS = TOOLS.parent
SPEC = importlib.util.spec_from_file_location("assemble_runtime_v3", TOOLS / "assemble-runtime-v3.py")
V3 = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(V3)
SAMPLES_SPEC = importlib.util.spec_from_file_location("motion_samples", TOOLS / "test-assemble-runtime.py")
SAMPLES = importlib.util.module_from_spec(SAMPLES_SPEC)
SAMPLES_SPEC.loader.exec_module(SAMPLES)
SOURCE = ASSETS / "output/v2/editor-export/sylvanas-chibi-v2.model3.json"


class MotionPackageChecks(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="wow-wow-companion-live2d-v3-check-")
        self.directory = Path(self.temporary.name).resolve()
        self.assertTrue(self.directory.is_relative_to(Path(tempfile.gettempdir()).resolve()))

    def tearDown(self):
        self.temporary.cleanup()

    def package(self, parameters):
        return V3.assemble(SOURCE, self.directory / "runtime", self.directory / "model.zip",
                           self.directory / "report.json", parameters)

    def test_v2_default_output_still_matches_the_published_zip(self):
        report = V3.BASE.assemble(SOURCE, self.directory / "runtime", self.directory / "model.zip",
                                  self.directory / "report.json", "companion-v2")
        self.assertEqual(Path(report["archive"]["path"]).read_bytes(),
                         (ASSETS / "output/sylvanas-chibi-v2.live2d.zip").read_bytes())

    def test_v3_packages_real_resources_without_claiming_v3_model_binding_acceptance(self):
        report = self.package(sorted(V3.SUPPORTED_PARAMETERS))
        self.assertIn("does not prove MOC", report["bindingVerification"])
        with zipfile.ZipFile(report["archive"]["path"]) as archive:
            self.assertIsNone(archive.testzip())
            for resource in report["preservedSourceResources"]:
                self.assertEqual(archive.read(resource["archivePath"]), Path(resource["path"]).read_bytes())
            settings = json.loads(archive.read(SOURCE.name))
            self.assertEqual(set(settings["FileReferences"]["Motions"]), {"Idle", "Yawn", "Greeting"})
            for generated in report["generatedMotions"]:
                motion = json.loads(archive.read(generated["path"]))
                ids = {curve["Id"] for curve in motion["Curves"]}
                self.assertEqual(ids, V3.MOTION_PARAMETERS)
                self.assertFalse(ids & V3.REALTIME_PARAMETERS)
                self.assertFalse(ids & V3.PHYSICS_PARAMETERS)

    def test_only_declared_bound_parameters_receive_motion_curves(self):
        whitelist = ["ParamAngleX", "ParamMouthOpenY", "ParamEyeBallX", "ParamHairFront", "ParamCapeBack"]
        report = self.package(whitelist)
        self.assertEqual(report["realtimeParametersExcludedFromMotions"], ["ParamEyeBallX"])
        self.assertEqual(report["physicsParametersExcludedFromMotions"], ["ParamCapeBack", "ParamHairFront"])
        for motion in report["generatedMotions"]:
            self.assertEqual(set(motion["parameters"]), {"ParamAngleX", "ParamMouthOpenY"})

    def test_single_motion_tails_are_at_rest_before_the_fade_out_window(self):
        definitions = V3.motion_definitions(V3.SUPPORTED_PARAMETERS)
        for group, _, motion in definitions:
            if group == "Idle":
                continue
            rest_start = 4.8 if group == "Yawn" else 3.8
            self.assertLess(rest_start, motion["Meta"]["Duration"] - motion["FadeOutTime"])
            for curve in motion["Curves"]:
                rest_value = 1 if curve["Id"] in ("ParamEyeLOpen", "ParamEyeROpen") else 0
                for time in [rest_start, rest_start + 0.1, motion["Meta"]["Duration"]]:
                    self.assertAlmostEqual(SAMPLES.sample(curve, time), rest_value, places=12)

    def test_idle_stays_small_and_retains_blinks_and_yawn_without_overwriting_gaze(self):
        idle = V3.motion_definitions(V3.SUPPORTED_PARAMETERS)[0][2]
        self.assertEqual(idle["Meta"]["Duration"], 48)
        self.assertTrue(idle["Meta"]["Loop"])
        curves = {curve["Id"]: curve for curve in idle["Curves"]}
        self.assertEqual(SAMPLES.sample(curves["ParamMouthOpenY"], 37), 1)
        self.assertAlmostEqual(SAMPLES.sample(curves["ParamEyeLOpen"], 4.7), 0)
        self.assertAlmostEqual(SAMPLES.sample(curves["ParamMouthOpenY"], 39.8), 0)
        for parameter, curve in curves.items():
            values = [SAMPLES.sample(curve, time / 20) for time in range(961)]
            if parameter.startswith("ParamAngle"):
                self.assertLessEqual(max(abs(value) for value in values), 3 + 1e-12)
            elif parameter.startswith("ParamBodyAngle"):
                self.assertLessEqual(max(abs(value) for value in values), 1.5 + 1e-12)
            rest = 1 if parameter in ("ParamEyeLOpen", "ParamEyeROpen") else 0
            self.assertAlmostEqual(SAMPLES.sample(curve, 0), rest, places=12)
            self.assertAlmostEqual(SAMPLES.sample(curve, 48), rest, places=12)

    def test_invalid_parameter_lists_fail_before_any_output_is_created(self):
        for parameters in [[], ["ParamAngleX", "ParamAngleX"], ["ParamInvented"], ["ParamEyeBallX", "ParamCapeBack"]]:
            with self.subTest(parameters=parameters):
                with self.assertRaises(ValueError):
                    self.package(parameters)
                self.assertFalse((self.directory / "runtime").exists())
                self.assertFalse((self.directory / "model.zip").exists())

    def test_the_shared_packager_rejects_motion_path_escape_and_collisions(self):
        motion = V3.motion_definitions(["ParamAngleX"])[0][2]
        for name in ["../escape.motion3.json", SOURCE.name, "sylvanas-chibi-v2.moc3"]:
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    V3.BASE.assemble(SOURCE, self.directory / "runtime", self.directory / "model.zip",
                                     self.directory / "report.json", "companion-v3", motion_definitions=[("Idle", name, motion)])
                self.assertFalse((self.directory / "runtime").exists())


if __name__ == "__main__":
    unittest.main()
