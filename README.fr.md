<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="brand/logo-dark.png"><img src="brand/logo-light.png" alt="Cartoubib" height="72"></picture></p>

# Cartoubib : voir un médecin, commune par commune

🇬🇧 [English version](README.md)

**Site en ligne : https://youssouf-saouli.github.io/cartoubib/**

![Carte de France colorée selon l'accès aux généralistes](docs/screenshots/desktop-fr-home.png)

Un site gratuit de **Youssouf SAOULI**, construit sur des données publiques officielles. Cherchez une commune pour voir :

- combien de consultations de généraliste ses habitants peuvent espérer par an (indice d'accessibilité de la DREES, 2024) ;
- un court diagnostic : vieillissement, revenus, services du quotidien et accès aux soins, face au département et à la France ;
- huit communes semblables, une fiche A4 d'une page à imprimer ou enregistrer en PDF, et un fichier CSV.

En français et en anglais. Sans compte, sans cookie, sans suivi, sans nom de médecin. Le nom réunit « carte » et « toubib ».

## Le lancer sur votre ordinateur

- **Windows :** double-cliquez sur `scripts/run.bat`
- **macOS / Linux :** `./scripts/run.sh`

Il s'ouvre sur http://localhost:8090. Seul Python est nécessaire, sans bibliothèque à installer. Guide débutant : [INSTALL.fr.md](docs/INSTALL.fr.md).

## Données

| Thème | Source | Année |
|---|---|---|
| Accès aux généralistes, infirmiers, dentistes, kinésithérapeutes, sages-femmes | DREES, APL | 2024 (généralistes : aussi 2022 et 2023) |
| Population, âge, voiture | Insee, recensement | 2023 (âge : aussi 2017) |
| Niveau de vie, pauvreté | Insee, Filosofi | 2023 |
| Commerces, services, généralistes dans la commune | Insee, BPE | 2025 |
| Contours | data.gouv.fr | 2026 |

Licences : [DATA-LICENSES.md](docs/DATA-LICENSES.md). Définitions, règles et limites sont sur la page Méthode du site.

**Principales limites.** L'indice ne dit rien des délais d'attente ni des médecins qui refusent de nouveaux patients. Il ne couvre pas Mayotte. L'Insee ne diffuse pas les revenus des plus petites communes : le site affiche alors « n.d. », jamais une estimation.

## Comment ça marche

```
pipeline/sources.py   adresses officielles, téléchargement
pipeline/calc.py      calculs purs (moyennes pondérées, rangs…)
pipeline/build.py     jointures par code commune -> web/data/*.json
pipeline/geo.py       projection et simplification des contours
web/                  le site statique : HTML, CSS, modules JavaScript simples
web/js/diagnosis.js   règles qui transforment les chiffres en texte (sans IA)
web/js/map.js         carte dessinée sur canvas, sans service externe
tests/                calculs, fichiers publiés, comparaison avec les fichiers bruts
```

Reconstruire les données (environ 400 Mo à télécharger) :

```bash
pip install -r pipeline/requirements.txt
npm install --no-save mapshaper@0.8.26
python -m pipeline.sources && python -m pipeline.build && python -m pipeline.geo
```

Tests : `python -m pytest -q` et `node --test tests/*.test.mjs`. La comparaison avec les fichiers bruts est sautée tant qu'ils ne sont pas téléchargés.

## Le mettre en ligne gratuitement

- **Vercel :** importez le dépôt ; `vercel.json` pointe déjà vers `web/`.
- **GitHub Pages :** publiez le dossier `web/`.

## Licence

Code : MIT, © 2026 Youssouf SAOULI ([youssouf-saouli](https://github.com/youssouf-saouli)). Projet indépendant, sans lien avec l'État, la DREES ou l'Insee.
