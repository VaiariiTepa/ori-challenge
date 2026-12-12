"""Prepare the Ahi Flow finishing patch; dry-run by default, build on explicit apply."""
import argparse
import difflib
import hashlib
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
BASE = {
    'index.template.html': '0259a4c128294bb04d34c51aaf8c47d77d5640f8',
    'styles/ahi-flow.css': '28b395d229171d44f160c3899c7637b4b9ec20c2',
}
GENERATED = ('index.html', 'styles/app.css', 'sw.js')
MARKER = '/* AHF finishing: D05 / D21 / D22 (first pass) */'
# Original, decorative 24x24 line icons. Accessible names remain on controls.
ICONS = {
    '\U0001f525': '<path d="M12 3c2 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-5 3-7 0 3 1 4 2 4 1-3 2-5 1-8Z"/>',
    '\U0001f4ca': '<path d="M4 20V4m0 16h16M8 16v-5m4 5V7m4 9v-7m4 7V5"/>',
    '\U0001f558': '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
    '\u2728': '<path d="m12 3 2 6 6 3-6 2-2 7-2-7-7-2 7-3 2-6Z"/>',
    '\u2699\ufe0f': '<circle cx="12" cy="12" r="4"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4M5 5l3 3m8 8 3 3m0-14-3 3m-8 8-3 3"/>',
    '\U0001f504': '<path d="M4 9a8 8 0 0 1 14-3l3 3m0-5v5h-5M20 15a8 8 0 0 1-14 3l-3-3m0 5v-5h5"/>',
    '\U0001f3a8': '<path d="M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 1-4 1 1 0 0 1 1-2h3c2 0 3-2 2-4a9 9 0 0 0-9-8Z"/><circle cx="7" cy="11" r=".8"/><circle cx="10" cy="7" r=".8"/><circle cx="15" cy="7" r=".8"/>',
    '\U0001f4f7': '<rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="4"/><path d="m7 6 2-3h6l2 3"/>',
    '\U0001f4be': '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 4v6h8V4M8 20v-6h8v6"/>',
    '\U0001f524': '<path d="M4 7V4h16v3M12 4v16M8 20h8"/>',
    '\U0001f310': '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
    '\u23f8\ufe0f': '<path d="M9 5v14M15 5v14" stroke-width="3"/>',
}


def svg(glyph):
    return ('<svg class="af-icon" viewBox="0 0 24 24" fill="none" '
            'stroke="currentColor" stroke-width="1.8" stroke-linecap="round" '
            'stroke-linejoin="round" aria-hidden="true" focusable="false">'
            + ICONS[glyph] + '</svg>')


def replace_once(text, old, new):
    if text.count(old) != 1:
        raise ValueError('Expected exactly one anchor: ' + old)
    return text.replace(old, new, 1)


def transform_html(text):
    for glyph in ('\U0001f525', '\U0001f4ca', '\U0001f558'):
        old = '<span class="nav-icon" aria-hidden="true">' + glyph + '</span>'
        text = replace_once(text, old, old.replace(glyph, svg(glyph)))
    for glyph in ('\U0001f4f7', '\U0001f4be', '\U0001f524', '\U0001f310'):
        old = '<span class="privacy-icon" aria-hidden="true">' + glyph + '</span>'
        text = replace_once(text, old, old.replace(glyph, svg(glyph)))
    for name, glyph in (
        ("Packs d'effets du Mode Magique", '\u2728'), ('R\u00e9glages', '\u2699\ufe0f'),
        ("Choisir le pack d'effets", '\U0001f3a8'),
    ):
        old = 'aria-label="' + name + '">' + glyph + '</button>'
        text = replace_once(text, old, old.replace(glyph, svg(glyph)))
    old = 'aria-label="Changer de cam\u00e9ra">\U0001f504</button>'
    if text.count(old) != 2:
        raise ValueError('Expected two camera buttons')
    text = text.replace(old, old.replace('\U0001f504', svg('\U0001f504')))
    return text


