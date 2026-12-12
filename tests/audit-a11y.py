"""audit-a11y.py — audit accessibilité automatisé (critère §16.15).

Trois volets :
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
  C. RUNTIME axe-core + lecteur d'écran (proxy) :
     - axe-core v4.10.2 vendored (tests/vendor/axe-core/axe.min.js, sha256
       b511cd9d…) injecté par page.evaluate (CDP — non soumis à la CSP
       script-src 'self') ; règles WCAG A/AA (wcag2a/aa, wcag21a/aa,
       wcag22aa) → zéro violation sur les écrans clés ;
     - arbre d'accessibilité (CDP Accessibility.getFullAXTree) : chaque
       élément interactif visible a un nom accessible non vide — le même
       arbre qu'un lecteur d'écran consomme (proxy headless du device).

Limite assumée (documentée dans AUDIT-CLOSURE) : lecteurs d'écran réels
(NVDA/VoiceOver/TalkBack) et zoom natif tactile restent à valider sur device ;
ce script couvre la partie automatisable de la méthode WCAG (axe = règles
WCAG exécutables, AX tree = exposition au lecteur d'écran).

Usage : python tests/audit-a11y.py          (statique seul)
        python tests/audit-a11y.py --browser (statique + runtime)
"""
# Classement pour tests/run_py.py : volet statique en CI, volet navigateur en E2E.
# ori-test: static
# ori-test: e2e args=--browser
import os
import re
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

# Feuilles SOURCES uniquement : styles/app.css est le bundle généré (une copie
# périmée fausserait les tokens lus). Gabarit HTML source (index.html généré
# en repli) : l'audit reflète les sources même avant reconstruction.
CSS_FILES = [p for p in sorted(Path('styles').glob('*.css')) if p.name != 'app.css']
DESIGN_SYSTEM = Path('styles/design-system.css').read_text(encoding='utf-8')
HTML_SOURCE = 'index.template.html' if Path('index.template.html').exists() else 'index.html'
HTML = Path(HTML_SOURCE).read_text(encoding='utf-8')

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
icon_buttons = re.findall(r'<button\b([^>]*)>(.*?)</button>', HTML, re.S)
missing_aria = []
for attrs, inner in icon_buttons:
    # Le texte visible ignore les balises (icônes SVG du sprite, spans).
    text = re.sub(r'<[^>]+>', '', inner)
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
# Tokens de référence lus dans design-system.css (source de vérité des thèmes).
root_block = re.search(r':root\s*\{([^}]*)\}', DESIGN_SYSTEM).group(1)
light_block = re.search(r'\[data-theme="light"\]\s*\{([^}]*)\}', DESIGN_SYSTEM).group(1)
dark = tokens_of(root_block)
light = tokens_of(light_block)
# UI-04 : fonds réels des thèmes (plus de #0A0A0A / #FAFAFA codés en dur).
BG_DARK = dark.get('--bg')
BG_LIGHT = light.get('--bg')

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

# --- A5b (2026-08-16) : contrastes PAR PALETTE (hibiscus défaut dans :root,
#     moana/afi/fetia dans [data-palette=…], variantes claires dans
#     [data-theme=light][data-palette=…]). Vérifié pour chaque palette :
#     - texte blanc (boutons) sur --primary (les dégradés CTA partent de
#       --primary vers une borne plus sombre : si le clair passe, tout passe) ;
#     - --accent-text sur le fond sombre de la palette (son --bg, sinon le
#       --bg de :root) ;
#     - --accent-text clair sur le fond clair de la palette (son --bg clair,
#       sinon le --bg de [data-theme="light"]) ;
#     - --carve-text sur la borne SOMBRE de --carve-grad (worst case).
palette_fail = []
for pal in ['moana', 'afi', 'fetia', 'ahi']:
    m = re.search(r'\[data-palette="' + pal + r'"\]\s*\{([^}]*)\}', all_css)
    if not m:
        palette_fail.append(f'{pal}: bloc [data-palette] introuvable')
        continue
    toks = tokens_of(m.group(1))
    m_light = re.search(
        r'\[data-theme="light"\]\[data-palette="' + pal + r'"\]\s*\{([^}]*)\}', all_css)
    toks_light = tokens_of(m_light.group(1)) if m_light else {}

    def carve_dark_stop(block):
        g = re.search(r'--carve-grad:\s*linear-gradient\(180deg,\s*(#[0-9a-fA-F]{6})[^#]*(#[0-9a-fA-F]{6})', block)
        return g.group(2) if g else None

    bg_dark = toks.get('--bg', BG_DARK)
    bg_light = toks_light.get('--bg', BG_LIGHT)
    # Encre réelle du bouton : --primary-ink si la palette la définit
    # (Ahi Flow : texte sombre sur corail), sinon blanc historique.
    ink = toks.get('--primary-ink', 'FFFFFF')
    checks = [
        (ink, toks.get('--primary'), f'{pal}: {ink}/--primary'),
        (toks.get('--accent-text'), bg_dark, f'{pal}: accent-text/--bg sombre {bg_dark}'),
        (toks_light.get('--accent-text'), bg_light, f'{pal}: accent-text clair/--bg clair {bg_light}'),
        (toks.get('--carve-text'), carve_dark_stop(m.group(1)), f'{pal}: carve-text/carve-sombre'),
    ]
    for fg, bg, label in checks:
        if not fg or not bg:
            palette_fail.append(f'{label}: token manquant')
            continue
        r = contrast(hex_to_rgb(fg), hex_to_rgb(bg))
        if r < 4.5:
            palette_fail.append(f'{label} = {r:.1f}:1')
