"""Calculations on small made-up tables whose answers can be checked by hand."""
import numpy as np
import pandas as pd
import pytest

from pipeline.build import add_whole_cities, department
from pipeline.calc import basket_count, pct, population_percentile, share_at_or_below, weighted_mean


def test_weighted_mean():
    assert weighted_mean([2, 4], [100, 300]) == 3.5
    assert weighted_mean([2, np.nan], [100, 900]) == 2
    assert weighted_mean([np.nan], [1]) is None


def test_threshold_is_inclusive():
    assert share_at_or_below([1, 2.5, 3], [10, 20, 70], 2.5) == pytest.approx(0.3)


def test_percentile_counts_people_strictly_below():
    r = population_percentile([3, 1, 3, np.nan], [50, 25, 25, 99])
    assert list(r[:3]) == [25, 0, 25] and np.isnan(r[3])


def test_pct_with_empty_commune():
    out = pct(pd.Series([5, 0]), pd.Series([20, 0]))
    assert out[0] == 25 and np.isnan(out[1])


def test_basket():
    t = pd.DataFrame({"A": [0, 3], "B": [1, 0], "C": [0, 0]})
    assert basket_count(t, {"x": ["A", "B"], "y": ["C"]}).values.tolist() == [[1, 0], [1, 0]]


def test_city_from_arrondissements():
    df = pd.DataFrame({"apl": [2.0, 4.0], "std": [1.0, 3.0], "pop": [2.0, 2.0]}, index=["75101", "75102"])
    assert add_whole_cities(df, ["apl"]).loc["75056"].tolist() == [3.5, 4.0, 4.0]


def test_department():
    assert [department(c) for c in ("2A004", "97411", "01001")] == ["2A", "974", "01"]
