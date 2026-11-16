"""Assemble declared v3 motion bindings from a real Cubism Editor export."""

import argparse
import importlib.util
import json
from pathlib import Path
import sys
import zipfile


SPEC = importlib.util.spec_from_file_location("assemble_runtime", Path(__file__).with_name("assemble-runtime.py"))
BASE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(BASE)

REALTIME_PARAMETERS = frozenset({"ParamEyeBallX", "ParamEyeBallY"})
PHYSICS_PARAMETERS = frozenset({"ParamHairFront", "ParamHairSide", "ParamHairBack", "ParamCapeBack"})
MOTION_PARAMETERS = frozenset({
    "ParamAngleX", "ParamAngleY", "ParamAngleZ",
    "ParamEyeLOpen", "ParamEyeROpen",
    "ParamBrowLY", "ParamBrowRY", "ParamBrowLAngle", "ParamBrowRAngle",
    "ParamMouthOpenY", "ParamMouthForm",
    "ParamBodyAngleX", "ParamBodyAngleY", "ParamBodyAngleZ", "ParamBreath",
})
SUPPORTED_PARAMETERS = MOTION_PARAMETERS | REALTIME_PARAMETERS | PHYSICS_PARAMETERS
GREETING_DURATION = 4.2
GREETING_REST_START = 3.8


def parameter_whitelist(values):
    """Accept only an explicit, non-empty list of supported parameter IDs."""
    if not isinstance(values, list) or not values or not all(isinstance(value, str) for value in values):
        raise ValueError("Parameters must be a non-empty JSON array of parameter IDs")
    if len(set(values)) != len(values):
        raise ValueError("The parameter whitelist contains duplicates")
    unknown = set(values) - SUPPORTED_PARAMETERS
    if unknown:
        raise ValueError(f"Unsupported parameter IDs: {', '.join(sorted(unknown))}")
    if not set(values) & MOTION_PARAMETERS:
        raise ValueError("The whitelist has no motion-driven parameters")
    return frozenset(values)


def idle_pose_curves():
    return {
        "ParamAngleX": [(0, 0), (8, 1.6), (18, -2.3), (28, 1.3), (35, 0), (37, -1.2), (39.8, 0), (48, 0)],
        "ParamAngleY": [(0, 0), (6, 0.7), (17, -0.8), (27, 0.5), (35, 0), (36.6, 3.0), (38.6, 2.0), (39.8, 0), (48, 0)],
        "ParamAngleZ": [(0, 0), (10, -1.5), (22, 2.0), (33, 0.2), (35, 0), (37.4, -2.4), (39.8, 0), (48, 0)],
        "ParamBodyAngleX": [(0, 0), (10, 0.8), (22, -1.2), (35, 0), (37.5, -0.6), (39.8, 0), (48, 0)],
        "ParamBodyAngleY": [(0, 0), (12, -0.3), (26, 0.4), (35, 0), (37.5, 0.8), (39.8, 0), (48, 0)],
        "ParamBodyAngleZ": [(0, 0), (10, -0.6), (22, 0.8), (35, 0), (37.5, -0.5), (39.8, 0), (48, 0)],
        "ParamBrowLY": [(0, 0), (35, 0), (36.5, 0.22), (38.4, 0.15), (39.8, 0), (48, 0)],
        "ParamBrowRY": [(0, 0), (35, 0), (36.5, 0.22), (38.4, 0.15), (39.8, 0), (48, 0)],
        "ParamBrowLAngle": [(0, 0), (35, 0), (36.5, -0.12), (38.4, -0.08), (39.8, 0), (48, 0)],
        "ParamBrowRAngle": [(0, 0), (35, 0), (36.5, -0.12), (38.4, -0.08), (39.8, 0), (48, 0)],
        "ParamMouthForm": [(0, 0), (35, 0), (36.5, -0.1), (38.4, -0.1), (39.8, 0), (48, 0)],
    }


def yawn_pose_curves():
    peaks = {
        "ParamAngleX": -1.2, "ParamAngleY": 3.0, "ParamAngleZ": -2.4,
        "ParamBodyAngleX": -0.6, "ParamBodyAngleY": 0.8, "ParamBodyAngleZ": -0.5,
        "ParamBrowLY": 0.22, "ParamBrowRY": 0.22,
        "ParamBrowLAngle": -0.12, "ParamBrowRAngle": -0.12, "ParamMouthForm": -0.1,
    }
    return {
        parameter: [(0, 0), (1.6, peak), (3.2, peak), (4.8, 0), (5.2, 0)]
        for parameter, peak in peaks.items()
    }


