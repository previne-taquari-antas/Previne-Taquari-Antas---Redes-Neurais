#!/usr/bin/env python3
"""Baixa IMERG V07 meia-hora (Final, Late ou Early) recortado na bacia de Muçum
e grava a média areal horária por zona (5 sub-bacias) + média da bacia.

Fonte: NASA GES DISC OPeNDAP (precisa de token Earthdata injetado pelo proxy
ou passado em EARTHDATA_TOKEN). Saída: pesquisas/igarss2027/dados/imerg_<produto>_zonas.csv
(hora em UTC-3/BRT, início da hora, mm/h).

Uso: python baixar_imerg.py --produto final --inicio 2023-01-01 --fim 2026-07-31
"""
import argparse, json, os, sys, time, concurrent.futures as cf
from datetime import datetime, timedelta
from pathlib import Path
import numpy as np, pandas as pd, requests
from shapely.geometry import shape, box

RAIZ = Path(__file__).resolve().parents[2]
SAIDA = RAIZ / "pesquisas/igarss2027/dados"
CACHE = SAIDA / "imerg_cache"
ZONAS = Path(os.environ.get("IGARSS_ZONAS", RAIZ / "assets/data/estudo_bacia_taquari_antas/mucum_twin_subbasin_zones.geojson"))

# grade IMERG 0,1°: lon = -179.95 + 0,1 i ; lat = -89.95 + 0,1 j ; dims (time, lon, lat)
I0, I1, J0, J1 = 1279, 1300, 605, 618
PRODUTOS = {
    "final": ("GPM_3IMERGHH.07", "3B-HHR.MS.MRG.3IMERG", "V07B.HDF5"),
    "late": ("GPM_3IMERGHHL.07", "3B-HHR-L.MS.MRG.3IMERG", "V07B.HDF5"),
    "early": ("GPM_3IMERGHHE.07", "3B-HHR-E.MS.MRG.3IMERG", "V07B.HDF5"),
}
BASE = "https://gpm1.gesdisc.eosdis.nasa.gov/opendap/GPM_L3"


def url(prod, t):
    col, pre, suf = PRODUTOS[prod]
    e = t + timedelta(minutes=29, seconds=59)
    nome = f"{pre}.{t:%Y%m%d}-S{t:%H%M%S}-E{e:%H%M%S}.{t.hour*60+t.minute:04d}.{suf}"
    return f"{BASE}/{col}/{t:%Y}/{t.timetuple().tm_yday:03d}/{nome}.ascii?precipitation[0:0][{I0}:{I1}][{J0}:{J1}]"


def pesos():
    """Fração de cada célula 0,1° dentro de cada zona (matriz zona x lon x lat)."""
    zs = json.load(open(ZONAS))["features"]
    nomes = [z["properties"]["subbasin_id"] for z in zs]
    W = np.zeros((len(zs), I1 - I0 + 1, J1 - J0 + 1))
    for k, z in enumerate(zs):
        g = shape(z["geometry"])
        for a, i in enumerate(range(I0, I1 + 1)):
            lon = -180 + 0.1 * i
            for b, j in enumerate(range(J0, J1 + 1)):
                lat = -90 + 0.1 * j
                c = box(lon, lat, lon + 0.1, lat + 0.1)
                if g.intersects(c):
                    W[k, a, b] = g.intersection(c).area / c.area
    return nomes, W


def parse_ascii(txt):
    vals = []
    for linha in txt.splitlines():
        if linha.startswith("precipitation.precipitation[") or linha.startswith("precipitation["):
            vals.extend(float(x) for x in linha.split(",")[1:])
    a = np.array(vals)
    if a.size != (I1 - I0 + 1) * (J1 - J0 + 1):
        raise ValueError(f"tamanho inesperado {a.size}")
    a = a.reshape(I1 - I0 + 1, J1 - J0 + 1)
    a[a < 0] = np.nan
    return a


def baixar(sess, prod, t):
    f = CACHE / prod / f"{t:%Y%m%d%H%M}.npy"
    if f.exists():
        return t, np.load(f)
    for tent in range(12):
        try:
            r = sess.get(url(prod, t), timeout=60)
            if r.status_code == 404:
                return t, None
            r.raise_for_status()
            a = parse_ascii(r.text)
            f.parent.mkdir(parents=True, exist_ok=True)
            np.save(f, a)
            return t, a
        except Exception as e:  # noqa
            err = e
            time.sleep(min(60, 3 * (tent + 1)))
    print("falhou", t, err, file=sys.stderr)
    return t, None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--produto", default="final", choices=PRODUTOS)
    ap.add_argument("--inicio", default="2023-01-01")
    ap.add_argument("--fim", default="2026-07-31")
    ap.add_argument("--threads", type=int, default=16)
    ap.add_argument("--passo", type=int, default=30, help="minutos entre meias-horas baixadas (60 = uma por hora, a 1a meia-hora)")
    ap.add_argument("--sufixo", default="", help="sufixo do CSV de saída (ex.: _p30)")
    a = ap.parse_args()
    nomes, W = pesos()
    sess = requests.Session()
    tok = os.environ.get("EARTHDATA_TOKEN")
    if tok:
        sess.headers["Authorization"] = f"Bearer {tok}"
    # horários UTC
    ts = pd.date_range(pd.Timestamp(a.inicio) + pd.Timedelta(hours=3), pd.Timestamp(a.fim) + pd.Timedelta(hours=27), freq=f"{a.passo}min", inclusive="left")
    lin = {}
    with cf.ThreadPoolExecutor(a.threads) as ex:
        for n, (t, arr) in enumerate(ex.map(lambda t: baixar(sess, a.produto, t.to_pydatetime()), ts)):
            if arr is not None:
                z = [np.nansum(W[k] * arr) / np.sum(W[k] * ~np.isnan(arr)) for k in range(len(nomes))]
                lin[t] = z
            if n % 2000 == 0:
                print(a.produto, n, len(ts), t, flush=True)
    df = pd.DataFrame.from_dict(lin, orient="index", columns=nomes).sort_index()
    area = W.sum(axis=(1, 2))
    df["BACIA"] = (df[nomes] * area).sum(axis=1, min_count=len(nomes)) / area.sum()
    df.index = pd.to_datetime(df.index) - pd.Timedelta(hours=3)  # UTC -> BRT
    # mm/h médio das meias-horas disponíveis na hora = mm na hora
    # (com --passo 60 a taxa da 1a meia-hora representa a hora inteira)
    hor = df.resample("1h").mean()
    hor.index.name = "hora_brt"
    out = SAIDA / f"imerg_{a.produto}_zonas{a.sufixo}.csv"
    hor.round(3).to_csv(out)
    print("gravado", out, hor.shape, "faltando", int(hor["BACIA"].isna().sum()))


if __name__ == "__main__":
    main()