step('A5b : contrastes ≥ 4.5:1 (AA) pour les 5 palettes (sombre + clair)',
     not palette_fail, '; '.join(palette_fail) if palette_fail else '')

stat_ok = all(ok for _, ok in results)
print(f'Statique : {sum(1 for _, ok in results if ok)}/{len(results)} OK')

# ============================================================
# B. RUNTIME (optionnel --browser)
# ============================================================
if '--browser' not in sys.argv:
    print('\n(ajoutez --browser pour le volet runtime Playwright)')
    sys.exit(0 if stat_ok else 1)

print('\n=== B. Audit runtime (Playwright) ===')
from _browser_support import launch_chromium
from playwright.sync_api import sync_playwright

# URL de l'application testée (QUA-09) : surchargeable via la variable ORI_BASE.
BASE = os.environ.get('ORI_BASE', 'http://localhost/ori-challenge/').rstrip('/') + '/'

SCREENS = [
    ('home', 'home'),
    ('config', 'config'),
    ('fun-config', 'fun-config'),
    ('rythme-config', 'rythme-config'),
    ('settings', 'settings'),
    ('stats', 'stats'),
    ('history', 'history'),
    ('history-detail', 'history-detail'),
]

# Seed d'historique pour rendre history/history-detail scrutables sans session
# réelle (sinon axe ne verrait que l'état vide). Identique à test-history-ux.
SEED_HISTORY = ("localStorage.setItem('faarapu-history', JSON.stringify(["
                "{id:'h1', mode:'challenge', score:12, duration:15000, "
                "date:new Date().toISOString()}]));")

# axe-core vendored (offline, version pinée — sha256 dans vendor/README)
AXE_SRC = Path('tests/vendor/axe-core/axe.min.js').read_text(encoding='utf-8')