CSS = '''
/* AHF finishing: D05 / D21 / D22 (first pass) */
.af-icon {
  display: inline-block;
  width: 1.15em;
  height: 1.15em;
  vertical-align: middle;
  flex-shrink: 0;
}
.btn-icon .af-icon { width: 24px; height: 24px; }

/* D21: reserve saturated coral for the primary action. The flat token
   keeps dark ink at 5.33:1, unlike the previous darker gradient endpoint. */
[data-palette="ahi"],
[data-theme="light"][data-palette="ahi"] {
  --primary-grad: var(--primary);
}
[data-palette="ahi"] .home-start {
  background: var(--surface-solid);
  border: 1px solid var(--border);
  color: var(--text);
  box-shadow: none;
  gap: 12px;
}
[data-palette="ahi"] .home-start-title {
  align-self: flex-start;
  background: var(--primary);
  color: var(--primary-ink);
  border-radius: var(--af-radius-pill);
  padding: 10px 16px;
  font-size: clamp(18px, 5vw, 25px);
  position: relative;
  z-index: 1;
}
[data-palette="ahi"] .home-start-note {
  color: var(--text-muted);
  opacity: 1;
  position: relative;
  z-index: 1;
}
.home-start::after {
  content: '';
  width: 112px;
  height: 112px;
  bottom: -44px;
  right: -20px;
  border: 2px solid currentColor;
  border-radius: 50%;
  box-shadow: 0 0 0 12px transparent, 0 0 0 14px currentColor;
  opacity: .10;
  transform: none;
  pointer-events: none;
}
[data-palette="ahi"] .daily-challenge {
  background: var(--surface-solid);
  color: var(--text);
  border-color: var(--border);
  box-shadow: none;
}
[data-palette="ahi"] .daily-challenge::before,
[data-palette="ahi"] .daily-challenge::after { content: none; }
[data-palette="ahi"] .daily-badge:not(.daily-done) {
  background: var(--surface-elevated);
  color: var(--text);
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}
[data-palette="ahi"] .for-you .for-you-icon {
  background: var(--surface-elevated);
  color: var(--text);
}
[data-palette="ahi"] .pill.selected,
[data-palette="ahi"] .speed-pill.is-active,
[data-palette="ahi"] .result-record,
[data-palette="ahi"] .stats-card.highlight .stats-card-label,
[data-palette="ahi"] .stats-card.highlight .stats-card-value,
[data-palette="ahi"] .stats-card.highlight .stats-card-unit {
  color: var(--primary-ink);
}

/* D05: shorter explicit transitions; no decorative perpetual pulsing.
   Keep the existing animation names and run/timer feedback unchanged. */
.screen-enter-forward, .screen-enter-back, .screen-fade {
  animation-duration: var(--af-dur-fast);
  animation-timing-function: var(--af-ease-out);
}
.screen-exit-forward, .screen-exit-back {
  animation-duration: var(--af-dur-press);
  animation-timing-function: var(--af-ease-in-out);
}
.home-start, .daily-challenge, .home-streak-pill {
  transition: transform var(--af-dur-press) var(--af-ease-out);
}
.speed-pill, .cal-check {
  transition: opacity var(--af-dur-press) linear,
    transform var(--af-dur-press) var(--af-ease-out);
}
.history-item.swiping-out {
  transition: transform var(--af-dur-fast) var(--af-ease-out), opacity var(--af-dur-fast) linear;
}
.home-vs-banner, .btn-heroic, .btn-heroic::after { animation: none; }
.btn-heroic, .home-vs-banner { box-shadow: none; }
.btn-heroic::after { content: none; }
@media (prefers-reduced-motion: reduce) {
  .home-start, .daily-challenge, .home-streak-pill, .speed-pill, .cal-check,
  .history-item.swiping-out { transition-duration: 1ms; }
  .screen-enter-forward, .screen-enter-back, .screen-fade,
  .screen-exit-forward, .screen-exit-back { animation-duration: 1ms; }
}
html[data-motion="reduced"] :is(.home-start, .daily-challenge, .home-streak-pill,
  .speed-pill, .cal-check, .history-item.swiping-out) { transition-duration: 1ms; }
html[data-motion="reduced"] :is(.screen-enter-forward, .screen-enter-back,
  .screen-fade, .screen-exit-forward, .screen-exit-back) { animation-duration: 1ms; }
@media (forced-colors: active) {
  [data-palette="ahi"] .home-start-title { border: 2px solid ButtonText; }
  [data-palette="ahi"] .home-start, [data-palette="ahi"] .daily-challenge {
    border: 1px solid ButtonText;
  }
}
'''


def git_blob(data):
    return hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest()


def proposed(root):
    output = {}
    for rel, sha in BASE.items():
        raw = (root / rel).read_bytes().replace(b'\r\n', b'\n')
        if git_blob(raw) != sha:
            raise ValueError('Source changed; review manually, refusing to overwrite: ' + rel)
        text = raw.decode('utf-8')
        output[rel] = transform_html(text) if rel.endswith('.html') else text.rstrip() + '\n' + CSS
    return output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true', help='Requires clean checkout and successful full build')
    args = parser.parse_args()
    try:
        changes = proposed(ROOT)
        if not args.apply:
            for rel, new in changes.items():
                old = (ROOT / rel).read_text(encoding='utf-8')
                sys.stdout.writelines(difflib.unified_diff(old.splitlines(True), new.splitlines(True),
                                                         'a/' + rel, 'b/' + rel))
            return 0
        if subprocess.check_output(['git', 'status', '--porcelain'], cwd=ROOT).strip():
            raise ValueError('Clean checkout required; no changes written')
        npm = 'npm.cmd' if sys.platform == 'win32' else 'npm'
        subprocess.run([npm, 'run', 'build:check'], cwd=ROOT, check=True)
        backups = {rel: (ROOT / rel).read_bytes() for rel in (*BASE, *GENERATED)}
        try:
            for rel, text in changes.items():
                (ROOT / rel).write_bytes(text.encode('utf-8'))
            subprocess.run([npm, 'run', 'build'], cwd=ROOT, check=True)
            subprocess.run([npm, 'run', 'build:check'], cwd=ROOT, check=True)
        except BaseException:
            for rel, data in backups.items():
                (ROOT / rel).write_bytes(data)
            raise
        print('Applied and rebuilt. Review diff and run browser/accessibility tests before commit.')
        return 0
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        print('NOT APPLIED:', exc, file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
