# -*- coding: utf-8 -*-
"""Régénère les deux fichiers concaténés de temp/ :

  temp/ORI-CHALLENGE-ALL-FILES.txt  — TOUS les fichiers texte du projet (code +
                                       docs + tests), préfixés de leur chemin.
  temp/ORI-CHALLENGE-DOCS.txt       — les 10 documents .md du projet.

Usage : python temp/regenerate-docs.py
Reproduit exactement le format existant (en-tête, index, blocs ### FICHIER,
fin de ligne CRLF). Exclusions : binaires (*.png, *.wasm MediaPipe, *.task du
modèle, images/audio), temp/* (artefacts).
Fichiers inclus : suivis git + non suivis non-ignorés (git status → les
nouveaux modules/tests/docs non encore commités font partie de l'assemblage).
"""
import datetime
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT_ALL = ROOT / 'temp' / 'ORI-CHALLENGE-ALL-FILES.txt'
OUT_DOCS = ROOT / 'temp' / 'ORI-CHALLENGE-DOCS.txt'
SEP = '#' * 78
BAR = '=' * 78
NOW = datetime.datetime.now().strftime('%Y-%m-%d %H:%M')

# Extensions binaires exclues de l'assemblage (lues en texte, elles produiraient
# des Mo de bruit : WASM MediaPipe ~19 Mo, modèle .task ~6 Mo, images…).
BINARY_EXT = {'.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico',
              '.wasm', '.task', '.woff', '.woff2', '.ttf',
              '.mp3', '.wav', '.ogg', '.mp4', '.webm', '.zip'}


def tracked_text_files():
    """Fichiers texte du projet (suivis git + non suivis non-ignorés),
    ordre git ls-files, hors binaires et temp/."""
    raw = subprocess.check_output(['git', 'ls-files'], cwd=ROOT, text=True)
    # Fichiers nouveaux non encore commités (ex. move-types.js, nouveaux tests) :
    # ils doivent figurer dans l'assemblage — la doc décrit l'état réel, pas git.
    untracked = subprocess.check_output(
        ['git', 'ls-files', '--others', '--exclude-standard'], cwd=ROOT, text=True)
    files = []
    seen = set()
    for line in (raw + untracked).splitlines():
        if line in seen:
            continue
        seen.add(line)
        if line.startswith('temp/') or Path(line).suffix.lower() in BINARY_EXT:
            continue
        files.append(line)
    return files


def read_text(path):
    try:
        return (ROOT / path).read_text(encoding='utf-8', errors='replace').rstrip('\n')
    except OSError:
        return f'[FICHIER MANQUANT : {path}]'


def build(files):
    out = []
    out.append(BAR)
    out.append('ORI-CHALLENGE — ASSEMBLAGE UNIQUE DE TOUS LES FICHIERS (état final)')
    out.append(f'Généré le {NOW}')
    out.append(f'Racine : {ROOT}')
    out.append('Assemblage unique de TOUS les fichiers texte (code + docs + tests), préfixés de')
    out.append('leur chemin relatif. Binaires non embarqués (PNG, WASM MediaPipe, modèle .task, images, audio).')
    out.append(BAR)
    out.append('')
    out.append(f'### INDEX DES FICHIERS ({len(files)})')
    for p in files:
        out.append(f'  {p}')
    out.append('')
    for p in files:
        out.append(SEP)
        out.append(f'### FICHIER : {p}')
        out.append(SEP)
        out.append(read_text(p))
        out.append('')
    return '\n'.join(out)


def build_docs():
    md = [f for f in tracked_text_files()
          if f.endswith('.md') and (f.startswith('docs/') or '/' not in f)]
    out = []
    out.append(BAR)
    out.append('ORI-CHALLENGE — DOCUMENTATION COMPLÈTE DU PROJET')
    out.append(f'Généré le {NOW}')
    out.append(f'Racine : {ROOT}')
    out.append('Documentation : CDC, design system, roadmap, transitions, motion, effets, test plan,')
    out.append('CHANGELOG des corrections, AUDIT-CLOSURE (matrice Exigence→Code→Test→Statut).')
    out.append('')
    out.append('ORDRE DE LECTURE : 1.PLAN-REFONTE.md 2.ROADMAP.md 3.DESIGN-SYSTEM.md')
    out.append('4.AUDIT-CLOSURE.md 5.CHANGELOG-FIXES.md puis TRANSITIONS/MOTION/ANIMATIONS/EFFETS/TEST-PLAN.')
    out.append(BAR)
    out.append('')
    out.append(f'### INDEX DES FICHIERS ({len(md)})')
    for p in md:
        out.append(f'  {p}')
    out.append('')
    for p in md:
        out.append(SEP)
        out.append(f'### FICHIER : {p}')
        out.append(SEP)
        out.append(read_text(p))
        out.append('')
    return '\n'.join(out)


def write_crlf(path, text):
    # newline='\r\n' traduit les \n une seule fois (sinon le mode texte Windows
    # en ajouterait une seconde → double CR).
    path.write_text(text, encoding='utf-8', newline='\r\n')


def main():
    files = tracked_text_files()
    write_crlf(OUT_ALL, build(files))
    write_crlf(OUT_DOCS, build_docs())
    print(f'OK : {OUT_ALL.name} ({len(files)} fichiers) + {OUT_DOCS.name}')
    print(f'ALL-FILES : {OUT_ALL.stat().st_size} octets · DOCS : {OUT_DOCS.stat().st_size} octets')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
