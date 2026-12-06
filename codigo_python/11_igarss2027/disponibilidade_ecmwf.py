"""Horário real de publicação de cada rodada do ECMWF IFS no espelho de dados abertos usado (Google Cloud).

Para cada rodada em dados/ecmwf_tp_zonas.csv, lê o Last-Modified (HEAD) do arquivo GRIB do maior passo usado
(42 h; se não houver, o maior passo disponível) — os passos são publicados em ordem, então esse é o último a sair.
Saída: dados/ecmwf_publicacao.csv (base UTC, publicado UTC, atraso_h). O experimento só usa uma rodada a partir
desse horário (ver experimento.chuva_ecmwf), em vez de uma latência fixa.
"""
import time
from concurrent.futures import ThreadPoolExecutor
from email.utils import parsedate_to_datetime
from pathlib import Path

import pandas as pd
import requests

RAIZ = Path(__file__).resolve().parents[2]
DADOS = RAIZ / "pesquisas/igarss2027/dados"
G = "https://storage.googleapis.com/ecmwf-open-data"
S = requests.Session()


def url(base, p, res):
    st = "oper" if base.hour in (0, 12) else "scda"
    return f"{G}/{base:%Y%m%d}/{base:%H}z/{res}/{st}/{base:%Y%m%d%H}0000-{p}h-{st}-fc.grib2"


def publicado(arg):
    base, passos = arg
    for p in sorted(passos, reverse=True):
        for res in ("ifs/0p25", "0p25", "ifs/0p4-beta", "0p4-beta"):
            for i in range(5):
                try:
                    r = S.head(url(base, p, res), timeout=60)
                    break
                except requests.RequestException:
                    time.sleep(2 ** i)
            else:
                continue
            if r.status_code == 200 and "Last-Modified" in r.headers:
                return base, parsedate_to_datetime(r.headers["Last-Modified"]).replace(tzinfo=None), p
    return base, pd.NaT, None


def main():
    T = pd.read_csv(DADOS / "ecmwf_tp_zonas.csv", parse_dates=["base"])
    T = T[T.base >= "2023-07-12"]
    tarefas = [(b, set(g.passo_h)) for b, g in T.groupby("base")]
    with ThreadPoolExecutor(16) as ex:
        res = list(ex.map(publicado, tarefas))
    P = pd.DataFrame(res, columns=["base", "publicado", "passo_conferido"]).sort_values("base")
    P["atraso_h"] = (P.publicado - P.base) / pd.Timedelta(hours=1)
    P.to_csv(DADOS / "ecmwf_publicacao.csv", index=False)
    print(P.atraso_h.describe(percentiles=[.5, .9, .95, .99]).round(2).to_string())
    print("sem horário:", P.publicado.isna().sum())


if __name__ == "__main__":
    main()
