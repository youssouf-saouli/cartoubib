"""Projects the commune outlines onto one flat sheet (mainland + overseas insets).

Mainland France uses Lambert-93, each overseas department its own legal projection.
Sheet units: 0..1000 wide, y grows downwards. `mapshaper` (npm) builds the shared-arc topologies.
"""
from __future__ import annotations

import gzip
import json
import shutil
import subprocess

from pyproj import Transformer

from .sources import RAW, ROOT

OUT = ROOT / "web" / "data"
TMP = ROOT / "data" / "tmp"
CITIES = {"75056", "69123", "13055"}  # drawn through their arrondissements

# Lambert-93 window of mainland France (metres) -> sheet
X0, Y1, SCALE = 95_000, 7_115_000, 1000 / 1_150_000
MAINLAND = Transformer.from_crs(4326, 2154, always_xy=True)
# code: (EPSG, west, north in metres, metres per sheet unit, x and y of the inset on the sheet)
INSETS = {
    "971": (5490, 635_000, 1_830_000, 1500, 10, 580),
    "972": (5490, 689_000, 1_646_500, 1500, 88, 585),
    "973": (2972, 85_000, 645_000, 5200, 7, 675),
    "974": (2975, 314_000, 7_692_000, 1500, 90, 680),
    "976": (4471, 499_000, 8_604_500, 1500, 92, 757),
}
_INSET_T = {k: Transformer.from_crs(4326, v[0], always_xy=True) for k, v in INSETS.items()}


def dep_of(code: str) -> str:
    return code[:3] if code.startswith("97") else code[:2]


def project(dep: str, lon: float, lat: float) -> tuple[float, float]:
    if dep in INSETS:
        _, west, north, metres, ox, oy = INSETS[dep]
        x, y = _INSET_T[dep].transform(lon, lat)
        return ox + (x - west) / metres, oy + (north - y) / metres
    x, y = MAINLAND.transform(lon, lat)
    return (x - X0) * SCALE, (Y1 - y) * SCALE


def _rings(rings, dep):
    t = _INSET_T.get(dep, MAINLAND)
    out = []
    for ring in rings:
        xs, ys = t.transform([p[0] for p in ring], [p[1] for p in ring])
        if dep in INSETS:
            _, west, north, metres, ox, oy = INSETS[dep]
            out.append([[ox + (x - west) / metres, oy + (north - y) / metres] for x, y in zip(xs, ys)])
        else:
            out.append([[(x - X0) * SCALE, (Y1 - y) * SCALE] for x, y in zip(xs, ys)])
    return out


def load(name: str):
    with gzip.open(RAW / name, "rb") as f:
        for ft in json.load(f)["features"]:
            code = ft["properties"]["code"]
            dep = dep_of(code)
            if code in CITIES or (dep.startswith("97") and dep not in INSETS) or dep.startswith("98"):
                continue
            g = ft["geometry"]
            if g is None:
                continue
            polys = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
            yield {"type": "Feature", "properties": {"c": code, "d": dep},
                   "geometry": {"type": "MultiPolygon", "coordinates": [_rings(p, dep) for p in polys]}}


def mapshaper(*args: str) -> None:
    exe = shutil.which("mapshaper") or str(ROOT / "node_modules" / ".bin" / "mapshaper")
    subprocess.run([exe, *args], check=True, capture_output=True)


def main() -> None:
    TMP.mkdir(parents=True, exist_ok=True)
    (OUT / "dep").mkdir(parents=True, exist_ok=True)
    src = TMP / "all.geojson"
    src.write_text(json.dumps({"type": "FeatureCollection", "features": list(load("communes-1000m.geojson.gz"))}))
    mapshaper(str(src), "-rename-layers", "c", "-simplify", "45%", "keep-shapes", "-o", str(OUT / "france.topo.json"),
              "format=topojson", "quantization=8000")
    # Simplify the whole country first, then split: neighbouring departments keep the same borders.
    features = list(load("communes-100m.geojson.gz"))
    src.write_text(json.dumps({"type": "FeatureCollection", "features": features}))
    parts = TMP / "dep"
    shutil.rmtree(parts, ignore_errors=True)
    parts.mkdir()
    mapshaper(str(src), "-simplify", "45%", "keep-shapes", "-split", "d", "-o", str(parts), "format=geojson")
    done = 0
    for part in sorted(parts.glob("*.json")):
        dep = part.stem
        mapshaper(str(part), "-rename-layers", "c", "-o", str(OUT / "dep" / f"{dep}.topo.json"),
                  "format=topojson", "quantization=10000")
        done += 1
    print("departments:", done, "communes:", len(features))


if __name__ == "__main__":
    main()
