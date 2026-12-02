#!/usr/bin/env python3
"""IGARSS 2027 v5 - agrega o cache bruto da ANA (baixar_ana_chuva.py) em chuva horária por posto.

Convenção: a leitura com DataHora T (hora local) é a chuva acumulada no intervalo que termina em T;
a hora rotulada H soma as leituras em (H-1h, H]. O experimento ainda aplica shift(1), então na hora t
só entra chuva até t-1 h. Hora sem nenhuma leitura = falta (nunca zero).
Postos de 15 min exigem >= 3 leituras na hora; postos horários, 1.
Saída: pesquisas/igarss2027/dados/ana_chuva_horaria.csv
"""
from pathlib import Path
import pandas as pd

RAIZ = Path(__file__).resolve().parents[2]
D = RAIZ / "pesquisas/igarss2027/dados"


def main():
    postos = pd.read_csv(D / "ana_postos.csv", dtype={"codigo": str})
    idx = pd.date_range("2023-01-01", "2025-10-01", freq="1h", inclusive="left")
    cols = {}
    for c in postos.codigo:
        fs = sorted((D / "ana_cache").glob(f"{c}_*.csv"))
        if not fs:
            continue
        r = pd.concat([pd.read_csv(f) for f in fs if f.stat().st_size > 20], ignore_index=True)
        if r.empty:
            continue
        r["t"] = pd.to_datetime(r.DataHora.str.strip(), errors="coerce")
        r["v"] = pd.to_numeric(r.Chuva, errors="coerce")
        r = r.dropna(subset=["t"]).drop_duplicates("t")
        r = r[r.v.notna() & (r.v >= 0)]
        if r.empty:
            continue
        passo = r.t.sort_values().diff().dt.total_seconds().div(60).median()
        h = r.t.dt.ceil("h")
        s = r.groupby(h).v.sum()
        n = r.groupby(h).v.size()
        s = s[n >= (3 if passo <= 20 else 1)]
        cols[c] = s.reindex(idx)
    G = pd.DataFrame(cols, index=idx)
    G.index.name = "hora_brt"
    G.round(2).to_csv(D / "ana_chuva_horaria.csv")
    print(G.shape, "cobertura média", round(G.notna().mean().mean(), 2))
    print(G.notna().mean().round(2).sort_values().to_string())


if __name__ == "__main__":
    main()
