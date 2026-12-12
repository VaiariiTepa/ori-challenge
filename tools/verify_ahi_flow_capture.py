"""Validate the Ahi Flow synthetic capture report; never a device/UX certification."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys

PROFILE_NAMES = (
    '390x844-dark', '390x844-light', '320x640-dark', '430x932-dark',
    '844x390-landscape-dark', '1280x800-desktop-dark',
    '195x422-zoom200-dark', '390x844-dark-moana',
    '390x844-dark-ahi', '390x844-light-ahi',
)
LIGHT_PROFILES = {'195x422-zoom200-dark', '390x844-dark-moana'}
MAIN_SHOTS = {
    '02-home': 'home', '03-config-challenge': 'config',
    '04-config-rythme': 'rythme-config', '05-config-fun': 'fun-config',
    '08-countdown': 'countdown', '09-run': 'run', '09b-run-scoring': 'run',
    '10-packs': 'run', '11-result': 'result', '12-stats': 'stats',
    '13-history': 'history', '14-history-detail': 'history-detail',
    '15-settings': 'settings', '17-launch-sheet': 'config',
}
CAL_SHOTS = {'07-camera-intro': 'calibration', '06-calibration': 'calibration'}
ONB_SHOTS = {f'16-onboarding-{i}': 'splash' for i in (1, 2, 3)}
DIALOGS = {
    '07-camera-intro': 'camera-intro', '10-packs': 'pack-sheet',
    '17-launch-sheet': 'launch-sheet',
    **{name: 'onboarding-overlay' for name in ONB_SHOTS},
}


def selected_profiles(raw=''):
    if not raw:
        return PROFILE_NAMES
    names = tuple(part.strip() for part in raw.split(','))
    if len(set(names)) != len(names) or any(name not in PROFILE_NAMES for name in names):
        raise ValueError('Unknown, empty or duplicate profile: ' + raw)
    return names


def plan(names):
    expected = {}
    for name in names:
        expected[name] = MAIN_SHOTS
        if name not in LIGHT_PROFILES:
            expected[name + '-calibration'] = CAL_SHOTS
            expected[name + '-onboarding'] = ONB_SHOTS
    return expected


def validate(report, directory, names=PROFILE_NAMES, expected_commit=None, require_clean=False):
    """Return diagnostic strings. Empty means this capture plan only is complete."""
    if not isinstance(report, dict) or report.get('schemaVersion') != 2:
        return ['Missing/unsupported capture schema (regenerate older reports)']
    expected = plan(names)
    errors = []
    sha = report.get('sha')
    if not isinstance(sha, str) or not re.fullmatch(r'[0-9a-f]{40}', sha):
        errors.append('Missing/invalid Git SHA')
    if expected_commit is not None and sha != expected_commit:
        errors.append('Git SHA differs from requested candidate')
    if not isinstance(report.get('dirty'), bool) or (require_clean and report.get('dirty')):
        errors.append('Missing working-tree state or candidate is dirty')
    if report.get('requestedProfiles') != list(names):
        errors.append('Requested profile list differs from verification plan')
    if report.get('patchErrors') != []:
        errors.append('Synthetic source injection failed or was not reported')
    entries = report.get('profiles')
    if not isinstance(entries, list):
        return errors + ['Missing profiles array']
    seen = set()
    seen_files = set()
    for entry in entries:
        if not isinstance(entry, dict) or not isinstance(entry.get('name'), str):
            errors.append('Malformed profile entry')
            continue
        profile = entry['name']
        if profile not in expected or profile in seen:
            errors.append(f'Unexpected or duplicate profile: {profile}')
            continue
        seen.add(profile)
        if entry.get('errors') != []:
            errors.append(f'{profile}: capture errors: {entry.get("errors")}')
        shots = entry.get('shots')
        if not isinstance(shots, list):
            errors.append(f'{profile}: missing shots array')
            continue
        required = expected[profile]
        done = set()
        base = profile.removesuffix('-calibration').removesuffix('-onboarding')
        for shot in shots:
            if not isinstance(shot, dict) or not isinstance(shot.get('name'), str):
                errors.append(f'{profile}: malformed shot')
                continue
            name = shot['name']
            label = f'{profile}/{name}'
            target = required.get(name)
            if target is None or name in done:
                errors.append(f'{label}: unexpected or duplicate shot')
                continue
            done.add(name)
            if shot.get('ok') is not True:
                errors.append(f'{label}: capture failed')
            metrics = shot.get('metrics')
            if (shot.get('screen') != target or shot.get('screenAfter') != target
                    or not isinstance(metrics, dict) or metrics.get('screen') != 'screen-' + target):
                errors.append(f'{label}: wrong or changing screen')
            dialogs = [DIALOGS[name]] if name in DIALOGS else []
            if shot.get('dialogIds') != dialogs or shot.get('dialogIdsAfter') != dialogs:
                errors.append(f'{label}: wrong or changing dialog')
            if name in ONB_SHOTS and shot.get('onbStep') != name[-1] + '/3':
                errors.append(f'{label}: wrong onboarding step')
            if name == '09b-run-scoring' and shot.get('positiveScore') is not True:
                errors.append(f'{label}: positive score not observed')
            filename = f'{base}-{name}.png'
            if shot.get('file') != filename or filename in seen_files:
                errors.append(f'{label}: unsafe or reused image path')
                continue
            seen_files.add(filename)
            try:
                path = Path(directory) / filename
                if path.is_symlink():
                    raise ValueError('symlink not accepted')
                data = path.read_bytes()
                if len(data) < 33 or data[:8] != b'\x89PNG\r\n\x1a\n' or data[12:16] != b'IHDR':
                    raise ValueError('not a PNG header')
                if hashlib.sha256(data).hexdigest() != shot.get('sha256'):
                    raise ValueError('image digest differs')
            except (OSError, ValueError) as exc:
                errors.append(f'{label}: {exc}')
        errors.extend(f'{profile}: missing {name}' for name in sorted(set(required) - done))
    errors.extend(f'Missing profile: {name}' for name in sorted(set(expected) - seen))
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('report', type=Path)
    parser.add_argument('--profiles', default='', help='Explicit subset; default is all ten profiles')
    parser.add_argument('--expected-commit')
    parser.add_argument('--require-clean', action='store_true')
    args = parser.parse_args()
    try:
        names = selected_profiles(args.profiles)
        report = json.loads(args.report.read_text(encoding='utf-8'))
        errors = validate(report, args.report.parent, names, args.expected_commit, args.require_clean)
    except (OSError, ValueError) as exc:
        errors = [str(exc)]
    for error in errors:
        print('FAIL:', error)
    if errors:
        return 1
    print(f'PASS: {len(names)} selected profile(s), capture integrity and observed state only.')
    print('Not a validation of splash, all modal variants, accessibility, actual dance or user experience.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
