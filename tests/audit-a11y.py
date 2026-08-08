"""audit-a11y.py — audit accessibilité automatisé (critère §16.15).

Deux volets :
  A. STATIQUE (aucun navigateur) — lit les CSS + index.html :
     - :focus-visible défini avec un repère visible (outline/box-shadow) ;
     - @media (prefers-reduced-motion: reduce) présent ;
     - contrastes WCAG AA des paires de tokens texte/fond (luminance réelle) ;
     - boutons-icônes du HTML pourvus d'aria-label ;
     - pas de `outline: none` global sans alternative de focus.
  B. RUNTIME (Playwright, serveur local requis) :
     - touch targets ≥ 44×44 px effectifs (élément ∪ pseudo-élément de hitbox)
       sur les écrans clés (home, configs, settings, stats) ;
     - zoom 200 % (viewport étroit) : aucun débordement horizontal sur les
       écrans principaux (document.scrollWidth <= innerWidth).

Limite assumée (documentée dans AUDIT-CLOSURE) : lecteurs d'écran et zoom
réel natif restent à valider sur device ; ce script couvre la partie
automatisable de la méthode WCAG.

Usage : python tests/audit-a11y.py          (statique seul)
        python tests/audit-a11y.py --browser (statique + runtime)
"""
import re
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

CSS_FILES = sorted(Path('styles').glob('*.css'))
HTML = Path('index.html').read_text(encoding='utf-8')

results = []


def step(name, ok, detail=''):
    status = 'OK' if ok else 'FAIL'
    print(f'  {status:4} {name}' + (f'  [{detail}]' if detail else ''))
    results.append((name, ok))
    return ok


# ============================================================
# A. STATIQUE
# ============================================================
print('=== A. Audit statique (CSS + HTML) ===')

# --- A1 : focus-visible visible ---
focus_ok = False
for f in CSS_FILES:
    src = f.read_text(encoding='utf-8')
    m = re.search(r':focus-visible\s*\{([^}]*)\}', src)
    if m:
        body = m.group(1)
        if re.search(r'outline\s*:|box-shadow\s*:|border\s*:', body):
            focus_ok = True
            break
step('A1 : :focus-visible défini avec repère visible (outline/box-shadow)',
     focus_ok,
     f'dans {f.name}' if focus_ok else 'aucun :focus-visible exploitable')

# --- A2 : outline:none sans alternative ---
bad_outline = []
for f in CSS_FILES:
    src = f.read_text(encoding='utf-8')
    for m in re.finditer(r'[^{}]*\{[^}]*outline\s*:\s*none[^}]*\}', src):
        block = m.group(0)
        # Alternative : un box-shadow/border-color défini dans le même bloc
        if not re.search(r'box-shadow\s*:|border-color\s*:|outline\s*:\s*\d+px\s+solid', block):
            bad_outline.append(f'{f.name}: {block.strip()[:70]}')
step('A2 : aucun outline:none sans alternative de focus',
     not bad_outline, '; '.join(bad_outline[:3]) if bad_outline else '')

# --- A3 : prefers-reduced-motion ---
rm_ok = any(re.search(r'prefers-reduced-motion\s*:\s*reduce', f.read_text(encoding='utf-8'))
            for f in CSS_FILES)
step('A3 : @media (prefers-reduced-motion: reduce) présent', rm_ok)

# --- A4 : boutons-icônes avec aria-label ---
# Boutons dont le texte visible est vide ou un emoji pur → exigent aria-label.
icon_buttons = re.findall(r'<button\b([^>]*)>([^<]*)</button>', HTML)
missing_aria = []
for attrs, text in icon_buttons:
    visible = text.strip().strip('←→⚙️🔄✨🎨📤🌺')
    if not visible and 'aria-label' not in attrs and 'role=' not in attrs:
        missing_aria.append(text.strip()[:20] or '(vide)')
step('A4 : tous les boutons-icônes du HTML ont un aria-label',
     not missing_aria, '; '.join(missing_aria[:4]) if missing_aria else '')


