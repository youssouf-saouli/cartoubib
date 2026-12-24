"""Reads the official files, joins them by commune code and writes web/data/*.json."""
from __future__ import annotations

import json
import warnings
from pathlib import Path

import duckdb
import numpy as np
import pandas as pd

from .calc import basket_count, pct, population_percentile, share_at_or_below, weighted_mean
from .sources import FILES, RAW, ROOT, sha256

OUT = ROOT / "web" / "data"
YEARS = (2022, 2023, 2024)
PLM = {"75056": ("75101", "75120"), "69123": ("69381", "69389"), "13055": ("13201", "13216")}
UNDERSERVED = 2.5  # DREES: "sous-dense" at or below 2.5 consultations a year per inhabitant

# Everyday basket: a commune "has" the service when one of these BPE 2025 types is present.
BASKET = {
    "bakery": ["B207"],
    "food": ["B104", "B105", "B201", "B202"],
    "pharmacy": ["D307"],
    "gp": ["D265"],
    "nurse": ["D281"],
    "school": ["C107", "C108", "C109"],
    "library": ["F307"],
    "fuel": ["B316"],
}
OTHER_PROFESSIONS = {
    "nurse": "apl_infirmiers.xlsx",
    "dentist": "apl_chirurgiens_dentistes.xlsx",
    "physio": "apl_kinesitherapeutes.xlsx",
    "midwife": "apl_sages_femmes.xlsx",
}


def read_apl(filename: str, year: int) -> pd.DataFrame:
    """One DREES sheet: apl (first index), apl65 (GPs aged 65 or under), std weight, population."""
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        raw = pd.read_excel(RAW / filename, sheet_name=f"APL {year}", header=None, dtype={0: str})
    head = raw.index[raw[0].fillna("").str.startswith("Code commune")][0]
    names = [str(x) for x in raw.loc[head]]
    body = raw.loc[head + 2:].dropna(subset=[0])
    std = next(i for i, n in enumerate(names) if "standardis" in n)
    df = pd.DataFrame({
        "apl": body[2].astype(float).values,
        "std": body[std].astype(float).values,
        "pop": body[std + 1].astype(float).values,
    }, index=body[0].str.strip().values)
    col65 = [i for i, n in enumerate(names) if "65 ans" in n]
    if col65:
        df["apl65"] = body[col65[0]].astype(float).values
    if df.index.has_duplicates:
        raise ValueError(f"duplicate commune codes in {filename} {year}")
    return df


def add_whole_cities(df: pd.DataFrame, value_cols: list[str]) -> pd.DataFrame:
    """DREES gives Paris, Lyon and Marseille by arrondissement: add the city as a weighted mean."""
    rows = {}
    for city, (first, last) in PLM.items():
        part = df[(df.index >= first) & (df.index <= last)]
        if part.empty:
            continue
        rows[city] = {c: weighted_mean(part[c], part["std"]) for c in value_cols}
        rows[city] |= {"std": part["std"].sum(), "pop": part["pop"].sum()}
    return pd.concat([df, pd.DataFrame.from_dict(rows, orient="index")])


def read_insee() -> tuple[pd.DataFrame, pd.DataFrame]:
    """Wide table of the INSEE measures we use + label/department table."""
    con = duckdb.connect()
    con.execute("set threads=2; set memory_limit='4GB'")
    src = str(RAW / "dossier-complet.parquet")
    wanted = """
        (ID_TAB='POP_T1' and TIME_PERIOD in ('2017','2023')) or (ID_TAB='POP_T2' and TAB_MEASURE='SUP')
        or (ID_TAB='REV_T1' and TIME_PERIOD='2023') or (ID_TAB like 'EQUIP_T%' and TIME_PERIOD='2025')
        or (ID_TAB='LOG_T12' and TIME_PERIOD='2023')
        or (ID_TAB='LOG_T1' and TIME_PERIOD='2023')"""
    long = con.execute(f"""
        select GEO_OBJECT o, GEO g, GEO_LABEL l, TAB_MEASURE m, TIME_PERIOD t, OBS_VALUE v
        from read_parquet(?) where GEO_OBJECT in ('COM','ARM','DEP','FRANCE') and ({wanted})""",
                       [src]).df()
    long["key"] = np.where(long.t == "2017", long.m + "@2017", long.m)
    dup = long.duplicated(["o", "g", "key"], keep=False)
    if dup.any():
        check = long[dup].groupby(["o", "g", "key"]).v.nunique()
        if (check > 1).any():
            raise ValueError("conflicting INSEE values: " + str(check[check > 1].head()))
        long = long.drop_duplicates(["o", "g", "key"])
    wide = long.pivot(index=["o", "g"], columns="key", values="v")
    wide.columns = [c.replace("FACILITIES_FACILITY_TYPE_", "") for c in wide.columns]
    labels = long.drop_duplicates(["o", "g"]).set_index(["o", "g"]).l
    return wide, labels


