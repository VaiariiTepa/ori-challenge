"""Audit des exports morts dans modules/*.js — garde-fou de régression.

Usage : python tests/audit-exports.py  (aucun export mort = propre)
- Les imports CDN/globaux (ex. FilesetResolver, PoseLandmarker) apparaissent
  sous « IMPORTS QUI NE CORRESPONDENT À AUCUN EXPORT » : faux positifs attendus.
"""
import re
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

MODS = sorted(Path('modules').glob('*.js'))

exports = {}   # module -> set(noms exportés)
imports = {}   # module -> set(noms importés)
ns_imports = {}  # module -> set(alias namespace)

for f in MODS:
    src = f.read_text(encoding='utf-8')
    exp = set()
    # export const X / export function X / export class X / export async function X
    for m in re.finditer(r'\bexport\s+(?:async\s+)?(?:const|let|function|class)\s+([A-Za-z_$][\w$]*)', src):
        exp.add(m.group(1))
    # export default X
    for m in re.finditer(r'\bexport\s+default\s+([A-Za-z_$][\w$]*)', src):
        exp.add(m.group(1))
    # export { A, B as C, ... }  -> le nom EXPORTÉ est C
    for m in re.finditer(r'\bexport\s*\{([^}]*)\}', src, re.S):
        for item in m.group(1).split(','):
            item = item.strip()
            if not item:
                continue
            if ' as ' in item:
                exp.add(item.split(' as ')[1].strip())
            else:
                exp.add(item)
    exports[f.name] = exp

    imp = set()
    for m in re.finditer(r'\bimport\s*\{([^}]*)\}\s*from', src, re.S):
        for item in m.group(1).split(','):
            item = item.strip()
            if not item:
                continue
            if ' as ' in item:
                # Pour vérifier l'export source, on compare le nom importé,
                # pas l'alias local (ex. { open as openCamera }).
                imp.add(item.split(' as ')[0].strip())
            else:
                imp.add(item)
    for m in re.finditer(r"\bimport\s+([A-Za-z_$][\w$]*)\s+from", src):
        imp.add(m.group(1))
    for m in re.finditer(r'\bimport\s+\*\s+as\s+([A-Za-z_$][\w$]*)\s+from', src):
        ns_imports[f.name] = ns_imports.get(f.name, set()) | {m.group(1)}
    imports[f.name] = imp

# Tous les noms importés (hors alias namespace)
all_imported = set()
for mod, imp in imports.items():
    all_imported |= imp

# Exports jamais importés nulle part
print('=== EXPORTS JAMAIS IMPORTÉS (morts) ===')
any_dead = False
for mod in MODS:
    dead = sorted(n for n in exports[mod.name] if n not in all_imported)
    if dead:
        any_dead = True
        print(f'{mod.name}: {dead}')
if not any_dead:
    print('(aucun)')

# Vérif bonus : imports qui n'existent dans AUCUN module (import cassé)
# Exonère les imports venant d'une URL externe (CDN) ou de fichiers hors de
# modules/ (vendor/) — ex. modes.js importe { FilesetResolver, PoseLandmarker }
# depuis './vendor/mediapipe/.../vision_bundle.mjs' : ce n'est PAS un import
# cassé, c'est un faux positif à ignorer (le bundle vendor est autonome).
CDN_EXONERATED = {'FilesetResolver', 'PoseLandmarker', 'FilesetResolverCdn'}  # imports externes connus (CDN ou vendor)
print()
print('=== IMPORTS QUI NE CORRESPONDENT À AUCUN EXPORT ===')
all_exports = set()
for mod in MODS:
    all_exports |= exports[mod.name]
for mod in MODS:
    for n in imports[mod.name]:
        if n not in all_exports and n not in CDN_EXONERATED:
            print(f'{mod.name}: {n}')

# Namespace imports (utilisés ?)
print()
print('=== NAMESPACE IMPORTS ===')
for mod, ns in ns_imports.items():
    print(f'{mod.name}: {sorted(ns)}')