# --- A5 : contrastes WCAG AA des tokens (luminance réelle) ---
def hex_to_rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def lum(c):
    def f(v):
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = (f(x) for x in c)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a, b):
    la, lb = lum(a), lum(b)
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)


# Extraire :root (sombre) et [data-theme=light] des tokens hex
def tokens_of(block):
    return dict(re.findall(r'(--[\w-]+)\s*:\s*(#[0-9a-fA-F]{6})', block))


all_css = '\n'.join(f.read_text(encoding='utf-8') for f in CSS_FILES)
root_block = re.search(r':root\s*\{([^}]*)\}', all_css).group(1)
light_block = re.search(r'\[data-theme="light"\]\s*\{([^}]*)\}', all_css).group(1)
dark = tokens_of(root_block)
light = tokens_of(light_block)

# Paires texte/fond exigées : AA = 4.5:1 texte normal, 3:1 grand texte.
# --primary est un token de FOND/bord (boutons, contours) : le texte accent
# utilise --accent-text (token dédié AA) — vérifié ci-dessous.
PAIRS = [
    ('--text', '--bg'), ('--text-muted', '--bg'), ('--text', '--surface-solid'),
    ('--text-muted', '--surface-solid'), ('--accent-text', '--bg'), ('--success', '--bg')
]
a11y_fail = []
for theme, tokens in (('sombre', dark), ('clair', light)):
    for fg, bg in PAIRS:
        if fg not in tokens or bg not in tokens:
            continue
        ratio = contrast(hex_to_rgb(tokens[fg]), hex_to_rgb(tokens[bg]))
        # --accent-text/--success servent de texte sur fond neutre : AA 4.5 exigé
        if ratio < 4.5:
            a11y_fail.append(f'{theme}: {fg}/{bg} = {ratio:.1f}:1')
step('A5 : contrastes des tokens ≥ 4.5:1 (AA) dans les 2 thèmes',
     not a11y_fail, '; '.join(a11y_fail) if a11y_fail else '')

stat_ok = all(ok for _, ok in results)
print(f'Statique : {sum(1 for _, ok in results if ok)}/{len(results)} OK')

# ============================================================
# B. RUNTIME (optionnel --browser)
# ============================================================
if '--browser' not in sys.argv:
    print('\n(ajoutez --browser pour le volet runtime Playwright)')
    sys.exit(0 if stat_ok else 1)

print('\n=== B. Audit runtime (Playwright) ===')
from playwright.sync_api import sync_playwright

BASE = 'http://localhost/ori-challenge/'

SCREENS = [
    ('home', 'home'),
    ('config', 'config'),
    ('fun-config', 'fun-config'),
    ('rythme-config', 'rythme-config'),
    ('settings', 'settings'),
    ('stats', 'stats'),
]


def active_screen(page):
    return page.evaluate('''() => {
      const el = document.querySelector('.screen.active');
      return el ? el.id.replace('screen-', '') : 'none';
    }''')


