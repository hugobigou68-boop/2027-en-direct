# Sources et méthode

## Données intégrées

- **Contours des pays** : [Natural Earth](https://www.naturalearthdata.com/) via le jeu [datasets/geo-countries](https://github.com/datasets/geo-countries). Les données géographiques Natural Earth sont dans le domaine public ; les contours suivent leur convention de frontières de facto.
- **Noms et codes des États** : [mledoze/countries](https://github.com/mledoze/countries), jeu de données sous licence [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Le compteur suit les 193 membres de l’ONU, plus le Saint-Siège et l’État de Palestine.
- **Population 2027** : [World Population Prospects 2024](https://population.un.org/wpp/) de la Division de la population de l’ONU, scénario moyen. Le jeu intégré reprend le miroir [UN WPP sur DataHub](https://datahub.io/commons/un-wpp), mis à jour le 22 décembre 2026. La population indiquée est une projection au 1er juillet 2027, pas une mesure instantanée au Nouvel An.
- **Heures légales** : [IANA Time Zone Database](https://www.iana.org/time-zones), table `zone1970.tab`. Les changements d’heure et règles connues pour le début de 2027 sont pris en compte pour calculer chaque passage local à minuit.

## Calculs

- Un État est compté dès qu’au moins un de ses horaires locaux de passage au 1er janvier 2027 est atteint.
- La population inclut aussi les territoires et autres zones pour lesquels les données de l’ONU et un fuseau horaire sont disponibles ; ces territoires ne sont pas ajoutés au compteur des 195 États.
- Pour estimer combien de personnes ont déjà atteint 2027 dans un État ayant plusieurs horaires de passage distincts, sa projection totale de population est répartie à parts égales entre ces horaires. Les populations par fuseau n’étant pas disponibles dans les données intégrées, cette estimation peut différer de la répartition réelle.
- Le pourcentage est calculé sur la population mondiale projetée par l’ONU pour 2027, soit **8 369 094 344 personnes** dans le jeu utilisé.
- La ligne animée est un repère de longitude simplifié pour visualiser la progression vers l’ouest ; les frontières réelles des fuseaux horaires sont irrégulières et peuvent ne pas suivre cette ligne.

## Licences

Le code de l’application est mis à disposition sous [MIT](https://opensource.org/license/mit). Les données restent sous les licences indiquées par leurs sources respectives. Les contenus de population sont attribués à l’ONU, Département des affaires économiques et sociales, Division de la population (2024), *World Population Prospects 2024* ; miroir DataHub sous [CC BY 3.0 IGO](https://creativecommons.org/licenses/by/3.0/igo/).
