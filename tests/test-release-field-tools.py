# ori-test: static
"""Regression tests for the release and field-evaluation tools, using fixtures only."""
import hashlib
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from package_release import REQUIRED, VENDOR_FILES, package, release_paths
from field_evaluate import evaluate

VENDOR = "vendor/mediapipe/1.0.1"
PATHS = sorted(REQUIRED | {f"{VENDOR}/{p}" for p in VENDOR_FILES})
FULL = f"{VENDOR}/pose_landmarker_full.task"


def shell(paths):
    return "const SHELL = [\n  './',\n" + "".join(f"  './{p}',\n" for p in paths) + "];\n"


def fixture(root):
    for name in PATHS + [FULL, ".htaccess", "THIRD_PARTY.md", "vendor/README.md", ".env", "tests/private.json"]:
        file = root / name
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(name, encoding="utf-8")
    (root / "sw.js").write_text(shell(PATHS), encoding="utf-8")
    (root / "package.json").write_text('{"version":"0.4.0"}', encoding="utf-8")


def trial(**changes):
    return {"id": "t01", "participant": "P01", "device": "D01", "platform": "ios-safari",
            "model": "lite", "scenario": "steady", "light": "good", "view": "front",
            "activeSeconds": 15, "expected": 40, "measured": 38, "status": "complete", **changes}


def dataset(*rows):
    return {"schemaVersion": 1, "commit": "a" * 40, "trials": list(rows)}


class ReleaseTests(unittest.TestCase):
    def test_public_only_and_checksums(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            fixture(root)
            destination, count = package(root, "candidate", "a" * 40)
            public = destination / "public"
            self.assertEqual(count, len(PATHS) + 3)
            self.assertEqual(json.loads((destination / "RELEASE.json").read_text())["commit"], "a" * 40)
            self.assertTrue((public / FULL).exists())
            for private in (".env", "tests/private.json", "package.json", "THIRD_PARTY.md", "vendor/README.md"):
                self.assertFalse((public / private).exists())
            for line in (destination / "SHA256SUMS").read_text().splitlines():
                digest, rel = line.split("  ", 1)
                self.assertEqual(hashlib.sha256((public / rel).read_bytes()).hexdigest(), digest)
            with self.assertRaises(FileExistsError):
                package(root, "candidate", "a" * 40)

    def test_bad_shell(self):
        for paths in (PATHS + ["../.env"], PATHS + ["assets/fonts/.env"], PATHS + [PATHS[0]],
                      PATHS + [FULL], PATHS + ["vendor/mediapipe/2.0/vision_bundle.mjs"], PATHS[1:]):
            with self.subTest(paths=paths):
                with self.assertRaises(ValueError):
                    release_paths(shell(paths))
        with self.assertRaises(ValueError):
            release_paths("not a build")

    def test_missing_full_refused(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            fixture(root)
            (root / FULL).unlink()
            with self.assertRaises(ValueError):
                package(root, "candidate", "a" * 40)
            self.assertFalse((root / "output/candidate").exists())

    def test_symlink_refused(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            fixture(root)
            try:
                (root / FULL).unlink()
                (root / FULL).symlink_to(root / ".env")
            except OSError:
                # Windows may disallow symlinks for a non-privileged test user.
                self.skipTest("Symlinks unavailable on this host")
            with self.assertRaises(ValueError):
                package(root, "candidate", "a" * 40)

    def test_bad_name(self):
        with TemporaryDirectory() as directory:
            with self.assertRaises(ValueError):
                package(Path(directory), "../outside", "a" * 40)


class FieldTests(unittest.TestCase):
    def test_cancelling_net_error_not_hidden(self):
        result = evaluate(dataset(trial(), trial(id="t02", measured=42),
                                  trial(id="t03", scenario="idle", expected=0, measured=2),
                                  trial(id="t04", status="invalid", expected=None, measured=None, activeSeconds=None)))
        overall = result["overall"]
        self.assertEqual(overall["weightedAbsoluteErrorPct"], 5)
        self.assertEqual(overall["netCountBias"], 0)
        self.assertEqual(overall["zeroControlUnexpectedCounts"], 2)
        self.assertEqual(overall["invalid"], 1)
        self.assertEqual(result["strata"]["scenario:idle"]["activeTrials"], 0)

    def test_no_active_trials(self):
        result = evaluate(dataset(trial(scenario="loss", expected=0, measured=0)))
        self.assertIsNone(result["overall"]["weightedAbsoluteErrorPct"])
        self.assertEqual(result["overall"]["zeroControlTrials"], 1)

    def test_bad_trials(self):
        for row in (trial(expected=-1), trial(measured=True), trial(activeSeconds=float("nan")),
                    trial(scenario="idle"), trial(expected=0), trial(participant="Full Name"),
                    trial(status="invalid"), trial(platform=[]), trial(extra="private")):
            with self.subTest(row=row):
                with self.assertRaises(ValueError):
                    evaluate(dataset(row))
        with self.assertRaises(ValueError):
            evaluate(dataset(trial(), trial()))
        with self.assertRaises(ValueError):
            evaluate(dataset())


if __name__ == "__main__":
    result = unittest.main(exit=False).result
    raise SystemExit(1 if not result.wasSuccessful() else 77 if result.skipped else 0)
