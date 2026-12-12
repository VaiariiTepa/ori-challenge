# Validation terrain — Ori-Challenge v0.4.0

État : protocole proposé, **aucun essai physique effectué** par ce document.
Il complète [STATUS.md](STATUS.md) et [TEST-PLAN.md](TEST-PLAN.md).
Les résultats synthétiques précédents ne valent pas validation du fa'arapu réel.

## Objectif et données minimales

Tester le comptage estimé de Challenge (métrique nombre de tours, mesure v2),
pas la qualité artistique. Définir un cycle complet avec un enseignant de 'ori
avant de mesurer. Ne pas mélanger Fun, cadence maximale et nombre de tours.
Collecter uniquement des chiffres et identifiants aléatoires (P01, D01, T01).
Ne pas écrire noms, coordonnées, photos, vidéos, identifiants matériels uniques
ou dates de naissance dans les données du projet. Ne pas publier les replays
sur GitHub. Conserver les données privées localement dans output/ (ignoré par
Git), et vérifier les règles de consentement et de conservation avant collecte.
Préférer des volontaires adultes ; toute participation doit être libre, avec
droit de retrait. Aucun enregistrement vidéo n'est indispensable au protocole.
Si une vidéo de référence est nécessaire, obtenir une autorisation spécifique,
définir sa conservation, la protéger et ne jamais la déposer dans le dépôt.

## Matrice initiale proposée (48 essais)

| Bloc | Répartition minimale |
|---|---|
| Téléphones | 1 iPhone/Safari, 1 Android courant, 1 Android modeste |
| Modèles | lite et full sur chaque téléphone |
| Scénarios | régulier, accélération, décélération, arrêt/reprise, immobilité, perte de sujet |
| Pratiquants | plusieurs adultes, idéalement au moins 4, répartis entre les appareils |
| Conditions | face/dos/oblique, lumière normale/faible/contre-jour, plusieurs distances |

Effectuer les 6 scénarios sur chacun des 6 couples téléphone/modèle (36 essais).
Ajouter 12 essais de reproduction des conditions les plus difficiles, avec au
moins un passage à faible cadence et un passage à cadence élevée par appareil.
Il ne s'agit pas d'un échantillon statistiquement représentatif. Noter les
cellules non testées et les essais invalides, sans les remplacer silencieusement.
Ne pas imposer une cadence dangereuse ou inconfortable aux volontaires.

## Déroulement

1. Consigner le SHA complet de la version, le modèle exact du téléphone, l'OS,
   la version du navigateur, le modèle Lite/Full et l'orientation. Conserver
   ces détails dans un registre local associé aux codes D01, D02, D03, sans
   numéro de série ni identifiant personnel.
2. Recalibrer sur cet appareil, vérifier le cadrage et l'éclairage. Noter la
   distance et la cadence cible dans le registre local.
3. Utiliser Challenge en nombre de tours. Faire des essais de 15, 30 ou 60 s
   selon le scénario, consigner le temps actif et l'achèvement.
4. Un observateur compte les cycles réels sur la même fenêtre temporelle, sans
   lire le résultat de l'application. Si possible deux observateurs indépendants,
   puis résolution de leur désaccord avant comparaison. Ne pas déduire la
   référence du résultat de l'application. Si impossible, marquer invalid.
5. Pour idle, mesurer une fenêtre où la personne reste immobile (0 cycle).
   Pour loss, mesurer uniquement une fenêtre sans sujet ni mouvement réel
   (0 cycle) et relever les incréments du compteur dans cette fenêtre. Ne
   pas renseigner le total de la session entière dans ce scénario. Utiliser
   le diagnostic local ?debug=camera si nécessaire.
6. Les scénarios steady, acceleration, deceleration et restart contiennent
   des cycles réels. Comparer les totaux dans une fenêtre identique. Si
   l'interruption, la calibration ou le chronométrage rend la comparaison
   impossible, renseigner status=invalid et les mesures null. Consigner le
   motif hors du JSON dans un journal local, sans information identifiante.

## Format du fichier local

Créer output/field-trials.json. Exemple **fictif**, à remplacer intégralement :

~~~json
{
  "schemaVersion": 1,
  "commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "trials": [
    {
      "id": "T01",
      "participant": "P01",
      "device": "D01",
      "platform": "ios-safari",
      "model": "lite",
      "scenario": "acceleration",
      "light": "good",
      "view": "front",
      "activeSeconds": 15,
      "expected": 40,
      "measured": 38,
      "status": "complete"
    }
  ]
}
~~~

Les champs sont stricts : platform = ios-safari / android-chrome / other ;
model = lite / full ; scenario = steady / acceleration / deceleration /
restart / idle / loss ; light = good / low / backlit ; view = front / back /
oblique ; status = complete / invalid. Les comptes sont des entiers >= 0.
Les essais invalides conservent leurs métadonnées, mais expected, measured et
activeSeconds sont null. Ne jamais utiliser de vrais noms comme codes.

Lancer :

~~~sh
python tools/field_evaluate.py output/field-trials.json > output/field-report.json
~~~

Le rapport sépare l'erreur absolue pondérée par le nombre de cycles, la moyenne
des erreurs par essai, le pire essai, le biais net, les contrôles à zéro et les
invalides. Les ventilations par appareil, modèle, lumière, angle, scénario et
couple plateforme/modèle/scénario empêchent une moyenne de masquer un groupe
défaillant. Un biais net de zéro n'implique pas une précision parfaite.
La différence de comptage ne permet pas de distinguer les faux positifs des
faux négatifs individuels lorsqu'ils se compensent dans une même séquence.
Pour cette distinction, ajouter ultérieurement une annotation temporelle
indépendante et une règle d'appariement validée. Aucun PASS de production
n'est émis automatiquement.

## Critères proposés à confirmer avant les essais

Le plan historique vise une erreur inférieure à 5 %, seuil 10 %. Pour le
pilote, examiner l'erreur pondérée par groupe, chaque essai au-dessus de 10 %,
les essais invalides et tout incrément pendant idle/loss. Ne pas conclure si
un scénario critique ou une plateforme est absent. Un seul groupe défaillant
doit déclencher une analyse avant diffusion ; ne pas abaisser les seuils pour
faire passer le moteur. Les seuils définitifs et leur justification restent à
valider avec le propriétaire et l'enseignant.

## Parcours terrain complémentaires

Sur chaque appareil et modèle, enregistrer PASS/FAIL/NOT_RUN et la version :

- Permission caméra refusée puis autorisée ; caméra bloquée, verrouillage,
  arrière-plan, reprise après interruption et abandon.
- Replays activés/désactivés, export JSON, import annulé, restauration et purge.
- Première acquisition en ligne, statut prêt, mode avion, rechargement et
  session ; Full non acquis puis acquis ; mise à jour N-1 vers N avec Full.
- Portrait, paysage, zoom de texte, VoiceOver/TalkBack, réduction des animations.
- Trois sessions successives puis 10 minutes de pratique raisonnable : relever
  la fluidité et la fréquence d'analyse, la chaleur perçue et la variation de
  batterie (indications exploratoires, pas un benchmark normalisé).
- Relever les erreurs de console lorsqu'un outil de diagnostic est disponible.

Aucune capture de visage ni vidéo n'est nécessaire pour transmettre un rapport
de bug : privilégier la version, le scénario, le résultat et les mesures
techniques. Les essais physiques et la validation pédagogique restent ouverts.
