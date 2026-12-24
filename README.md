<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="brand/logo-dark.png"><img src="brand/logo-light.png" alt="Cartoubib" height="72"></picture></p>

# Cartoubib: how easy is it to see a doctor, town by town?

🇫🇷 [Version française](README.fr.md)

**Live site: https://youssouf-saouli.github.io/cartoubib/**

![Map of France coloured by access to GPs](docs/screenshots/desktop-en-home.png)

A free website by **Youssouf SAOULI**, built on official French open data. Search any commune to see:

- how many GP visits a year its residents can expect (DREES accessibility index, 2024);
- a short diagnosis: ageing, income, everyday services and access to care, against its department and France;
- eight similar towns, a one-page A4 sheet to print or save as PDF, and a CSV file.

English and French. No account, no cookie, no tracking, no doctor's name. The name joins *carte* (map) and *toubib* (doctor, in everyday French).

## Run it on your computer

- **Windows:** double-click `scripts/run.bat`
- **macOS / Linux:** `./scripts/run.sh`

It opens http://localhost:8090. Only Python is needed, with no library to install. Beginner guide: [INSTALL.md](docs/INSTALL.md).

## Data

| Topic | Source | Year |
|---|---|---|
| Access to GPs, nurses, dentists, physiotherapists, midwives | DREES, APL | 2024 (GPs also 2022, 2023) |
| Population, age, cars | INSEE, census | 2023 (age also 2017) |
| Standard of living, poverty | INSEE, Filosofi | 2023 |
| Shops, services, GPs in the town | INSEE, BPE | 2025 |
| Boundaries | data.gouv.fr | 2026 |

Licences: [DATA-LICENSES.md](docs/DATA-LICENSES.md). Definitions, rules and limits are on the site's Method page.

**Main limits.** The index says nothing about waiting times or whether a GP takes new patients. It does not cover Mayotte. INSEE does not release income for the smallest towns: the site then shows "n/a", never an estimate.

## How it works

```
pipeline/sources.py   official addresses, download
pipeline/calc.py      pure calculations (weighted means, percentiles…)
pipeline/build.py     joins by commune code -> web/data/*.json
pipeline/geo.py       projection and simplification of the boundaries
web/                  the static site: HTML, CSS, plain JavaScript modules
web/js/diagnosis.js   rules that turn the figures into text (no AI involved)
web/js/map.js         canvas map, without tiles or external service
tests/                calculations, published files, comparison with the raw files
```

Rebuild the data (about 400 MB to download):

```bash
pip install -r pipeline/requirements.txt
npm install --no-save mapshaper@0.8.26
python -m pipeline.sources && python -m pipeline.build && python -m pipeline.geo
```

Tests: `python -m pytest -q` and `node --test tests/*.test.mjs`. The comparison with the raw files is skipped until they are downloaded.

## Put it online for free

- **Vercel:** import the repository; `vercel.json` already points to `web/`.
- **GitHub Pages:** publish the `web/` folder.

## Licence

Code: MIT, © 2026 Youssouf SAOULI ([youssouf-saouli](https://github.com/youssouf-saouli)). Independent project, not affiliated with the French State, DREES or INSEE.
