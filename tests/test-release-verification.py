# ori-test: static
"""Local fixture tests for package verification and cross-engine orchestration."""
import hashlib
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'tools'))
from verify_release import verify
from check_browser_compat import matrix, run_matrix

from package_release import REQUIRED, VENDOR_FILES, package

COMMIT = 'a' * 40
VENDOR = 'vendor/mediapipe/1.0.1'
PATHS = sorted(REQUIRED | {f'{VENDOR}/{p}' for p in VENDOR_FILES})


def fixture(root):
    names = PATHS + [f'{VENDOR}/pose_landmarker_full.task', '.htaccess',
                     'THIRD_PARTY.md', 'vendor/README.md']
    for name in names:
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(name, encoding='utf-8')
    (root / 'sw.js').write_text("const SHELL = [\n  './',\n" + "".join(
        f"  './{path}',\n" for path in PATHS) + "];\n", encoding='utf-8')
    (root / 'package.json').write_text('{"version":"0.4.0"}', encoding='utf-8')


class VerificationTests(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        fixture(root)
        self.release, self.count = package(root, 'candidate', COMMIT)
        self.public = self.release / 'public'

    def test_valid_release(self):
        self.assertEqual(verify(self.release, COMMIT)['publicFiles'], self.count)

    def test_changed_file(self):
        (self.public / 'index.html').write_text('changed')
        with self.assertRaisesRegex(ValueError, 'Checksum mismatch'):
            verify(self.release)

    def test_missing_file(self):
        (self.public / 'index.html').unlink()
        with self.assertRaisesRegex(ValueError, 'file set differs'):
            verify(self.release)

    def test_extra_file(self):
        (self.public / '.env').write_text('private fixture')
        with self.assertRaisesRegex(ValueError, 'file set differs'):
            verify(self.release)

    def test_extra_directory(self):
        (self.public / 'docs').mkdir()
        with self.assertRaisesRegex(ValueError, 'Unexpected public directory'):
            verify(self.release)

    def test_duplicate_checksum(self):
        manifest = self.release / 'SHA256SUMS'
        original = manifest.read_text()
        manifest.write_text(original + original.splitlines()[0] + '\n')
        with self.assertRaisesRegex(ValueError, 'duplicate checksum'):
            verify(self.release)

    def test_missing_checksum(self):
        manifest = self.release / 'SHA256SUMS'
        manifest.write_text('\n'.join(manifest.read_text().splitlines()[1:]) + '\n')
        with self.assertRaisesRegex(ValueError, 'does not cover'):
            verify(self.release)

    def test_path_traversal_in_manifest(self):
        manifest = self.release / 'SHA256SUMS'
        with manifest.open('a') as stream:
            stream.write(hashlib.sha256(b'private').hexdigest() + '  ../private\n')
        with self.assertRaisesRegex(ValueError, 'Unexpected or duplicate checksum'):
            verify(self.release)

    def test_wrong_commit(self):
        with self.assertRaisesRegex(ValueError, 'expected commit'):
            verify(self.release, 'b' * 40)

    def test_wrong_count(self):
        meta = self.release / 'RELEASE.json'
        data = json.loads(meta.read_text())
        data['publicFiles'] += 1
        meta.write_text(json.dumps(data))
        with self.assertRaisesRegex(ValueError, 'file count'):
            verify(self.release)

    def test_empty_notice(self):
        (self.release / 'THIRD_PARTY.md').write_text('')
        with self.assertRaisesRegex(ValueError, 'Empty provenance'):
            verify(self.release)

    def test_symlink(self):
        target = self.public / 'index.html'
        content = target.read_bytes()
        other = self.release / 'private.html'
        other.write_bytes(content)
        target.unlink()
        try:
            target.symlink_to(other)
        except OSError:
            # A platform that cannot create links does not prove this case.
            self.skipTest('Symlinks unavailable')
        with self.assertRaisesRegex(ValueError, 'Linked public entry'):
            verify(self.release)


class MatrixTests(unittest.TestCase):
    def test_default_matrix(self):
        self.assertEqual(len(matrix()), 6)
        self.assertEqual(len(set(matrix())), 6)

    def test_selected_matrix_deduplicates(self):
        self.assertEqual(matrix(['webkit', 'webkit'], ['/']), [('webkit', '/')])

    def test_failure_does_not_stop_other_scenarios(self):
        seen = []
        def scenario(engine, prefix):
            seen.append((engine, prefix))
            if engine == 'firefox':
                raise RuntimeError('fixture unavailable')
        plan = matrix(['firefox', 'webkit'], ['/'])
        self.assertEqual(run_matrix(plan, scenario), [('firefox', '/', 'FAIL'), ('webkit', '/', 'PASS')])
        self.assertEqual(seen, plan)


if __name__ == '__main__':
    result = unittest.main(exit=False).result
    raise SystemExit(1 if not result.wasSuccessful() else 77 if result.skipped else 0)
