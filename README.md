# 2027 en direct

Une petite application web installable qui montre le passage de la planète en 2027 : carte mondiale, population estimée et nombre d’États déjà passés à la nouvelle année.

## Utilisation

L’application est une PWA statique (Progressive Web App), installable depuis Chrome — elle ne nécessite pas d’extension `.crx`.

- Ouvre l’application depuis une adresse HTTPS.
- Clique sur **Installer** dans l’en-tête, ou sur le menu Chrome `⋮` puis **Installer l’application**.
- Après la première ouverture, la carte et les données sont mises en cache pour rester consultables hors connexion.

Pour une vérification locale :

```bash
python3 -m http.server 4173
```

Puis ouvre `http://localhost:4173` dans Chrome.

## Ce que montre la carte

- Les pays restent blancs jusqu’à ce qu’un de leurs fuseaux horaires ait atteint le 1er janvier 2027 ; ils passent alors en bleu.
- La ligne en pointillés suit une longitude indicative du passage horaire. Elle ne représente pas les frontières légales exactes des fuseaux.
- Le compteur de pays couvre 195 États : les 193 membres de l’ONU et les deux États observateurs.
- Les statistiques de population incluent les territoires pour lesquels des données sont disponibles et utilisent la projection moyenne de l’ONU pour 2027. Pour un pays à plusieurs instants de passage, la population est répartie à parts égales entre ces instants ; c’est une estimation, pas un décompte local exact.

Les sources et la méthode détaillée sont indiquées dans [SOURCES.md](SOURCES.md).

## Publication sur GitHub Pages

Le projet peut être publié comme site statique avec GitHub Pages en servant la racine du dépôt depuis la branche `main`. Aucun serveur applicatif ni clé API n’est nécessaire. La publication publique de ce projet reste à faire après validation de l’aperçu.

## Fichiers

- `index.html`, `styles.css`, `app.js` : interface et logique de l’application.
- `assets/world.svg` : carte vectorielle simplifiée.
- `data/countries-2027.json` : pays suivis, instants de passage et chiffres de population.
- `manifest.webmanifest`, `sw.js`, `assets/icon-*` : installation et cache hors connexion.
- `tools/build_data.py` : génération des ressources depuis les sources publiques.
