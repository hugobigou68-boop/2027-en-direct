# 2027 en direct

Une application web installable qui montre le passage de chaque fuseau horaire en 2027 : carte mondiale, deux décomptes en direct et statistiques de population et d’États.

## Utilisation

L’application est une PWA statique, installable depuis Chrome — elle ne nécessite pas d’extension `.crx`.

- Ouvre l’application depuis une adresse HTTPS.
- Clique sur **Installer** dans l’en-tête, ou sur le menu Chrome `⋮` puis **Installer l’application**.
- Après la première ouverture, la carte, la notice de confidentialité et les données sont mises en cache pour rester consultables hors connexion.

Pour une vérification locale :

```bash
python3 -m http.server 4173
```

Puis ouvre `http://localhost:4173` dans Chrome.

## Ce que montre l’application

- La carte découpe les pays en territoires selon les polygones de fuseaux horaires disponibles. Chaque zone passe au bleu à son minuit local.
- Le trait de progression se déplace de façon continue et reste un repère visuel, pas une frontière juridique.
- Le compte à rebours « chez vous » se base sur le fuseau horaire réglé dans le navigateur ; aucune géolocalisation GPS n’est demandée.
- Un second compte à rebours annonce le prochain passage de fuseau.
- Le compteur d’États couvre 195 entités : les 193 membres de l’ONU et les deux États observateurs.
- Les statistiques utilisent la projection moyenne de l’ONU pour 2027. Pour les États à plusieurs horaires de passage, la population projetée est répartie également entre ces horaires faute de données par fuseau : il s’agit d’une estimation.

La page [Confidentialité](confidentialite.html) décrit les traitements et l’hébergement. Les sources et la méthode sont détaillées dans [SOURCES.md](SOURCES.md).

## Recréer les données de fuseaux de la carte

Les polygones utilisés proviennent de Timezone Boundary Builder. Pour reconstruire le SVG et l’index de territoires :

```bash
python3 -m pip install -r requirements-build.txt
python3 tools/build_timezone_map.py
```

Le script télécharge l’archive des polygones et la table des groupes de zones de la version officielle 2026f dans `data/` (fichiers ignorés par Git). Il limite chaque intersection aux zones IANA correspondant au code ISO du pays, à partir de `zone1970.tab` ; les morceaux sans couverture exacte restent blancs. Seules les ressources générées légères sont publiées.

## Publication

Le site est publié sur GitHub Pages depuis la racine de la branche `main` : <https://hugobigou68-boop.github.io/2027-en-direct/>.

## Fichiers principaux

- `index.html`, `styles.css`, `app.js` : interface et logique de l’application.
- `assets/world.svg` : carte découpée par intersections de fuseaux horaires et de territoires.
- `data/timezone-territories.json` : fuseaux, libellés et heures de passage par territoire.
- `data/countries-2027.json` : États suivis, instants de passage et projections de population.
- `confidentialite.html` : notice de confidentialité.
- `manifest.webmanifest`, `sw.js`, `assets/icon-*` : installation et cache hors connexion.
- `tools/build_timezone_map.py` : génération de la carte fuseau par fuseau.
