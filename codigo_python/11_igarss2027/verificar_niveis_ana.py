"""Confere a convenção horária de dados/niveis_horarios_2023_2026.csv contra a telemetria bruta da ANA (15 min).

Resultado registrado (Muçum 86510000, 01-05/06/2024): o valor da hora H é a leitura instantânea das H:00
(hora local, BRT) — 83 de 83 horas idênticas; médias horárias (H-1, H] ou [H, H+1) não batem.
Logo, o nível em t não contém nenhuma leitura posterior a t.

Uso: python3 verificar_niveis_ana.py [codigo] [coluna] [inicio dd/mm/aaaa] [fim dd/mm/aaaa]
"""
import re, sys
from pathlib import Path
import pandas as pd, requests

RAIZ = Path(__file__).resolve().parents[2]
cod, col, ini, fim = (sys.argv[1:] + ["86510000", "MUCUM", "01/06/2024", "05/06/2024"][len(sys.argv) - 1:])[:4]
url = f"https://telemetriaws1.ana.gov.br/ServiceANA.asmx/DadosHidrometeorologicos?codEstacao={cod}&dataInicio={ini}&dataFim={fim}"
import time
for i in range(6):  # o webservice da ANA às vezes responde 504
    r = requests.get(url, timeout=120)
    if r.ok:
        break
    time.sleep(10 * (i + 1))
t = r.text
d = pd.DataFrame(re.findall(r"<DataHora>([^<]+)</DataHora>.*?<Nivel>([^<]*)</Nivel>", t, re.S), columns=["t", "n"])
s = pd.to_numeric(d.n, errors="coerce").set_axis(pd.to_datetime(d.t.str.strip())).sort_index()
s = s[~s.index.duplicated()]
print(f"{len(s)} leituras ANA de {s.index.min()} a {s.index.max()}")
f = pd.read_csv(RAIZ / "pesquisas/igarss2027/dados/niveis_horarios_2023_2026.csv", index_col=0, parse_dates=True)[col]
f = f[s.index.min().ceil("h"):s.index.max().floor("h")].dropna()
for nome, v in {"leitura instantânea em H": s.reindex(f.index),
                "média (H-1, H]": s.rolling("60min", closed="right").mean().reindex(f.index),
                "média [H, H+1)": s.resample("1h").mean().reindex(f.index)}.items():
    dd = (v - f).abs()
    print(f"{nome:26s} iguais {int((dd < 0.6).sum())}/{int(dd.notna().sum())}")
