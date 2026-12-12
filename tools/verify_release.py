"""Verify a prepared Ori-Challenge public package before upload.

Integrity checks are against the supplied manifest, not a signature.
Keep the manifest and commit reference from a trusted preparation step.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys

from package_release import release_paths, source_file

CHECKSUM = re.compile(r"([0-9a-f]{64})  ([^\r\n]+)\Z")


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def verify(directory, expected_commit=None):
    directory = Path(directory)
    if directory.is_symlink() or not directory.is_dir():
        raise ValueError("Expected a real release directory")
    public = directory / "public"
    if public.is_symlink() or not public.is_dir():
        raise ValueError("Missing or linked public directory")
    metadata = json.loads(source_file(directory, "RELEASE.json").read_text(encoding="utf-8"))
    if not isinstance(metadata, dict) or set(metadata) != {"version", "commit", "publicFiles", "webRoot"}:
        raise ValueError("Invalid release metadata fields")
    commit = metadata["commit"]
    if not isinstance(commit, str) or not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise ValueError("Invalid release commit")
    if expected_commit is not None and commit != expected_commit:
        raise ValueError("Release commit does not match the expected commit")
    if (metadata["webRoot"] != "public" or not isinstance(metadata["version"], str)
            or not metadata["version"] or type(metadata["publicFiles"]) is not int):
        raise ValueError("Invalid release metadata")
    expected = set(release_paths(source_file(public, "sw.js").read_text(encoding="utf-8")))
    actual = set()
    # Do not follow symlinks, including directory links, or accept special files.
    for path in public.rglob("*"):
        relative = path.relative_to(public).as_posix()
        if path.is_symlink():
            raise ValueError(f"Linked public entry: {relative}")
        if path.is_dir():
            if not any(p.startswith(relative + "/") for p in expected):
                raise ValueError(f"Unexpected public directory: {relative}")
        elif path.is_file():
            actual.add(relative)
        else:
            raise ValueError(f"Unsupported public entry: {relative}")
    if actual != expected:
        raise ValueError(f"Public file set differs: missing={sorted(expected - actual)}, extra={sorted(actual - expected)}")
    if metadata["publicFiles"] != len(expected):
        raise ValueError("Incorrect public file count")
    checksums = {}
    for line in source_file(directory, "SHA256SUMS").read_text(encoding="utf-8").splitlines():
        match = CHECKSUM.fullmatch(line)
        if not match:
            raise ValueError("Invalid checksum line")
        digest, relative = match.groups()
        if relative not in expected or relative in checksums:
            raise ValueError(f"Unexpected or duplicate checksum entry: {relative}")
        checksums[relative] = digest
    if set(checksums) != expected:
        raise ValueError("Checksum manifest does not cover every public file")
    for relative, digest in checksums.items():
        if sha256(source_file(public, relative)) != digest:
            raise ValueError(f"Checksum mismatch: {relative}")
    for notice in ("THIRD_PARTY.md", "MEDIAPIPE-PROVENANCE.md"):
        if not source_file(directory, notice).stat().st_size:
            raise ValueError(f"Empty provenance document: {notice}")
    return metadata


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--expected-commit")
    args = parser.parse_args()
    try:
        info = verify(args.directory, args.expected_commit)
    except (OSError, ValueError) as error:
        print(f"Release rejected: {error}", file=sys.stderr)
        return 1
    print(f"Integrity OK: {info['publicFiles']} public files, version {info['version']}, commit {info['commit']}")
    print("Not a signature, browser test, license clearance or production approval.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