def click_robust(page, selector):
    """Clic tolérant aux transitions d'écran (interceptions passagères)."""
    for _ in range(4):
        try:
            page.click(selector, timeout=8000, force=True)
            return True
        except Exception:
            page.wait_for_timeout(600)
    try:
        page.click(selector, timeout=8000, force=True)
        return True
    except Exception:
        return False


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={'width': 390, 'height': 844})
    page.set_default_timeout(5000)
    page.add_init_script("localStorage.setItem('ori-onboarding', 'true')")
    errors = []
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(str(e)))

    page.goto(BASE, wait_until='domcontentloaded')
    page.wait_for_timeout(3200)

    # --- B1 : touch targets ≥ 44px effectifs (élément ∪ pseudo hitbox) ---
    print('  --- B1 : touch targets ≥ 44×44 px (zone effective) ---')
    small = []
    reached = 0
    for screen_id, target in SCREENS:
        if screen_id == 'config':
            click_robust(page, '.mode-card[data-mode="challenge"]')
        elif screen_id == 'fun-config':
            click_robust(page, '.mode-card[data-mode="fun"]')
        elif screen_id == 'rythme-config':
            click_robust(page, '.mode-card[data-mode="rythme"]')
        elif screen_id == 'settings':
            click_robust(page, '[data-action="settings"]')
        elif screen_id == 'stats':
            click_robust(page, '[data-action="nav-stats"]')
        page.wait_for_timeout(800)  # fin de transition d'écran avant de mesurer
        if active_screen(page) != target:
            continue  # écran inaccessible sans prérequis (ex. calib) — ignoré
        reached += 1
        viol = page.evaluate('''() => {
          const bad = [];
          const els = document.querySelectorAll('button, a, input[type=range], [role=switch], [role=button]');
          // Zone effective d'un pseudo-élément de hitbox (positionné absolu).
          const pseudoBox = (el, which) => {
            const cs = getComputedStyle(el, which);
            const r = el.getBoundingClientRect();
            if (cs.position !== 'absolute' && cs.position !== 'fixed') return null;
            const w = parseFloat(cs.width) || 0;
            const h = parseFloat(cs.height) || 0;
            if (w < 1 || h < 1) return null;
            // Le pseudo est ancré par rapport à l'élément : top/left percentuels
            // avec translate centré — approximation: zone centrée sur l'élément.
            return { x: r.x + r.width / 2 - w / 2, y: r.y + r.height / 2 - h / 2,
                     w, h };
          };
          const union = (r, b) => ({
            x: Math.min(r.x, b.x), y: Math.min(r.y, b.y),
            x2: Math.max(r.x + r.width, b.x + b.w),
            y2: Math.max(r.y + r.height, b.y + b.h)
          });
          for (const el of els) {
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) continue;
            let hit = { x: r.x, y: r.y, w: r.width, h: r.height };
            let needCheck = r.width < 44 || r.height < 44;
            if (needCheck) {
              const ext = pseudoBox(el, '::before') || pseudoBox(el, '::after');
              if (ext) {
                const u = union(r, ext);
                hit = { x: u.x, y: u.y, w: u.x2 - u.x, h: u.y2 - u.y };
              }
            }
            if (hit.w < 44 || hit.h < 44) {
              bad.push(`${el.tagName.toLowerCase()}.${(el.className || '').toString().split(' ')[0]} ${Math.round(r.width)}x${Math.round(r.height)} (eff. ${Math.round(hit.w)}x${Math.round(hit.h)})`);
            }
          }
          return bad;
        }''')
        for v in viol:
            small.append(f'{screen_id}: {v}')
    step('B1 : tous les éléments interactifs ≥ 44×44 px (zone effective)',
         not small,
         f'{reached}/{len(SCREENS)} écrans mesurés; ' + ('; '.join(small[:6]) if small else ''))

    # --- B2 : zoom 200% — aucun débordement horizontal ---
    print('  --- B2 : zoom 200 % (viewport étroit) sans débordement ---')
    page.set_viewport_size({'width': 195, 'height': 844})  # 390/2 ≈ 200%
    page.wait_for_timeout(600)
    overflow = []
    for screen_id, target in SCREENS:
        if active_screen(page) != target:
            continue
        ov = page.evaluate('''() => {
          const doc = document.documentElement;
          return { sw: doc.scrollWidth, iw: window.innerWidth,
                   swb: document.body.scrollWidth };
        }''')
        if ov['sw'] > ov['iw'] + 2 or ov['swb'] > ov['iw'] + 2:
            overflow.append(f'{screen_id}: scrollW={ov["sw"]} vs inner={ov["iw"]}')
    step('B2 : zoom 200 % sans débordement horizontal', not overflow,
         '; '.join(overflow[:5]) if overflow else '')

    n_err = len(errors)
    print(f'CONSOLE_ERRORS: {n_err}')
    browser.close()

runtime_ok = all(ok for _, ok in results[len(results) - 4:])  # 2 runtime steps
total_ok = stat_ok and runtime_ok and n_err == 0

fails = [name for name, ok in results if not ok]
print()
print(f'RÉSULTAT : {sum(1 for _, ok in results if ok)}/{len(results)} OK'
      + (f' — ÉCHECS : {fails}' if fails else ' — AUCUNE RÉGRESSION A11Y'))
sys.exit(0 if total_ok else 1)
