"""Baixa a chuva prevista (tp, acumulada desde o início da rodada) do ECMWF IFS HRES, dados abertos,
para as zonas do Taquari-Antas (zonas_v5.geojson + bacia inteira).

Fonte: dados abertos do ECMWF no Google Cloud (bucket ecmwf-open-data, desde 12/07/2023) e, como reserva,
no AWS S3 (bucket ecmwf-forecasts, desde 18/01/2023). Rodadas 00/12 UTC (stream oper) e 06/18 UTC (stream scda), passos 3..36 h de 3 em 3 h.
Só o campo tp é baixado, por requisição de faixa de bytes (~0,3 MB por passo).

Saída: dados/ecmwf_tp_zonas.csv com colunas base (início da rodada, UTC), passo_h e uma coluna por zona
(mm acumulados de 0 até passo_h, média sobre a grade de 0,05° de cada zona).
Cache por rodada em dados/ecmwf_cache/ (fora do git).

Uso: python3 baixar_ecmwf.py [--ini 2023-07-12] [--fim 2025-10-01] [--threads 8]
"""
import argparse, json, time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import numpy as np
import pandas as pd
import requests

RAIZ = Path(__file__).resolve().parents[2]
DADOS = RAIZ / "pesquisas/igarss2027/dados"
CACHE = DADOS / "ecmwf_cache"
G = "https://storage.googleapis.com/ecmwf-open-data"
S3 = "https://ecmwf-forecasts.s3.eu-central-1.amazonaws.com"  # mesmo arquivo, desde 18/01/2023 (reserva)
PASSOS = list(range(3, 37, 3))
S = requests.Session()


def pontos_zonas():
    from shapely.geometry import shape, Point
    zs = json.load(open(DADOS / "zonas_v5.geojson"))["features"]
    nomes = [z["properties"]["subbasin_id"] for z in zs]
    pts, zona = [], []
    for k, z in enumerate(zs):
        geo = shape(z["geometry"]); x0, y0, x1, y1 = geo.bounds
        for lon in np.arange(x0, x1, 0.05) + 0.025:
            for lat in np.arange(y0, y1, 0.05) + 0.025:
                if geo.contains(Point(lon, lat)):
                    pts.append((lon, lat)); zona.append(k)
    return nomes, np.array(pts), np.array(zona)


NOMES, PTS, ZONA = pontos_zonas()


def get(url, **kw):
    for i in range(6):
        try:
            r = S.get(url, timeout=60, **kw)
            if r.status_code in (200, 206):
                return r
            if r.status_code in (403, 404):
                return None
        except requests.RequestException:
            pass
        time.sleep(2 ** i)
    raise RuntimeError(f"falhou: {url}")


def prefixos(base):
    d, h = base.strftime("%Y%m%d"), base.strftime("%H")
    st = "oper" if h in ("00", "12") else "scda"
    for raiz in (G, S3):
        for res in ("ifs/0p25", "0p25", "ifs/0p4-beta", "0p4-beta"):
            yield f"{raiz}/{d}/{h}z/{res}/{st}/{base:%Y%m%d%H}0000-{{p}}h-{st}-fc"


def decodificar(msg):
    import eccodes
    gid = eccodes.codes_new_from_message(msg)
    try:
        nlon, nlat = eccodes.codes_get(gid, "Ni"), eccodes.codes_get(gid, "Nj")
        lat0, lon0 = eccodes.codes_get(gid, "latitudeOfFirstGridPointInDegrees"), eccodes.codes_get(gid, "longitudeOfFirstGridPointInDegrees")
        dlat, dlon = eccodes.codes_get(gid, "jDirectionIncrementInDegrees"), eccodes.codes_get(gid, "iDirectionIncrementInDegrees")
        v = eccodes.codes_get_values(gid).reshape(nlat, nlon)
    finally:
        eccodes.codes_release(gid)
    # grade regular: lat decrescente a partir de lat0, lon crescente a partir de lon0 (-180 ou 0)
    i = np.rint((lat0 - PTS[:, 1]) / dlat).astype(int)
    j = np.rint(((PTS[:, 0] - lon0) % 360) / dlon).astype(int) % nlon
    campo = v[i, j] * 1000.0  # m -> mm
    out = {n: float(campo[ZONA == k].mean()) for k, n in enumerate(NOMES)}
    out["BACIA"] = float(campo.mean())
    return out


def rodada(base):
    arq = CACHE / f"{base:%Y%m%d%H}.csv"
    if arq.exists():
        return arq
    for pref in prefixos(base):
        r = get(pref.format(p=PASSOS[0]) + ".index")
        if r is not None:
            break
    else:
        pd.DataFrame().to_csv(arq.with_suffix(".vazio"))
        return None
    linhas = []
    for p in PASSOS:
        ri = get(pref.format(p=p) + ".index")
        if ri is None:
            continue
        idx = [json.loads(l) for l in ri.text.splitlines() if l.strip().startswith("{")]
        tp = [e for e in idx if e.get("param") == "tp"]
        if not tp:
            continue
        o, n = tp[0]["_offset"], tp[0]["_length"]
        rg = get(pref.format(p=p) + ".grib2", headers={"Range": f"bytes={o}-{o + n - 1}"})
        if rg is None:
            continue
        linhas.append({"base": base, "passo_h": p, **decodificar(rg.content)})
    if not linhas:
        pd.DataFrame().to_csv(arq.with_suffix(".vazio"))
        return None
    pd.DataFrame(linhas).to_csv(arq, index=False)
    return arq


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ini", default="2023-01-18")
    ap.add_argument("--fim", default="2025-10-01")
    ap.add_argument("--threads", type=int, default=8)
    a = ap.parse_args()
    CACHE.mkdir(exist_ok=True)
    bases = pd.date_range(a.ini, a.fim, freq="6h")
    bases = [b for b in bases if not (CACHE / f"{b:%Y%m%d%H}.csv").exists() and not (CACHE / f"{b:%Y%m%d%H}.vazio").exists()]
    print(f"{len(bases)} rodadas a baixar", flush=True)
    feitos = 0
    with ThreadPoolExecutor(a.threads) as ex:
        fut = {ex.submit(rodada, b): b for b in bases}
        for f in as_completed(fut):
            feitos += 1
            try:
                f.result()
            except Exception as e:
                print("erro", fut[f], e, flush=True)
            if feitos % 100 == 0:
                print(feitos, flush=True)
    partes = [pd.read_csv(f, parse_dates=["base"]) for f in sorted(CACHE.glob("*.csv")) if f.stat().st_size > 10]
    T = pd.concat(partes).sort_values(["base", "passo_h"])
    T.to_csv(DADOS / "ecmwf_tp_zonas.csv", index=False, float_format="%.3f")
    print("rodadas com dado:", T.base.nunique(), "linhas:", len(T))


if __name__ == "__main__":
    main()
