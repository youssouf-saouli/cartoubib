"""Checks the published files in web/data. No raw download needed."""
import json
import re
from pathlib import Path

import pytest

WEB = Path(__file__).resolve().parent.parent / "web"
load = lambda p: json.loads((WEB / p).read_text("utf-8"))  # noqa: E731


@pytest.fixture(scope="module")
def data():
    core, detail, ref = load("data/communes-core.json"), load("data/communes-detail.json"), load("data/reference.json")
    return {**core, **detail}, {c: i for i, c in enumerate(core["code"])}, ref


def test_columns_line_up(data):
    t, idx, _ = data
    assert len(idx) == len(t["code"]) == 34_875 + 45
    assert all(len(v) == len(t["code"]) for k, v in t.items() if k != "moved")


def test_ranges(data):
    t, _, _ = data
    for key, low, high in (("apl", 0, 40), ("old", 0, 100), ("nocar", 0, 100), ("pov", 0, 100),
                           ("rank", 0, 100), ("bask", 0, 8), ("inc", 5_000, 100_000)):
        assert all(low <= v <= high for v in t[key] if v is not None), key
    assert all(a <= b + 0.011 for a, b in zip(t["apl"], t["aplall"]) if a is not None)


def test_mask_matches_count(data):
    t, _, _ = data
    assert all(bin(m).count("1") == n for m, n in zip(t["mask"], t["bask"]))


def test_missing_index_only_where_expected(data):
    t, _, _ = data
    lacking = {c for c, v in zip(t["code"], t["apl"]) if v is None}
    assert {c for c in lacking if not c.startswith("976")} == {
        "15031", "15035", "15047", "15171",                       # re-created after the DREES file
        "55039", "55050", "55139", "55189", "55239", "55307"}     # villages without residents


def test_every_commune_is_on_the_map(data):
    t, idx, _ = data
    drawn = {g["properties"]["c"] for g in load("data/france.topo.json")["objects"]["c"]["geometries"]}
    assert set(idx) - drawn == {"75056", "69123", "13055"}  # drawn through their arrondissements
    assert drawn <= set(idx)
    detailed = {g["properties"]["c"] for f in (WEB / "data/dep").glob("*.json")
                for g in json.loads(f.read_text())["objects"]["c"]["geometries"]}
    assert detailed == drawn


def test_translations_match():
    fr, en = load("i18n/fr.json"), load("i18n/en.json")
    assert fr.keys() == en.keys()
    for k in fr:
        assert set(re.findall(r"\{\w+\}", fr[k])) == set(re.findall(r"\{\w+\}", en[k])), k