# Règles WCAG A/AA exécutables par axe (sans les best-practices).
AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']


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
    browser = launch_chromium(p)
    ctx = browser.new_context(viewport={'width': 390, 'height': 844})
    page = ctx.new_page()
    page.set_default_timeout(5000)
    page.add_init_script("localStorage.setItem('ori-onboarding', 'true');" + SEED_HISTORY)
    errors = []
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(str(e)))

    page.goto(BASE, wait_until='domcontentloaded')
    page.wait_for_timeout(3200)

    def goto_home():
        """Retourne à home si on n'y est pas (back navigateur → home)."""
        for _ in range(3):
            if active_screen(page) == 'home':
                return True
            try:
                page.go_back(wait_until='domcontentloaded')
                page.wait_for_timeout(500)
            except Exception:
                return active_screen(page) == 'home'
        return active_screen(page) == 'home'

    def reach(target):
        """Amène la page sur l'écran cible (retour home puis clic)."""
        goto_home()
        page.wait_for_timeout(500)
        sel = {'config': '.mode-card[data-mode="challenge"]',
               'fun-config': '.mode-card[data-mode="fun"]',
               'rythme-config': '.mode-card[data-mode="rythme"]',
               'settings': '[data-action="settings"]',
               'stats': '[data-action="nav-stats"]',
               'history': '[data-action="nav-history"]',
               'history-detail': '[data-action="nav-history"]'}.get(target)
        if sel:
            click_robust(page, sel)
            page.wait_for_timeout(800)
        # history-detail : navigation history puis clic sur la 1re session.
        if target == 'history-detail':
            page.wait_for_selector('.history-item', timeout=5000)
            page.locator('.history-item').first.click()
            page.wait_for_timeout(800)
        return active_screen(page) == target

    # --- B1 : touch targets ≥ 44px effectifs (élément ∪ pseudo hitbox) ---
    print('  --- B1 : touch targets ≥ 44×44 px (zone effective) ---')
    small = []
    reached = 0
    for screen_id, target in SCREENS:
        if not reach(target):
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
    # L'atteinte des 6 écrans est OBLIGATOIRE : un écran inatteignable doit
    # faire FAIL (faux vert évité — cf. C1/C2 et la revue passe 5).
    step('B1 : tous les éléments interactifs ≥ 44×44 px (zone effective)',
         reached == len(SCREENS) and not small,
         f'{reached}/{len(SCREENS)} écrans mesurés; ' + ('; '.join(small[:6]) if small else ''))

    # --- B2 : zoom 200% — aucun débordement horizontal ---
    print('  --- B2 : zoom 200 % (viewport étroit) sans débordement ---')
    page.set_viewport_size({'width': 195, 'height': 844})  # 390/2 ≈ 200%
    page.wait_for_timeout(600)
    overflow = []
    for screen_id, target in SCREENS:
        reach(target)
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

    # --- C1 : axe-core (WCAG A/AA) sur les écrans clés ---
    # Retour au viewport nominal (B2 avait réduit à 195 px pour le zoom 200 %).
    page.set_viewport_size({'width': 390, 'height': 844})
    # Injection par evaluate (CDP) : non soumise à la CSP script-src 'self'.
    print('  --- C1 : axe-core WCAG A/AA (zéro violation) ---')
    page.evaluate(AXE_SRC)  # injection CDP (non soumise à la CSP)
    axe_ok = True
    axe_reached = 0
    for screen_id, target in SCREENS:
        if not reach(target):
            continue
        axe_reached += 1
        try:
            viol = page.evaluate('''(tags) => {
              return window.axe.run(document, {
                resultTypes: ['violations'],
                runOnly: { type: 'tag', values: tags }
              }).then(r => r.violations.map(v => ({
                id: v.id, impact: v.impact, nodes: v.nodes.length,
                sample: v.nodes.slice(0, 2).map(n => n.target.join(' '))
              })));
            }''', AXE_TAGS)
        except Exception as e:
            viol = [{'id': 'AXE_ERROR', 'impact': 'err', 'nodes': 0,
                     'sample': [str(e)[:80]]}]
        if viol:
            axe_ok = False
            for v in viol:
                print(f'      [{v["impact"]:8}] {v["id"]} x{v["nodes"]} '
                      + '; '.join(v['sample'][:2]))
    step('C1 : axe-core — zéro violation WCAG A/AA',
         axe_ok and axe_reached == len(SCREENS),
         f'{axe_reached}/{len(SCREENS)} écrans scrutés')

    # --- C2 : arbre d'accessibilité (proxy lecteur d'écran) ---
    # CDP Accessibility.getFullAXTree : même arbre qu'un lecteur d'écran.
    print("  --- C2 : noms accessibles (lecteur d'écran, arbre AX réel) ---")
    cdp = ctx.new_cdp_session(page)
    nameless = []
    ax_reached = 0
    for screen_id, target in SCREENS:
        if not reach(target):
            continue
        ax_reached += 1
        tree = cdp.send('Accessibility.getFullAXTree')
        for n in tree.get('nodes', []):
            role = n.get('role', {}).get('value')
            if role not in ('button', 'link', 'switch', 'textbox',
                            'combobox', 'slider', 'menuitem', 'checkbox',
                            'radio', 'tab', 'searchbox'):
                continue
            if n.get('ignored'):
                continue
            name = (n.get('name') or {}).get('value', '')
            if not name.strip():
                nameless.append(f'{screen_id}: {role} sans nom '
                                + f'(id={n.get("backendDOMNodeId")})')
    c2_detail = f'{ax_reached}/{len(SCREENS)} écrans scrutés'
    if nameless:
        c2_detail += '; ' + '; '.join(nameless[:4])
    step('C2 : tout élément interactif a un nom accessible (AX tree)',
         ax_reached == len(SCREENS) and not nameless, c2_detail)

    browser.close()

runtime_ok = all(ok for _, ok in results[-4:])  # B1, B2, C1, C2 (runtime uniquement)
total_ok = stat_ok and runtime_ok and n_err == 0

fails = [name for name, ok in results if not ok]
print()
print(f'RÉSULTAT : {sum(1 for _, ok in results if ok)}/{len(results)} OK'
      + (f' — ÉCHECS : {fails}' if fails else ' — AUCUNE RÉGRESSION A11Y'))
sys.exit(0 if total_ok else 1)
