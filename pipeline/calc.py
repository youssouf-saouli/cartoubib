"""Pure calculations, kept apart from file reading so they can be tested."""
from __future__ import annotations

import numpy as np
import pandas as pd


def weighted_mean(values, weights) -> float | None:
    """Mean of an APL over several communes.

    DREES asks for the *standardised* population as weight.
    """
    v, w = np.asarray(values, float), np.asarray(weights, float)
    ok = ~np.isnan(v) & ~np.isnan(w)
    total = w[ok].sum()
    return float((v[ok] * w[ok]).sum() / total) if total > 0 else None


def share_at_or_below(values, population, threshold: float) -> float:
    """Share of inhabitants (real population) whose commune is at or below a threshold."""
    v, p = np.asarray(values, float), np.asarray(population, float)
    ok = ~np.isnan(v) & ~np.isnan(p)
    return float(p[ok & (v <= threshold)].sum() / p[ok].sum())


def population_percentile(values, population) -> np.ndarray:
    """For each commune, % of inhabitants of France living where the value is strictly lower."""
    v, p = np.asarray(values, float), np.asarray(population, float)
    out = np.full(len(v), np.nan)
    ok = ~np.isnan(v) & ~np.isnan(p)
    order = np.argsort(v[ok], kind="stable")
    vs, ps = v[ok][order], p[ok][order]
    before = np.concatenate([[0.0], np.cumsum(ps)])
    out[ok] = 100 * before[np.searchsorted(vs, v[ok], side="left")] / ps.sum()
    return out


def pct(part, total):
    """100 * part / total, empty when the total is zero or missing."""
    total = pd.to_numeric(total).where(lambda s: s > 0)
    return 100 * part / total


def basket_count(counts: pd.DataFrame, basket: dict[str, list[str]]) -> pd.DataFrame:
    """One 0/1 column per everyday service: is at least one facility present?"""
    out = {}
    for key, types in basket.items():
        cols = [t for t in types if t in counts]
        out[key] = (counts[cols].sum(axis=1) > 0).astype(int)
    return pd.DataFrame(out, index=counts.index)
