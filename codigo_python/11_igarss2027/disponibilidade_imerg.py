"""Horário em que cada meia-hora do IMERG Early V07B ficou disponível no GES DISC (data/hora da listagem do diretório
diário, UTC, resolução de minuto). É o momento a partir do qual um sistema operacional poderia baixá-la.

Saída: dados/imerg_early_disponivel.csv (inicio_utc da meia-hora, disponivel_utc, atraso_h após o fim da meia-hora).
Arquivos postados muito depois (> 48 h: reprocessamento retrospectivo, antes de jun/2024) são marcados como retro;
o experimento sorteia para eles um atraso da distribuição observada em tempo real (ver experimento.early_asof).

Uso: python3 disponibilidade_imerg.py [--ini 2023-01-01] [--fim 2025-10-01] [--threads 8]
"""
import argparse, re, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pandas as pd
import requests

RAIZ = Path(__file__).resolve().parents[2]
SAIDA = RAIZ / "pesquisas/igarss2027/dados/imerg_early_disponivel.csv"
S = requests.Session()
RE = re.compile(r'>3B-HHR-E\.MS\.MRG\.3IMERG\.(\d{8})-S(\d{6})-E\d{6}\.\d{4}\.V07B\.HDF5</a></td><td align="right">(\d{4}-\d{2}-\d{2} \d{2}:\d{2})')


def dia(d):
    u = f"https://gpm1.gesdisc.eosdis.nasa.gov/data/GPM_L3/GPM_3IMERGHHE.07/{d:%Y}/{d.dayofyear:03d}/"
    for k in range(6):
        try:
            r = S.get(u, timeout=120)
            if r.ok:
                return [(pd.Timestamp(a + b), pd.Timestamp(c)) for a, b, c in RE.findall(r.text)]
        except requests.RequestException:
            pass
        time.sleep(2 ** k)
    raise RuntimeError(f"falhou {u}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ini", default="2023-01-01")
    ap.add_argument("--fim", default="2025-10-01")
    ap.add_argument("--threads", type=int, default=8)
    a = ap.parse_args()
    dias = pd.date_range(a.ini, a.fim, freq="D", inclusive="left")
    with ThreadPoolExecutor(a.threads) as ex:
        linhas = [x for lst in ex.map(dia, dias) for x in lst]
    T = pd.DataFrame(linhas, columns=["inicio_utc", "disponivel_utc"]).drop_duplicates("inicio_utc").sort_values("inicio_utc")
    T["atraso_h"] = (T.disponivel_utc - T.inicio_utc - pd.Timedelta(minutes=30)) / pd.Timedelta(hours=1)
    T["retro"] = T.atraso_h > 48
    T.to_csv(SAIDA, index=False)
    esperado = len(dias) * 48
    print(f"{len(T)} de {esperado} meias-horas; retro {T.retro.sum()} (última retro: {T[T.retro].inicio_utc.max()})")
    print(T[~T.retro].atraso_h.describe(percentiles=[.5, .9, .95, .99]).round(2).to_string())


if __name__ == "__main__":
    main()
