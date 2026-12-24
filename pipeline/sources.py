"""Official sources: where each raw file comes from, and how to download it."""
from __future__ import annotations

import hashlib
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"

_DREES = ("https://data.drees.solidarites-sante.gouv.fr/api/explore/v2.1/catalog/datasets/"
          "530_l-accessibilite-potentielle-localisee-apl/attachments/")
_INSEE = ("https://static.data.gouv.fr/resources/base-du-dossier-complet-principaux-indicateurs-de-linsee-"
          "pour-toutes-les-communes-intercommunalites-departements-etc/"
          "d8cd6491-8284-4434-be53-278929b8099a/20261209-071605/dossier-complet.parquet")
_GEO = "https://etalab-datasets.geo.data.gouv.fr/contours-administratifs/latest/geojson/"

FILES = {
    "apl_medecins_generalistes.xlsx": _DREES + "indicateur_d_apl_aux_medecins_generalistes_xlsx",
    "apl_infirmiers.xlsx": _DREES + "indicateur_d_apl_aux_infirmiers_xlsx",
    "apl_chirurgiens_dentistes.xlsx": _DREES + "indicateur_d_apl_aux_chirurgiens_dentistes_xlsx",
    "apl_kinesitherapeutes.xlsx": _DREES + "indicateur_d_apl_aux_kinesitherapeutes_xlsx",
    "apl_sages_femmes.xlsx": _DREES + "indicateur_d_apl_aux_sages_femmes_xlsx",
    "apl_deciles.xlsx": _DREES + "indicateurs_d_apl_moyens_par_dixiemes_de_population_xlsx",
    "dossier-complet.parquet": _INSEE,
    "communes-1000m.geojson.gz": _GEO + "communes-1000m.geojson.gz",
    "communes-100m.geojson.gz": _GEO + "communes-100m.geojson.gz",
    "communes.json": ("https://geo.api.gouv.fr/communes?fields=nom,code,codesPostaux"
                      "&type=commune-actuelle,arrondissement-municipal"),
    "departements.json": "https://geo.api.gouv.fr/departements",
}


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def download(force: bool = False) -> None:
    RAW.mkdir(parents=True, exist_ok=True)
    for name, url in FILES.items():
        target = RAW / name
        if target.exists() and not force:
            print("already there:", name)
            continue
        print("downloading:", name)
        part = target.with_suffix(target.suffix + ".part")
        with urllib.request.urlopen(url, timeout=120) as r, part.open("wb") as f:
            while chunk := r.read(1 << 20):
                f.write(chunk)
        part.replace(target)


if __name__ == "__main__":
    download(force="--force" in sys.argv)
