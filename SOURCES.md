# Sources et méthode

## Données intégrées

- **Contours des pays** : [Natural Earth](https://www.naturalearthdata.com/) via le jeu [datasets/geo-countries](https://github.com/datasets/geo-countries). Les données géographiques Natural Earth sont dans le domaine public ; les contours suivent leur convention de frontières de facto.
- **Frontières des fuseaux horaires** : [Timezone Boundary Builder](https://github.com/evansiroky/timezone-boundary-builder), version 2026f, construit à partir de données [OpenStreetMap](https://www.openstreetmap.org/copyright). La carte découpe chaque contour national par intersection avec ces polygones. Le jeu de données est distribué sous licence [Open Data Commons Open Database License (ODbL 1.0)](https://opendatacommons.org/licenses/odbl/) ; attribution aux contributeurs OpenStreetMap.
- **Noms et codes des États** : [mledoze/countries](https://github.com/mledoze/countries), jeu de données sous licence [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Le compteur suit les 193 membres de l’ONU, plus le Saint-Siège et l’État de Palestine.
- **Population 2027** : [World Population Prospects 2024](https://population.un.org/wpp/) de la Division de la population de l’ONU, scénario moyen. Le jeu intégré reprend le miroir [UN WPP sur DataHub](https://datahub.io/commons/un-wpp), mis à jour le 22 décembre 2026. La population indiquée est une projection au 1er juillet 2027, pas une mesure instantanée au Nouvel An.
- **Heures légales** : [IANA Time Zone Database](https://www.iana.org/time-zones), table `zone1970.tab`. Les heures de passage locales au 1er janvier 2027 sont converties en UTC avec les règles de fuseaux disponibles au moment de la génération.
- **Association pays/fuseaux** : les polygones 1970 peuvent regrouper plusieurs zones aux règles identiques. Le générateur consulte `timezone-names-1970.json` et ne conserve, pour chaque code ISO, que les membres présents dans `zone1970.tab` ; les géométries sans couverture exacte restent blanches, sans heure supposée.

## Calculs

- Chaque polygone territorial passe au bleu à l’instant UTC correspondant à son minuit local le 1er janvier 2027.
- Un État est compté dès qu’au moins un de ses territoires suivis a atteint 2027.
- La population inclut aussi les territoires et autres zones pour lesquels des données de l’ONU et un fuseau horaire sont disponibles ; ces territoires ne sont pas ajoutés au compteur des 195 États.
- Les horaires nationaux connus sont conservés pour le calcul même si le contour d’une toute petite zone n’est pas présent dans la carte disponible.
- Pour estimer combien de personnes ont déjà atteint 2027 dans un État ayant plusieurs horaires de passage distincts, sa projection totale de population est répartie à parts égales entre ces horaires. Les populations par fuseau n’étant pas disponibles dans les données intégrées, cette estimation peut différer de la répartition réelle.
- Le pourcentage est calculé sur la population mondiale projetée par l’ONU pour 2027, soit **8 369 094 344 personnes** dans le jeu utilisé.
- La ligne animée se déplace continuellement comme repère de longitude vers l’ouest ; les limites réelles des fuseaux sont irrégulières et ne suivent pas cette ligne.
- Les petits fragments de géométrie non attribués à un fuseau par la source restent blancs et sont signalés comme non renseignés dans le détail de la carte.

## Confidentialité

Le compte à rebours local utilise le fuseau configuré dans le navigateur, uniquement dans l’appareil. Il n’est ni envoyé au site ni mémorisé. L’application n’utilise pas de cookies, d’outil d’analyse ou de publicité. GitHub Pages indique cependant journaliser et conserver l’adresse IP des visiteurs pour la sécurité ; les détails figurent dans la [notice de confidentialité](confidentialite.html) et la [déclaration de GitHub](https://docs.github.com/site-policy/privacy-policies/github-privacy-statement).

## Licences

Le code de l’application est mis à disposition sous [MIT](https://opensource.org/license/mit). Les contours Natural Earth sont dans le domaine public. Les jeux de données de territoires et de fuseaux indiquent leurs licences ci-dessus. Les contenus de population sont attribués à l’ONU, Département des affaires économiques et sociales, Division de la population (2024), *World Population Prospects 2024* ; miroir DataHub sous [CC BY 3.0 IGO](https://creativecommons.org/licenses/by/3.0/igo/).
