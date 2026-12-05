#!/usr/bin/env python3
"""IGARSS 2027 v5 - baixa a chuva telemétrica (ANA/SGB DadosHidrometeorologicos) de todos os postos
dentro da bacia de Muçum (86510000) que transmitem chuva, mês a mês, 2023-01 a 2025-10.

Cache bruto: pesquisas/igarss2027/dados/ana_cache/<codigo>_<AAAAMM>.csv (DataHora local, Chuva mm).
Saída: pesquisas/igarss2027/dados/ana_postos.csv (código, nome, lon, lat).
Re-executável: meses já baixados são pulados.
"""
import json, re, time, urllib.request, concurrent.futures as cf
from pathlib import Path
import pandas as pd
from shapely.geometry import shape, Point
from shapely.ops import unary_union

RAIZ = Path(__file__).resolve().parents[2]
EST = RAIZ / "assets/data/estudo_bacia_taquari_antas"
SAIDA = RAIZ / "pesquisas/igarss2027/dados"
CACHE = SAIDA / "ana_cache"
URL = "https://telemetriaws1.ana.gov.br/ServiceANA.asmx/DadosHidrometeorologicos?codEstacao={c}&dataInicio={i}&dataFim={f}"
RE = re.compile(r"<DataHora>([^<]+)</DataHora>.*?<Chuva>([^<]*)</Chuva>", re.S)


def postos():
    bacia = unary_union([shape(x["geometry"]) for x in json.load(open(RAIZ / "assets/data/hec_hms_spatialized_mucum/watershed_86510000_srtm.geojson"))["features"]])
    out = {}
    for arq in ("pluviometria_g040.geojson", "postos_g040.geojson"):
        for x in json.load(open(EST / arq))["features"]:
            p = x["properties"]; lon, lat = x["geometry"]["coordinates"][:2]
            if str(p.get("rede") or "ANA").upper() == "ANA" and bacia.covers(Point(lon, lat)):
                out[str(p["codigo"])] = (p.get("nome"), lon, lat)
    return out


def get(url):
    for k in range(6):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "previne-igarss/1.0"}), timeout=120).read().decode("utf-8", "replace")
        except Exception:
            time.sleep(5 * (k + 1))
    return None


def mes(c, m):
    f = CACHE / f"{c}_{m:%Y%m}.csv"
    if f.exists():
        return
    fim = (m + pd.offsets.MonthEnd(0))
    txt = get(URL.format(c=c, i=f"{m:%d/%m/%Y}", f=f"{fim:%d/%m/%Y}"))
    if txt is None:
        return
    rows = [(d.strip(), v.strip()) for d, v in RE.findall(txt)]
    pd.DataFrame(rows, columns=["DataHora", "Chuva"]).to_csv(f, index=False)


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    P = postos()
    # sonda: só segue com postos que têm algum valor de chuva em 2024-06
    def tem_chuva(c):
        t = get(URL.format(c=c, i="01/06/2024", f="30/06/2024")) or ""
        t2 = get(URL.format(c=c, i="01/06/2025", f="30/06/2025")) or ""
        return c, len(re.findall(r"<Chuva>[0-9.]+</Chuva>", t + t2))
    with cf.ThreadPoolExecutor(4) as ex:
        ok = [c for c, n in ex.map(tem_chuva, P) if n > 100]
    pd.DataFrame([(c, *P[c]) for c in ok], columns=["codigo", "nome", "lon", "lat"]).to_csv(SAIDA / "ana_postos.csv", index=False)
    print(len(P), "postos ANA na bacia;", len(ok), "com chuva telemétrica", flush=True)
    meses = pd.date_range("2023-01-01", "2025-10-01", freq="MS")
    tarefas = [(c, m) for c in ok for m in meses]
    with cf.ThreadPoolExecutor(4) as ex:
        for i, _ in enumerate(ex.map(lambda a: mes(*a), tarefas)):
            if i % 200 == 0:
                print(i, "/", len(tarefas), flush=True)
    print("fim", flush=True)


if __name__ == "__main__":
    main()
