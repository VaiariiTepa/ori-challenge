"""Audit des classes CSS mortes dans styles/*.css — garde-fou de régression.

Usage : python tests/audit-css.py
- « CLASSES CSS JAMAIS UTILISÉES » = candidats à la suppression (attention aux
  constructions dynamiques JS : vérifier avant suppression).
- « CLASSES UTILISÉES MAIS NON DÉFINIES » = classes référencées par le HTML/JS
  sans style associé (styles manquants ou hérités de libs).
- « ANIMATIONS SANS @keyframes » = noms référencés par `animation`/
  `animation-name` (CSS) ou `style.animation[Name]` (JS) sans @keyframes.
- Les variables CSS (--x) ne sont pas analysées ici.

Code de sortie (QUA-03) : 1 si des classes utilisées ne sont pas définies ou
si des animations référencent des @keyframes inexistantes ; les classes
mortes restent informatives (exit 0).

Le HTML analysé est la source index.template.html (index.html généré en
repli) : l'audit reflète le gabarit même avant reconstruction.
"""
import re
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

# styles/app.css est le bundle GÉNÉRÉ des feuilles sources : l'exclure évite
# qu'une copie périmée masque une classe ou des @keyframes supprimées.
CSS_FILES = [p for p in sorted(Path('styles').glob('*.css')) if p.name != 'app.css']
HTML_SOURCE = 'index.template.html' if Path('index.template.html').exists() else 'index.html'
SOURCES = [HTML_SOURCE, *[str(p) for p in Path('modules').glob('*.js')]]

# --- Extraction des classes définies dans les CSS ---
defined = {}  # classe -> set(fichiers css)
keyframes = set()
for f in CSS_FILES:
    src = f.read_text(encoding='utf-8')
    # Ignore les url(...) : un chemin fichier (ex. icon.png) ne définit pas de classe
    src = re.sub(r'url\([^)]*\)', '', src)
    for m in re.finditer(r'\.([a-zA-Z_][\w-]*)', src):
        defined.setdefault(m.group(1), set()).add(f.name)
    for m in re.finditer(r'@keyframes\s+([\w-]+)', src):
        keyframes.add(m.group(1))

# --- Corps des sources (HTML + JS) ---
body = '\n'.join(Path(s).read_text(encoding='utf-8') for s in SOURCES)

# Classes dont le suffixe est choisi à l'exécution, par exemple
# "glow-" + packId dans packs.js. Elles sont bien consommées, même si le nom
# complet n'existe jamais littéralement dans les sources analysées.
dynamic_prefixes = set(re.findall(r"([a-zA-Z_][\w-]*-)\s*['\"]?\s*\+", body))

def used_in_sources(cls):
    r"""Mot entier délimité (pas de préfixe/suffixe \w ou -) dans HTML/JS."""
    if re.search(r'(?<![\w-])' + re.escape(cls) + r'(?![\w-])', body):
        return True
    return any(cls.startswith(prefix) for prefix in dynamic_prefixes)

# --- Classes mortes (définies, jamais utilisées hors CSS) ---
print('=== CLASSES CSS JAMAIS UTILISÉES (candidats morts) ===')
dead = []
for cls in sorted(defined):
    if not used_in_sources(cls):
        dead.append(cls)
        print(f'  {cls}  ({", ".join(sorted(defined[cls]))})')
if not dead:
    print('  (aucun)')

# --- Classes utilisées mais non définies (styles manquants ?) ---
print()
print('=== CLASSES UTILISÉES (HTML/JS) MAIS NON DÉFINIES DANS LES CSS ===')
defined_all = set(defined) | keyframes
missing = []
for m in re.finditer(r'(?<![\w-])([a-zA-Z_][\w-]*)(?![\w-])', body):
    pass  # trop bruité sur les mots JS — approche ciblée ci-dessous
for cls in sorted(defined_all):
    pass
# Approche : classes « ressemblant à des classes » dans les chaînes HTML/JS
# (filtre les tokens invalides : templates JS ${...}, chiffres, symboles)
def valid_class(tok):
    # Les concaténations JS comme "glow-" + packId produisent un préfixe,
    # pas une classe complète. Ne pas le signaler comme style manquant.
    return bool(re.fullmatch(r'[a-zA-Z_](?:[\w-]*[a-zA-Z0-9_])?', tok))

html_class_attrs = set()
for m in re.finditer(r'class=["\']([^"\']+)["\']', body):
    for c in m.group(1).split():
        if valid_class(c):
            html_class_attrs.add(c)
js_class_ops = set()
for m in re.finditer(r'(?:className|classList\.(?:add|remove|toggle|contains))\s*[=(]\s*["\']([^"\']+)["\']', body):
    for c in m.group(1).split():
        if valid_class(c):
            js_class_ops.add(c)
for cls in sorted(html_class_attrs | js_class_ops):
    if cls not in defined_all:
        missing.append(cls)
        print(f'  {cls}')
if not missing:
    print('  (aucun)')

# --- Animations référençant des @keyframes inexistantes ---
ANIMATION_KEYWORDS = {
    'none', 'initial', 'inherit', 'unset', 'revert', 'revert-layer',
    'infinite', 'normal', 'reverse', 'alternate', 'alternate-reverse',
    'forwards', 'backwards', 'both', 'running', 'paused',
    'linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out', 'step-start', 'step-end'
}


def animation_names(value):
    """Noms d'animation d'une valeur `animation`/`animation-name`."""
    # Retire les fonctions (var(), cubic-bezier(), steps()…), imbrications comprises.
    prev = None
    while prev != value:
        prev = value
        value = re.sub(r'[\w-]+\([^()]*\)', ' ', value)
    names = []
    for layer in value.split(','):
        for tok in layer.split():
            if re.fullmatch(r'-?[a-zA-Z_][\w-]*', tok) and tok not in ANIMATION_KEYWORDS:
                names.append(tok)
    return names


referenced = {}  # nom -> set(fichiers)
for f in CSS_FILES:
    src = re.sub(r'/\*.*?\*/', '', f.read_text(encoding='utf-8'), flags=re.S)
    for m in re.finditer(r'(?<![\w-])animation(?:-name)?\s*:\s*([^;}]+)', src):
        for name in animation_names(m.group(1)):
            referenced.setdefault(name, set()).add(f.name)
for s in SOURCES[1:]:
    src = Path(s).read_text(encoding='utf-8')
    for m in re.finditer(r'\.animation(?:Name)?\s*=\s*[\'"`]([^\'"`]+)[\'"`]', src):
        for name in animation_names(m.group(1)):
            referenced.setdefault(name, set()).add(Path(s).name)

print()
print('=== ANIMATIONS SANS @keyframes DÉFINIES ===')
missing_kf = sorted(n for n in referenced if n not in keyframes)
for name in missing_kf:
    print(f'  {name}  ({", ".join(sorted(referenced[name]))})')
if not missing_kf:
    print('  (aucune)')

print()
print(f'Définies : {len(defined)} classes · Keyframes : {len(keyframes)} ·'
      f' Mortes : {len(dead)} · Non définies : {len(missing)} ·'
      f' Keyframes manquantes : {len(missing_kf)}')
sys.exit(1 if (missing or missing_kf) else 0)
