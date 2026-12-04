"""Runner des scripts Python de tests/ (QUA-08) — découverte automatique.

Usage :
    python tests/run_py.py static        audits statiques (sans navigateur)
    python tests/run_py.py e2e           scripts navigateur (Playwright + Apache)
    python tests/run_py.py all           statiques puis E2E
    options : --bail (arrêt au 1er échec), --list (classement sans exécution),
              --dir <dossier> (défaut : ce dossier)

Découverte : tous les tests/*.py sauf ce runner et les fichiers « _*.py ».
Classement :
  - directive explicite en tête de fichier, éventuellement répétée :
        # ori-test: static
        # ori-test: e2e args=--browser
    (un même script peut tourner dans les deux modes avec des arguments
    différents, ex. audit-a11y.py) ;
  - sinon : E2E si le script mentionne Playwright, statique sinon.
Les scripts sont lancés depuis la racine du projet (parent du dossier).
URL de l'application testée : variable d'environnement ORI_BASE (transmise).
Aucun script dans la catégorie demandée = échec (pas de faux vert).
"""
import os
import re
import subprocess
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

KINDS = ('static', 'e2e')
DIRECTIVE = re.compile(r'^#\s*ori-test:\s*(static|e2e)(?:\s+args=(.*?))?\s*$', re.M)
PLAYWRIGHT = re.compile(r'\bplaywright\b')
SCRIPT_TIMEOUT_S = 15 * 60  # les E2E les plus longs (fuites, perf) restent sous ce délai


def arg_value(flag, default):
    if flag in sys.argv:
        i = sys.argv.index(flag)
        if i + 1 < len(sys.argv):
            return sys.argv[i + 1]
    return default


def discover(directory):
    """[(kind, nom, [args])] pour chaque script, ordre trié."""
    runs = []
    for path in sorted(directory.glob('*.py')):
        if path.name.startswith('_') or path.name == Path(__file__).name:
            continue
        src = path.read_text(encoding='utf-8', errors='replace')
        directives = DIRECTIVE.findall(src)
        if directives:
            for kind, args in directives:
                runs.append((kind, path.name, args.split() if args else []))
        else:
            kind = 'e2e' if PLAYWRIGHT.search(src) else 'static'
            runs.append((kind, path.name, []))
    return runs


def main():
    category = sys.argv[1] if len(sys.argv) > 1 else ''
    if category not in (*KINDS, 'all'):
        print(f'[run_py] catégorie inconnue « {category} » : static | e2e | all')
        return 2
    directory = Path(arg_value('--dir', Path(__file__).resolve().parent)).resolve()
    root = directory.parent
    wanted = KINDS if category == 'all' else (category,)
    runs = [r for kind in wanted for r in discover(directory) if r[0] == kind]
    if not runs:
        print(f'[run_py] aucun script « {category} » dans {directory}')
        return 1

    if '--list' in sys.argv:
        for kind, name, args in runs:
            print(f'{kind:6} {name} {" ".join(args)}'.rstrip())
        return 0

    bail = '--bail' in sys.argv
    env = {**os.environ, 'PYTHONIOENCODING': 'utf-8'}
    ok, failures, skipped = 0, [], []
    print(f'[run_py] {len(runs)} exécution(s) « {category} » depuis {root}')
    for kind, name, args in runs:
        label = f'{name} {" ".join(args)}'.rstrip()
        print(f'\n────── [{kind}] {label} ──────', flush=True)
        try:
            code = subprocess.run([sys.executable, str(directory / name), *args],
                                  cwd=root, env=env, timeout=SCRIPT_TIMEOUT_S).returncode
            why = f'code {code}'
        except subprocess.TimeoutExpired:
            code, why = None, f'délai dépassé ({SCRIPT_TIMEOUT_S} s)'
        if code == 0:
            ok += 1
            continue
        if code == 77:
            skipped.append(label)
            print(f'[run_py] SKIP {label} — validation incomplète', flush=True)
            if bail:
                break
            continue
        failures.append(f'{label} ({why})')
        print(f'[run_py] ✗ {label} — {why}', flush=True)
        if bail:
            break

    print('\n══════════════════════════════════════')
    if failures:
        print(f'[run_py] échecs : {", ".join(failures)}')
    if skipped:
        print(f'[run_py] non validés : {", ".join(skipped)}')
    print(f'RÉSULTAT : {ok} OK, {len(failures)} FAIL, {len(skipped)} SKIP (scripts Python « {category} »)')
    return 1 if failures or skipped else 0


if __name__ == '__main__':
    sys.exit(main())