def indicators(w: pd.DataFrame) -> pd.DataFrame:
    """Readable indicators from the INSEE measures. BPE lists existing facilities only: absent = 0."""
    types = sorted({t for ts in BASKET.values() for t in ts} | {"D277", "D279", "D250"})
    fac = w.reindex(columns=types).fillna(0)
    d = pd.DataFrame(index=w.index)
    d["pop"] = w["POP"]
    d["pop17"] = w["POP@2017"]
    d["dens"] = w["POP"] / w["SUP"]
    d["old"] = pct(w["POP_AGE_Y65T79"] + w["POP_AGE_Y_GE80"], w["POP"])
    d["old17"] = pct(w["POP_AGE_Y65T79@2017"] + w["POP_AGE_Y_GE80@2017"], w["POP@2017"])
    d["old80"] = pct(w["POP_AGE_Y_GE80"], w["POP"])
    d["inc"] = w["MED_SL"]
    d["pov"] = w["PR_MD60"]
    d["nocar"] = 100 - pct(w["DWELLINGS_OCS_DW_MAIN_CARS_C_GE1"], w["DWELLINGS_OCS_DW_MAIN"])
    d["gps"] = fac["D265"]
    present = basket_count(fac, BASKET)
    d["bask"] = present.sum(axis=1)
    d["mask"] = sum(present[k] * (1 << i) for i, k in enumerate(BASKET))
    return d


def rounded(series: pd.Series, digits: int) -> list:
    out = []
    for x in series:
        if x is None or pd.isna(x):
            out.append(None)
        else:
            x = round(float(x), digits)
            out.append(int(x) if digits == 0 else x)
    return out


def department(code: str) -> str:
    return code[:3] if code.startswith("97") else code[:2]


