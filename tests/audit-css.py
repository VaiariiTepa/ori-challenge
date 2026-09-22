"""Audit des classes CSS mortes dans styles/*.css — garde-fou de régression.

Usage : python tests/audit-css.py
- « CLASSES CSS JAMAIS UTILISÉES » = candidats à la suppression (attention aux
  constructions dynamiques JS : vérifier avant suppression).
- « CLASSES UTILISÉES MAIS NON DÉFINIES » = classes référencées par le HTML/JS
  sans style associé (styles manquants ou hérités de libs).
- Les noms de @keyframes et les variables CSS (--x) ne sont pas analysés ici.
"""
import re
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

CSS_FILES = sorted(Path('styles').glob('*.css'))
SOURCES = ['index.html', *[str(p) for p in Path('modules').glob('*.js')]]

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

print()
print(f'Définies : {len(defined)} classes · Keyframes : {len(keyframes)} ·'
      f' Mortes : {len(dead)} · Non définies : {len(missing)}')
