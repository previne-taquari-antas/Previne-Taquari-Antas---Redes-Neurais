#!/usr/bin/env python3
"""Passagens Sentinel-1 (RTC, Planetary Computer) sobre Muçum vs picos de cheia.
Saída: pesquisas/igarss2027/resultados/sentinel1_vs_picos.csv"""
from pathlib import Path
import pandas as pd, pystac_client, planetary_computer as pc

RAIZ = Path(__file__).resolve().parents[2]
n = pd.read_csv(RAIZ / "pesquisas/igarss2027/dados/niveis_horarios_2023_2026.csv", index_col=0, parse_dates=True)["MUCUM"]
cat = pystac_client.Client.open("https://planetarycomputer.microsoft.com/api/stac/v1", modifier=pc.sign_inplace)
it = cat.search(collections=["sentinel-1-rtc"], bbox=[-51.90, -29.20, -51.80, -29.12], datetime="2023-01-01/2026-07-31").items()
ts = sorted(pd.Timestamp(i.datetime).tz_convert("America/Sao_Paulo").tz_localize(None).floor("h") for i in it)
s = n[n > 1200]
g = (s.index.to_series().diff() > pd.Timedelta("72h")).cumsum()
lin = []
for _, gg in s.groupby(g):
    tp = gg.idxmax()
    prox = min(ts, key=lambda t: abs(t - tp))
    lin.append({"pico_t": tp, "pico_cm": gg.max(), "cena_t": prox, "defasagem_h": (prox - tp) / pd.Timedelta("1h"),
                "nivel_na_cena_cm": n.get(prox)})
T = pd.DataFrame(lin)
T.to_csv(RAIZ / "pesquisas/igarss2027/resultados/sentinel1_vs_picos.csv", index=False)
print(f"{len(ts)} cenas 2023-01..2026-07; {len(T)} picos >12 m")
print(T.to_string())
print("max nível numa cena:", max(n.get(t, 0) or 0 for t in ts))