def greeting_curves():
    poses = {
        "ParamAngleX": [(0, 0), (1.2, 0.8), (2.2, -0.5), (GREETING_REST_START, 0), (GREETING_DURATION, 0)],
        "ParamAngleY": [(0, 0), (0.9, -3.0), (1.8, 1.2), (GREETING_REST_START, 0), (GREETING_DURATION, 0)],
        "ParamAngleZ": [(0, 0), (1.2, -1.8), (2.3, -0.8), (GREETING_REST_START, 0), (GREETING_DURATION, 0)],
        "ParamBodyAngleX": [(0, 0), (1.2, 0.3), (GREETING_REST_START, 0), (GREETING_DURATION, 0)],
        "ParamBodyAngleY": [(0, 0), (1.2, -0.5), (GREETING_REST_START, 0), (GREETING_DURATION, 0)],
        "ParamBodyAngleZ": [(0, 0), (1.2, -0.6), (GREETING_REST_START, 0), (GREETING_DURATION, 0)],
        "ParamBrowLY": [(0, 0), (0.7, 0.12), (2.2, 0.12), (GREETING_REST_START, 0), (GREETING_DURATION, 0)],
        "ParamBrowRY": [(0, 0), (0.7, 0.12), (2.2, 0.12), (GREETING_REST_START, 0), (GREETING_DURATION, 0)],
        "ParamBrowLAngle": [(0, 0), (0.7, -0.05), (2.2, -0.05), (GREETING_REST_START, 0), (GREETING_DURATION, 0)],
        "ParamBrowRAngle": [(0, 0), (0.7, -0.05), (2.2, -0.05), (GREETING_REST_START, 0), (GREETING_DURATION, 0)],
        "ParamMouthOpenY": [(0, 0), (0.7, 0.12), (1.5, 0.2), (2.7, 0), (GREETING_REST_START, 0), (GREETING_DURATION, 0)],
        "ParamMouthForm": [(0, 0), (0.7, 0.3), (2.2, 0.3), (GREETING_REST_START, 0), (GREETING_DURATION, 0)],
        "ParamBreath": [(0, 0), (1.2, 0.7), (GREETING_REST_START, 0), (GREETING_DURATION, 0)],
        "ParamEyeLOpen": [(0, 1), (0.7, 1), (0.775, 0), (0.825, 0), (1.005, 1), (GREETING_REST_START, 1), (GREETING_DURATION, 1)],
        "ParamEyeROpen": [(0, 1), (0.7, 1), (0.775, 0), (0.825, 0), (1.005, 1), (GREETING_REST_START, 1), (GREETING_DURATION, 1)],
    }
    return [BASE.eased_curve(parameter, keys) for parameter, keys in poses.items()]


def motion_definitions(parameters):
    parameters = parameter_whitelist(list(parameters))
    previous = BASE.generated_motions("companion-v2")
    idle = previous[0][2]
    yawn = previous[1][2]
    idle["Curves"].extend(BASE.eased_curve(parameter, keys) for parameter, keys in idle_pose_curves().items())
    yawn["Curves"].extend(BASE.eased_curve(parameter, keys) for parameter, keys in yawn_pose_curves().items())
    definitions = [
        ("Idle", "motions/wow-companion-idle-v3.motion3.json", idle),
        ("Yawn", "motions/wow-companion-yawn-v3.motion3.json", yawn),
        ("Greeting", "motions/wow-companion-greeting-v3.motion3.json", BASE.motion_document(GREETING_DURATION, False, greeting_curves())),
    ]
    return [
        (group, name, BASE.motion_document(document["Meta"]["Duration"], document["Meta"]["Loop"],
                                           [curve for curve in document["Curves"] if curve["Id"] in parameters]))
        for group, name, document in definitions
    ]


def assemble(model_path, output_directory, archive_path, report_path, parameters):
    parameters = parameter_whitelist(parameters)
    report = BASE.assemble(model_path, output_directory, archive_path, report_path, "companion-v3",
                           motion_definitions=motion_definitions(parameters))
    report["parameterWhitelist"] = sorted(parameters)
    report["realtimeParametersExcludedFromMotions"] = sorted(parameters & REALTIME_PARAMETERS)
    report["physicsParametersExcludedFromMotions"] = sorted(parameters & PHYSICS_PARAMETERS)
    report["bindingVerification"] = "Caller-declared whitelist. This package check does not prove MOC parameter bindings or runtime behavior."
    report_path.resolve().write_bytes(BASE.encode_json(report))
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", type=Path, required=True, help="Real Editor-exported .model3.json")
    parser.add_argument("--parameters", type=Path, required=True, help="JSON array of parameter IDs with verified bindings")
    parser.add_argument("--output-dir", type=Path, required=True, help="New directory for runtime resources")
    parser.add_argument("--zip", type=Path, required=True, help="New import ZIP")
    parser.add_argument("--report", type=Path, required=True, help="New package verification report")
    arguments = parser.parse_args()
    try:
        parameters = json.loads(arguments.parameters.read_text(encoding="utf-8-sig"))
        report = assemble(arguments.model, arguments.output_dir, arguments.zip, arguments.report, parameters)
    except (OSError, ValueError, zipfile.BadZipFile) as error:
        print(f"Assembly failed: {error}", file=sys.stderr)
        return 1
    print(json.dumps({"status": "PACKAGED", "modelBindingsVerified": False, "runtimeVerified": False,
                      "archive": report["archive"], "report": str(arguments.report.resolve())}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
