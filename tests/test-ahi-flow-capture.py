# ori-test: static
"""Synthetic fixtures for capture integrity; no app or browser was run."""
import copy
import hashlib
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
from verify_ahi_flow_capture import DIALOGS, ONB_SHOTS, plan, selected_profiles, validate

PNG = b'\x89PNG\r\n\x1a\n' + b'\x00\x00\x00\rIHDR' + bytes(17)
SHA = 'a' * 40
NAMES = ('390x844-dark-ahi',)


class CaptureTests(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.report = {'schemaVersion': 2, 'sha': SHA, 'dirty': False,
                       'requestedProfiles': list(NAMES), 'patchErrors': [], 'profiles': []}
        for profile, required in plan(NAMES).items():
            shots = []
            for name, screen in required.items():
                filename = f'{NAMES[0]}-{name}.png'
                (self.root / filename).write_bytes(PNG)
                dialogs = [DIALOGS[name]] if name in DIALOGS else []
                shots.append({'name': name, 'file': filename, 'ok': True,
                              'screen': screen, 'screenAfter': screen,
                              'metrics': {'screen': 'screen-' + screen},
                              'dialogIds': dialogs, 'dialogIdsAfter': dialogs,
                              'onbStep': name[-1] + '/3' if name in ONB_SHOTS else None,
                              'positiveScore': name == '09b-run-scoring',
                              'sha256': hashlib.sha256(PNG).hexdigest()})
            self.report['profiles'].append({'name': profile, 'shots': shots, 'errors': []})

    def verify(self, **kwargs):
        return validate(self.report, self.root, NAMES, **kwargs)

    def shot(self, name):
        return next(s for p in self.report['profiles'] for s in p['shots'] if s['name'] == name)

    def test_complete(self):
        self.assertEqual(self.verify(expected_commit=SHA, require_clean=True), [])

    def test_legacy(self):
        self.report.pop('schemaVersion')
        self.assertTrue(self.verify())

    def test_missing_profile(self):
        self.report['profiles'].pop()
        self.assertTrue(self.verify())

    def test_missing_shot(self):
        self.report['profiles'][0]['shots'].pop()
        self.assertTrue(self.verify())

    def test_click_error(self):
        self.report['profiles'][0]['errors'].append('click failed')
        self.assertTrue(self.verify())

    def test_missing_png(self):
        (self.root / self.shot('02-home')['file']).unlink()
        self.assertTrue(self.verify())

    def test_digest(self):
        (self.root / self.shot('02-home')['file']).write_bytes(PNG + b'x')
        self.assertTrue(self.verify())

    def test_wrong_screen(self):
        self.shot('09-run')['screenAfter'] = 'result'
        self.assertTrue(self.verify())

    def test_wrong_dialog(self):
        self.shot('10-packs')['dialogIdsAfter'] = []
        self.assertTrue(self.verify())

    def test_onboarding(self):
        self.shot('16-onboarding-2')['onbStep'] = '1/3'
        self.assertTrue(self.verify())

    def test_no_positive_score(self):
        self.shot('09b-run-scoring')['positiveScore'] = False
        self.assertTrue(self.verify())

    def test_patch_error(self):
        self.report['patchErrors'] = ['detect not patched']
        self.assertTrue(self.verify())

    def test_wrong_candidate(self):
        self.assertTrue(self.verify(expected_commit='b' * 40))

    def test_dirty(self):
        self.report['dirty'] = True
        self.assertEqual(self.verify(), [])
        self.assertTrue(self.verify(require_clean=True))

    def test_unsafe_path(self):
        self.shot('02-home')['file'] = '../other.png'
        self.assertTrue(self.verify())

    def test_duplicate_shot(self):
        self.report['profiles'][0]['shots'].append(copy.deepcopy(self.shot('02-home')))
        self.assertTrue(self.verify())

    def test_profile_selection(self):
        for value in ('typo', '390x844-dark-ahi,390x844-dark-ahi', ','):
            with self.subTest(value=value), self.assertRaises(ValueError):
                selected_profiles(value)
        self.assertEqual(selected_profiles('390x844-dark-ahi'), NAMES)
        self.assertEqual(len(selected_profiles()), 10)

    def test_subset_not_full(self):
        self.assertTrue(validate(self.report, self.root))


if __name__ == '__main__':
    unittest.main(verbosity=2)
