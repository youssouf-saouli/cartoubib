"""Re-reads the raw official files by another route than the pipeline. Skipped if they are absent."""
import json

import duckdb
import openpyxl
import pytest

from pipeline.sources import RAW, ROOT

pytestmark = pytest.mark.skipif(not (RAW / "dossier-complet.parquet").exists(), reason="raw files not downloaded")
WEB = ROOT / "web" / "data"
SAMPLE = ["48095", "92050", "29019", "97411", "01002", "2A004", "75113", "23096"]


@pytest.fixture(scope="module")
def site():
    t = json.loads((WEB / "communes-core.json").read_text()) | json.loads((WEB / "communes-detail.json").read_text())
    return t, {c: i for i, c in enumerate(t["code"])}, json.loads((WEB / "reference.json").read_text())


def test_national_average_is_the_published_one(site):
    ws = openpyxl.load_workbook(RAW / "apl_deciles.xlsx", read_only=True)["Médecins généralistes"]
    row = next(r for r in ws.iter_rows(values_only=True) if r[0] and str(r[0]).startswith("France entière"))
    published = [round(float(v), 2) for v in row[1:4]]
    fr = site[2]["france"]
    assert [round(fr[k], 2) for k in ("apl22", "apl23", "apl")] == published == [3.34, 3.29, 3.26]


def test_index_in_the_original_sheet(site):
    t, idx, _ = site
    ws = openpyxl.load_workbook(RAW / "apl_medecins_generalistes.xlsx", read_only=True)["APL 2024"]
    rows = {r[0]: r for r in ws.iter_rows(values_only=True) if r[0] in SAMPLE}
    assert set(rows) == set(SAMPLE)
    for c, r in rows.items():
        assert t["aplall"][idx[c]] == pytest.approx(float(r[2]), abs=0.0051)
        assert t["apl"][idx[c]] == pytest.approx(float(r[3]), abs=0.0051)


def test_insee_values(site):
    t, idx, _ = site
    q = duckdb.connect().execute(
        "select GEO, TAB_MEASURE, OBS_VALUE from read_parquet(?) where GEO in (select unnest(?)) "
        "and GEO_OBJECT in ('COM','ARM') and TIME_PERIOD in ('2023','2025') and "
        "(ID_TAB in ('POP_T1','REV_T1','EQUIP_T2'))", [str(RAW / "dossier-complet.parquet"), SAMPLE]).fetchall()
    v = {(g, m): x for g, m, x in q}
    for c in SAMPLE:
        i = idx[c]
        pop = v[c, "POP"]
        assert t["pop"][i] == round(pop)
        assert t["old"][i] == pytest.approx(100 * (v[c, "POP_AGE_Y65T79"] + v[c, "POP_AGE_Y_GE80"]) / pop, abs=0.051)
        assert t["inc"][i] == v.get((c, "MED_SL"))
        assert t["pov"][i] == v.get((c, "PR_MD60"))
        assert t["gps"][i] == v.get((c, "FACILITIES_FACILITY_TYPE_D265"), 0)