def build() -> dict:
    wide, labels = read_insee()
    ind = indicators(wide)
    com = pd.concat([ind.loc["COM"], ind.loc["ARM"]])
    names = pd.concat([labels.loc["COM"], labels.loc["ARM"]])
    com.insert(0, "name", names)
    com = com[~com.index.duplicated()].sort_index()

    gp = {y: read_apl("apl_medecins_generalistes.xlsx", y) for y in YEARS}
    unknown = set(gp[2024].index) - set(com.index)
    if unknown:
        raise ValueError(f"APL codes unknown to INSEE: {sorted(unknown)[:10]}")
    full = {y: add_whole_cities(gp[y], ["apl", "apl65"]) for y in YEARS}
    latest = full[2024]
    com["apl"] = latest["apl65"]
    com["aplall"] = latest["apl"]
    com["apl22"], com["apl23"] = full[2022]["apl65"], full[2023]["apl65"]
    com["std"], com["aplpop"] = latest["std"], latest["pop"]
    ranks = population_percentile(gp[2024]["apl65"], gp[2024]["pop"])
    com["rank"] = pd.Series(ranks, index=gp[2024].index)
    for city in PLM:  # share of inhabitants below the city's own mean
        com.loc[city, "rank"] = 100 * share_at_or_below(
            gp[2024]["apl65"], gp[2024]["pop"], np.nextafter(com.loc[city, "apl"], 0))

    other_refs = {}
    others = {}
    for key, filename in OTHER_PROFESSIONS.items():
        base = read_apl(filename, 2024)
        com[key] = add_whole_cities(base, ["apl"])["apl"]
        others[key] = base
        other_refs[key] = weighted_mean(base["apl"], base["std"])

    com["dep"] = [department(c) for c in com.index]
    # The perimeter changed between the APL file and the 2026 map (merged or split communes).
    com["moved"] = ((com["aplpop"] / com["pop"] - 1).abs() > 0.25) & (com["pop"] > 200)

    small = com[~com.index.isin(PLM)]      # one row per place, arrondissements for the 3 cities
    communes = com[~com.index.isin(set(ind.loc["ARM"].index))]

    dep_names = {d["code"]: d["nom"] for d in json.loads((RAW / "departements.json").read_text("utf-8"))}
    deps = {}
    dep_ind = ind.loc["DEP"]
    for code, grp in small.groupby("dep"):
        whole = communes[communes.dep == code]
        row = dep_ind.loc[code]
        sub = gp[2024].loc[gp[2024].index.map(department) == code]
        rec = {
            "name": dep_names[code],
            "apl": weighted_mean(sub["apl65"], sub["std"]) if len(sub) else None,
            "aplall": weighted_mean(sub["apl"], sub["std"]) if len(sub) else None,
            "under": 100 * share_at_or_below(sub["apl65"], sub["pop"], UNDERSERVED) if len(sub) else None,
            "bask": weighted_mean(whole["bask"], whole["pop"]),
        }
        for y in (2022, 2023):
            s = gp[y].loc[gp[y].index.map(department) == code]
            rec[f"apl{y - 2000}"] = weighted_mean(s["apl65"], s["std"]) if len(s) else None
        for k, df in others.items():
            s = df.loc[df.index.map(department) == code]
            rec[k] = weighted_mean(s["apl"], s["std"]) if len(s) else None
        for k in ("pop", "pop17", "dens", "old", "old17", "old80", "inc", "pov", "nocar"):
            rec[k] = row[k]
        deps[code] = {k: (v if isinstance(v, str) else None if v is None or pd.isna(v) else round(float(v), 3))
                      for k, v in rec.items()}

    fr = ind.loc[("FRANCE", "F")]
    fm = ind.loc[("FRANCE", "FM")]
    g24 = gp[2024]
    france = {
        "apl": weighted_mean(g24["apl65"], g24["std"]), "aplall": weighted_mean(g24["apl"], g24["std"]),
        "apl22": weighted_mean(gp[2022]["apl65"], gp[2022]["std"]),
        "apl23": weighted_mean(gp[2023]["apl65"], gp[2023]["std"]),
        "under": 100 * share_at_or_below(g24["apl65"], g24["pop"], UNDERSERVED),
        "bask": weighted_mean(communes["bask"], communes["pop"]),
        **other_refs,
        **{k: fr[k] for k in ("pop", "pop17", "dens", "old", "old17", "old80", "nocar")},
        "inc": fm["inc"], "pov": fm["pov"],
    }
    france = {k: round(float(v), 3) for k, v in france.items()}
    classes = [1.5, 2.5, 4, 5]
    edges = [-1, *classes, 1e9]
    france["classes"] = [
        {"communes": int(((small.apl > a) & (small.apl <= b)).sum()),
         "pop": round(100 * float(g24["pop"][(g24.apl65 > a) & (g24.apl65 <= b)].sum() / g24["pop"].sum()), 1)}
        for a, b in zip(edges, edges[1:])]

    postal = {c["code"]: c["codesPostaux"] for c in json.loads((RAW / "communes.json").read_text("utf-8"))}
    digits = {"pop": 0, "pop17": 0, "dens": 1, "old": 1, "old17": 1, "old80": 1, "inc": 0, "pov": 1, "nocar": 1,
              "gps": 0, "bask": 0, "mask": 0, "apl": 2, "aplall": 2, "apl22": 2, "apl23": 2, "rank": 0,
              "nurse": 0, "dentist": 0, "physio": 0, "midwife": 0}
    table = {"code": list(com.index), "name": list(com.name),
             "postal": [" ".join(postal.get(c, [])[:25]) for c in com.index],
             "moved": [c for c, m in com.moved.items() if m]}
    table |= {k: rounded(com[k], d) for k, d in digits.items()}

    OUT.mkdir(parents=True, exist_ok=True)
    dump = lambda name, obj: (OUT / name).write_text(  # noqa: E731
        json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False), "utf-8")
    core = ("code", "name", "postal", "pop", "apl", "moved")  # enough for the map and the search box
    dump("communes-core.json", {k: table[k] for k in core})
    dump("communes-detail.json", {k: v for k, v in table.items() if k not in core})
    dump("reference.json", {"france": france, "departments": deps, "basket": list(BASKET), "classes": classes})
    manifest = {"built_from": {n: {"url": u, "sha256": sha256(RAW / n)} for n, u in FILES.items()
                               if n not in ("communes.json", "departements.json")},
                "live_api": {n: FILES[n] for n in ("communes.json", "departements.json")}}
    (ROOT / "data" / "manifest.json").write_text(json.dumps(manifest, indent=1), "utf-8")
    return {"communes": com, "france": france, "departments": deps}


if __name__ == "__main__":
    r = build()
    c = r["communes"]
    print(len(c), "places;", int(c.apl.isna().sum()), "without APL;", int(c.moved.sum()), "perimeter flags")
    print(c[c.moved][["name", "pop", "aplpop"]].to_string())
    print(json.dumps(r["france"], indent=1))
    print(c[c.apl.isna()][["name", "pop"]].to_string())
    print(c.loc[["48095", "75056", "75101", "92050", "15141"]].T.to_string())
