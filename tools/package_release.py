"""Prepare a public-only Ori-Challenge release from a verified build."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
ALLOWED = re.compile(
    r"(?:index\.html|manifest\.json|favicon\.ico|styles/app\.css|"
    r"modules/[A-Za-z0-9_-]+\.js|assets/fonts/[A-Za-z0-9_-]+\.(?:woff2|css)|"
    r"assets/icons/[A-Za-z0-9_-]+\.png|vendor/mediapipe/[0-9]+(?:\.[0-9]+)+/"
    r"(?:vision_bundle\.mjs|pose_landmarker_(?:lite|full)\.task|"
    r"wasm/vision_wasm_(?:nosimd_)?internal\.(?:js|wasm)))\Z"
)
SHELL = re.compile(r"^const SHELL = \[\n((?:  '\./[^'\n]*',\n)+)\];$", re.M)
ENTRY = re.compile(r"^  '\./([^'\n]*)',$", re.M)
REQUIRED = {"index.html", "manifest.json", "favicon.ico", "styles/app.css",
            "modules/main.js", "modules/pose-worker.js", "assets/fonts/fonts.css",
            "assets/icons/icon-180.png", "assets/icons/icon-192.png",
            "assets/icons/icon-512.png", "assets/icons/icon-512-maskable.png",
            "assets/icons/og-image.png"}
VENDOR_FILES = ("vision_bundle.mjs", "pose_landmarker_lite.task",
                "wasm/vision_wasm_internal.js", "wasm/vision_wasm_internal.wasm",
                "wasm/vision_wasm_nosimd_internal.js", "wasm/vision_wasm_nosimd_internal.wasm")


def release_paths(sw_text):
    """Fail closed if the generated shell changes shape or includes private paths."""
    match = SHELL.search(sw_text)
    if not match:
        raise ValueError("Generated SHELL not found; run and review the build")
    entries = ENTRY.findall(match.group(1))
    if entries.count("") != 1 or len(entries) != len(set(entries)):
        raise ValueError("Invalid or duplicate SHELL entries")
    paths = set(entries) - {""}
    if not all(ALLOWED.fullmatch(path) for path in paths):
        raise ValueError("SHELL contains a path outside the public allowlist")
    if not REQUIRED <= paths:
        raise ValueError("Missing mandatory application assets")
    lite = [p for p in paths if p.endswith("/pose_landmarker_lite.task")]
    if len(lite) != 1:
        raise ValueError("Expected exactly one MediaPipe lite model")
    vendor = lite[0].rsplit("/", 1)[0]
    if not {f"{vendor}/{p}" for p in VENDOR_FILES} <= paths:
        raise ValueError("Incomplete MediaPipe runtime")
    if any(p.startswith("vendor/") and not p.startswith(vendor + "/") for p in paths):
        raise ValueError("Mixed MediaPipe versions")
    full = vendor + "/pose_landmarker_full.task"
    if full in paths:
        raise ValueError("Full model must remain outside initial precache")
    return sorted(paths | {full, "sw.js", ".htaccess"})


def source_file(root, relative):
    path = root
    for part in Path(relative).parts:
        path = path / part
        if path.is_symlink():
            raise ValueError(f"Symlink rejected: {relative}")
    if not path.is_file():
        raise ValueError(f"Missing file: {relative}")
    return path


def package(root, name, commit):
    if not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise ValueError("Expected a full Git commit")
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,79}", name):
        raise ValueError("Invalid release name")
    root = root.resolve()
    paths = release_paths(source_file(root, "sw.js").read_text(encoding="utf-8"))
    sources = [(relative, source_file(root, relative)) for relative in paths]
    credits = [source_file(root, p) for p in ("THIRD_PARTY.md", "vendor/README.md")]
    version = json.loads(source_file(root, "package.json").read_text(encoding="utf-8"))["version"]
    output = root / "output"
    if output.is_symlink():
        raise ValueError("Output directory cannot be a symlink")
    output.mkdir(exist_ok=True)
    destination = output / name
    destination.mkdir()  # Exclusive creation: never overwrite an existing release.
    try:
        public = destination / "public"
        public.mkdir()
        checksums = []
        for relative, source in sources:
            target = public / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
            checksums.append(f"{hashlib.sha256(target.read_bytes()).hexdigest()}  {relative}\n")
        (destination / "SHA256SUMS").write_text("".join(checksums), encoding="utf-8")
        (destination / "RELEASE.json").write_text(json.dumps({
            "version": version, "commit": commit, "publicFiles": len(paths), "webRoot": "public",
        }, indent=2) + "\n", encoding="utf-8")
        shutil.copyfile(credits[0], destination / "THIRD_PARTY.md")
        shutil.copyfile(credits[1], destination / "MEDIAPIPE-PROVENANCE.md")
    except Exception:
        shutil.rmtree(destination)
        raise
    return destination, len(paths)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--name", default="release")
    args = parser.parse_args()
    try:
        status = subprocess.check_output(["git", "status", "--porcelain", "--untracked-files=all"], cwd=ROOT, text=True)
        if status.strip():
            raise ValueError("Commit or remove local changes before packaging a release")
        commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
        subprocess.run(["node", "build.js", "--check"], cwd=ROOT, check=True)
        destination, count = package(ROOT, args.name, commit)
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as error:
        print(f"Release refused: {error}", file=sys.stderr)
        return 1
    print(f"Prepared {count} public files: {destination / 'public'}")
    print("Upload ONLY public/. Keep the checksums and provenance outside the web root.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
