"""Evaluate pseudonymous manual count trials; no images or personal data required."""
import argparse
from collections import defaultdict
import json
import math
from pathlib import Path
import re
import sys

SCENARIOS = {"steady", "acceleration", "deceleration", "restart", "idle", "loss"}
PLATFORMS = {"ios-safari", "android-chrome", "other"}
MODELS = {"lite", "full"}
LIGHT = {"good", "low", "backlit"}
VIEW = {"front", "back", "oblique"}
KEYS = {"id", "participant", "device", "platform", "model", "scenario", "light", "view",
        "activeSeconds", "expected", "measured", "status"}


def token(value):
    return isinstance(value, str) and re.fullmatch(r"[A-Za-z0-9_-]{1,40}", value)


def number(value):
    return type(value) is int or (type(value) is float and math.isfinite(value))


def validate(data):
    if not isinstance(data, dict) or set(data) != {"schemaVersion", "commit", "trials"}:
        raise ValueError("Expected schemaVersion, commit and trials only")
    if type(data["schemaVersion"]) is not int or data["schemaVersion"] != 1:
        raise ValueError("Unsupported schemaVersion")
    if not isinstance(data["commit"], str) or not re.fullmatch(r"[0-9a-f]{40}", data["commit"]):
        raise ValueError("Expected the full 40-character Git commit")
    if not isinstance(data["trials"], list) or not data["trials"]:
        raise ValueError("No trials")
    seen = set()
    for i, row in enumerate(data["trials"], 1):
        if not isinstance(row, dict) or set(row) != KEYS:
            raise ValueError(f"Trial {i}: unexpected or missing fields")
        if not all(token(row[k]) for k in ("id", "participant", "device")):
            raise ValueError(f"Trial {i}: use pseudonymous ASCII identifiers")
        if row["id"] in seen:
            raise ValueError(f"Trial {i}: duplicate id")
        seen.add(row["id"])
        for key, values in (("scenario", SCENARIOS), ("platform", PLATFORMS), ("model", MODELS),
                            ("light", LIGHT), ("view", VIEW), ("status", {"complete", "invalid"})):
            if not isinstance(row[key], str) or row[key] not in values:
                raise ValueError(f"Trial {i}: invalid {key}")
        if row["status"] == "invalid":
            if any(row[k] is not None for k in ("activeSeconds", "expected", "measured")):
                raise ValueError(f"Trial {i}: invalid trials require null measurements")
            continue
        if not number(row["activeSeconds"]) or not 0 < row["activeSeconds"] <= 600:
            raise ValueError(f"Trial {i}: invalid activeSeconds")
        if any(type(row[k]) is not int or not 0 <= row[k] <= 10000 for k in ("expected", "measured")):
            raise ValueError(f"Trial {i}: counts must be non-negative integers")
        if (row["scenario"] in {"idle", "loss"}) != (row["expected"] == 0):
            raise ValueError(f"Trial {i}: idle/loss controls require zero expected cycles; active trials require positive counts")
    return data


def summarize(rows):
    valid = [r for r in rows if r["status"] == "complete"]
    active = [r for r in valid if r["expected"] > 0]
    zero = [r for r in valid if r["expected"] == 0]
    errors = [100 * abs(r["measured"] - r["expected"]) / r["expected"] for r in active]
    reference = sum(r["expected"] for r in active)
    return {
        "total": len(rows), "complete": len(valid), "invalid": len(rows) - len(valid),
        "activeTrials": len(active), "referenceCycles": reference,
        "weightedAbsoluteErrorPct": round(100 * sum(abs(r["measured"] - r["expected"]) for r in active) / reference, 4) if reference else None,
        "meanTrialAbsoluteErrorPct": round(sum(errors) / len(errors), 4) if errors else None,
        "worstTrialErrorPct": round(max(errors), 4) if errors else None,
        "trialsAbove10Pct": sum(e > 10 for e in errors),
        "netCountBias": sum(r["measured"] - r["expected"] for r in active),
        "zeroControlTrials": len(zero), "zeroControlUnexpectedCounts": sum(r["measured"] for r in zero),
        "zeroControlsWithUnexpectedCounts": sum(r["measured"] > 0 for r in zero),
    }


def evaluate(data):
    validate(data)
    rows = data["trials"]
    complete = [r for r in rows if r["status"] == "complete"]
    strata = defaultdict(list)
    for row in rows:
        for key in ("platform", "model", "scenario", "light", "view", "device"):
            strata[f"{key}:{row[key]}"].append(row)
        strata[f"platform/model/scenario:{row['platform']}/{row['model']}/{row['scenario']}"].append(row)
    return {"commit": data["commit"], "overall": summarize(rows),
            "coverage": {"participants": len({r["participant"] for r in complete}),
                         "devices": len({r["device"] for r in complete}),
                         "platforms": sorted({r["platform"] for r in complete}),
                         "scenarios": sorted({r["scenario"] for r in complete}),
                         "models": sorted({r["model"] for r in complete})},
            "strata": {key: summarize(group) for key, group in sorted(strata.items())},
            "limitation": "Count differences only: missed and extra cycles may cancel. No release certification."}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    args = parser.parse_args()
    try:
        if args.input.stat().st_size > 5_000_000:
            raise ValueError("Input exceeds 5 MB")
        data = json.loads(args.input.read_text(encoding="utf-8"))
        report = evaluate(data)
    except (OSError, ValueError, TypeError) as error:
        print(f"Invalid dataset: {error}", file=sys.stderr)
        return 1
    print(json.dumps(report, indent=2, allow_nan=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
