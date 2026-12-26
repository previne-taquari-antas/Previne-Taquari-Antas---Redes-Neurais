#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ROBO — previsoes antigas de chuva (GEFS) para a bacia Taquari-Antas.

Pergunta da pesquisa: quanto do aviso "vai inundar ou nao" em Muçum se
mantem quando a chuva futura vem de uma PREVISAO real, e nao da chuva
observada (o teto medido em 07/12/2026)?

Fontes (publicas, sem credencial, no S3 da AWS):
  reforecast   GEFSv12 reprocessado, 2000-2019, rodada 00 UTC, membros c00 e
               p01-p04 (s3://noaa-gefs-retrospective/GEFSv12/reforecast/...).
  operacional  GEFS v12 operacional, desde 23/09/2020, rodada 00 UTC, mesmos
               5 membros, so as mensagens APCP (leitura parcial pelo .idx)
               (s3://noaa-gefs-pds/gefs.AAAAMMDD/00/atmos/pgrb2ap5/...).
  ecmwf        ECMWF IFS deterministico, dados abertos, desde 2023, rodada
               00 UTC, so as mensagens tp (leitura parcial pelo .index), membro
               "ecmwf_hres" (s3://ecmwf-forecasts/AAAAMMDD/00z/...).

Quais rodadas: so as que importam para o estudo, para nao baixar terabytes.
Para cada episodio de chuva forte de assets/data/historico_bacia/episodios_chuva.csv
(fonte ANA, com e sem cheia), as rodadas de 3 dias antes do inicio ate o dia
de chuva maxima.

Saida: assets/data/historico_bacia/previsoes/gefs_chuva_bacia.csv.gz
  rodada_utc, fonte, membro, dia_local, antecedencia_dias, chuva_mm
  - chuva_mm = media da chuva prevista nos pontos de grade dentro da bacia
    (mascara G040), no dia LOCAL (00-24 h, UTC-3).
  - A rodada 00 UTC do dia U sai as 21 h locais de U-1: antecedencia 1 = dia
    local U (passos 3-27 h), antecedencia 2 = dia U+1 (27-51 h), etc.
  - Dia sem todos os passos de 3 h fica vazio (nunca zero).

Primeiro passo de cada rodada: listar o S3 para uma data de cada fonte e
gravar em previsoes/descoberta_s3.json (o layout dos buckets e conferido em
vez de suposto). Pesquisa apenas; nao e dado oficial.

Uso:
  python -B scripts/historico_bacia/baixar_previsoes_antigas.py --orcamento-min 300
  python -B scripts/historico_bacia/baixar_previsoes_antigas.py --so-descobrir
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import gzip
import io
import json
import math
import os
import re
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
BASE = RAIZ / "assets/data/historico_bacia"
SAIDA = BASE / "previsoes"
ARQ = SAIDA / "gefs_chuva_bacia.csv.gz"
MANIFESTO = SAIDA / "manifesto_previsoes.json"
MASCARA = RAIZ / "assets/data/hec_hms_g040_full_basin/g040_basin_mask.geojson"
EPISODIOS = BASE / "episodios_chuva.csv"

BUCKET_REFC = "https://noaa-gefs-retrospective.s3.amazonaws.com"
BUCKET_OPER = "https://noaa-gefs-pds.s3.amazonaws.com"
BUCKET_ECMWF = "https://ecmwf-forecasts.s3.eu-central-1.amazonaws.com"
# ECMWF dados abertos (IFS deterministico, rodada 00 UTC): sem credencial,
# desde o inicio de 2023. Layouts: AAAAMMDD/00z/ifs/0p25/oper/ (atual) e
# AAAAMMDD/00z/0p4-beta/oper/ (inicio). tp acumulado desde 0 h, em metros.
INICIO_ECMWF = dt.date(2023, 1, 1)
# Dias locais que cada fonte consegue fechar (ECMWF: 6-7 dependem de 147/171 h,
# que o IFS nao publica). Rodada com menos que isso e refeita, ate 3 tentativas.
DIAS_ESPERADOS = {"reforecast": 7, "operacional": 7, "ecmwf": 5}
MAX_TENTATIVAS = 3
MEMBROS = ["c00", "p01", "p02", "p03", "p04"]
DIAS_ANTEC = 7                 # dias locais 1..7 (passos ate 171 h)
INICIO_REFC = dt.date(2000, 1, 1)   # o reprocessamento GEFSv12 cobre 2000-2019
FIM_REFC = dt.date(2019, 12, 31)
INICIO_OPER = dt.date(2020, 9, 24)   # GEFS v12 operacional (mudou em 23/09/2020)
UA = {"User-Agent": "PREVINE-previsoes-antigas/1.0 (pesquisa IPH/UFRGS)"}
COLUNAS = ["rodada_utc", "fonte", "membro", "dia_local", "antecedencia_dias", "chuva_mm"]


# ------------------------------------------------------------------ rede
def http(url: str, faixa: tuple | None = None, timeout: int = 120, tentativas: int = 4) -> bytes:
    ultimo = None
    for k in range(1, tentativas + 1):
        try:
            h = dict(UA)
            if faixa:
                h["Range"] = f"bytes={faixa[0]}-{faixa[1] if faixa[1] is not None else ''}"
            with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                raise
            ultimo = e
            print(f"  HTTP {e.code} (tentativa {k}); {url[:120]}", flush=True)
            time.sleep(5 * k)
        except Exception as e:
            ultimo = e
            time.sleep(5 * k)
    raise ultimo


def listar_s3(bucket: str, prefixo: str, delim: str = "/") -> dict:
    q = urllib.parse.urlencode({"list-type": "2", "prefix": prefixo, "delimiter": delim})
    raiz = ET.fromstring(http(f"{bucket}/?{q}", timeout=60))
    ns = raiz.tag.split("}")[0] + "}" if raiz.tag.startswith("{") else ""
    return {
        "prefixos": [p.findtext(f"{ns}Prefix") for p in raiz.iter(f"{ns}CommonPrefixes")],
        "chaves": [{"key": c.findtext(f"{ns}Key"), "size": int(c.findtext(f"{ns}Size") or 0)}
                   for c in raiz.iter(f"{ns}Contents")],
    }


def url_obj(bucket: str, chave: str) -> str:
    return f"{bucket}/{urllib.parse.quote(chave, safe='/')}"


# --------------------------------------------------------- mascara da bacia
def anel_mascara() -> list:
    g = json.loads(MASCARA.read_text(encoding="utf-8"))["features"][0]["geometry"]
    return g["coordinates"][0] if g["type"] == "Polygon" else max((p[0] for p in g["coordinates"]), key=len)


def dentro(lon: float, lat: float, anel: list) -> bool:
    ok = False
    for (x0, y0), (x1, y1) in zip(anel, anel[1:] + anel[:1]):
        if (y0 > lat) != (y1 > lat) and lon < x0 + (lat - y0) * (x1 - x0) / (y1 - y0):
            ok = not ok
    return ok


# ---------------------------------------------- precipitacao por dia local
def chuva_diaria(mensagens: list, dias: int = DIAS_ANTEC) -> dict:
    """mensagens: [(passo_ini_h, passo_fim_h, media_bacia_mm)] de APCP acumulado.
    Monta as diferencas de acumulado conhecidas: cada mensagem (a,b) da a chuva
    entre a e b; duas mensagens com o mesmo inicio (a,b) e (a,c), b<c, dao a
    chuva entre b e c (padrao 0-3/0-6 h do GEFS). Cada dia local, de
    3+24(k-1) h a 3+24k h (00 UTC = 21 h local da vespera), e montado POR SI,
    encadeando trechos dentro do proprio dia: uma lacuna num dia nao apaga os
    outros. Dia sem cadeia completa fica de fora (vazio, nunca zero)."""
    arestas: dict = {}
    validas = [(a, b, v) for a, b, v in mensagens if v is not None and not math.isnan(v) and b > a]
    for a, b, v in validas:
        arestas.setdefault(a, {})[b] = max(v, 0.0)
    for a, b, v in validas:
        for a2, c, w in validas:
            if a2 == a and c > b and c not in arestas.get(b, {}):
                arestas.setdefault(b, {})[c] = max(w - v, 0.0)

    def caminho(i: int, f: int):
        melhor = {i: 0.0}
        for x in sorted(set([i] + [n for n in arestas if i <= n < f])):
            if x not in melhor:
                continue
            for y, v in arestas.get(x, {}).items():
                if y <= f and y not in melhor:
                    melhor[y] = melhor[x] + v
        return melhor.get(f)

    out = {}
    for k in range(1, dias + 1):
        tot = caminho(3 + 24 * (k - 1), 3 + 24 * k)
        if tot is not None:
            out[k] = round(tot, 2)
    return out


def ler_grib(caminho: str, anel: list, cache: dict) -> list:
    """Le APCP de um GRIB2 (eccodes) e devolve [(passo_ini, passo_fim, media_bacia)].
    O indice dos pontos dentro da bacia e calculado uma vez por grade."""
    import eccodes
    out = []
    with open(caminho, "rb") as fh:
        while True:
            gid = eccodes.codes_grib_new_from_file(fh)
            if gid is None:
                break
            try:
                nome = eccodes.codes_get(gid, "shortName")
                if nome not in ("tp", "apcp", "unknown") and eccodes.codes_get(gid, "parameterName") != "Total precipitation":
                    continue
                a = int(eccodes.codes_get(gid, "startStep"))
                b = int(eccodes.codes_get(gid, "endStep"))
                chave = (eccodes.codes_get(gid, "Ni"), eccodes.codes_get(gid, "Nj"),
                         eccodes.codes_get(gid, "latitudeOfFirstGridPointInDegrees"),
                         eccodes.codes_get(gid, "longitudeOfFirstGridPointInDegrees"))
                if chave not in cache:
                    lats = eccodes.codes_get_array(gid, "latitudes")
                    lons = eccodes.codes_get_array(gid, "longitudes")
                    idx = [i for i, (la, lo) in enumerate(zip(lats, lons))
                           if -30.3 < la < -27.8 and -53.0 < (lo - 360 if lo > 180 else lo) < -49.5
                           and dentro(lo - 360 if lo > 180 else lo, la, anel)]
                    cache[chave] = idx
                    print(f"  grade {chave[:2]}: {len(idx)} pontos dentro da bacia", flush=True)
                idx = cache[chave]
                if not idx:
                    continue
                vals = eccodes.codes_get_values(gid)
                miss = eccodes.codes_get(gid, "missingValue")
                try:
                    fator = 1000.0 if eccodes.codes_get(gid, "units") == "m" else 1.0   # ECMWF tp em metros
                except Exception:
                    fator = 1.0
                v = [vals[i] * fator for i in idx if vals[i] != miss]
                out.append((a, b, sum(v) / len(v) if len(v) >= 0.9 * len(idx) else float("nan")))
            finally:
                eccodes.codes_release(gid)
    return out


# ------------------------------------------------------------ cada fonte
def baixar_reforecast(data: dt.date, membro: str, anel, cache) -> dict:
    ini = data.strftime("%Y%m%d00")
    base = f"GEFSv12/reforecast/{data.year}/{ini}/{membro}/"
    lst = listar_s3(BUCKET_REFC, base, delim="")
    cand = [c for c in lst["chaves"] if re.search(r"apcp_sfc_.*\.grib2$", c["key"])
            and "Days:1-10" in c["key"]] or \
           [c for c in lst["chaves"] if re.search(r"apcp_sfc_.*\.grib2$", c["key"])]
    if not cand:
        raise FileNotFoundError(f"sem apcp_sfc em {base} ({len(lst['chaves'])} chaves)")
    with tempfile.NamedTemporaryFile(suffix=".grib2", delete=False) as t:
        t.write(http(url_obj(BUCKET_REFC, cand[0]["key"]), timeout=600))
        nome = t.name
    try:
        return chuva_diaria(ler_grib(nome, anel, cache))
    finally:
        os.unlink(nome)


def faixas_apcp(idx_txt: str, max_passo: int) -> list:
    """Linhas APCP do .idx (formato wgrib2) -> [(byte_ini, byte_fim)]."""
    linhas = [l.split(":") for l in idx_txt.strip().splitlines() if l.strip()]
    out = []
    for i, p in enumerate(linhas):
        if len(p) > 4 and p[3] == "APCP":
            m = re.match(r"(\d+)-(\d+) hour acc", p[5]) if len(p) > 5 else None
            if m and int(m.group(2)) > max_passo:
                continue
            ini = int(p[1])
            fim = int(linhas[i + 1][1]) - 1 if i + 1 < len(linhas) else None
            out.append((ini, fim))
    return out


def baixar_operacional(data: dt.date, membro: str, anel, cache) -> dict:
    pref = "gec00" if membro == "c00" else f"gep{membro[1:]}"
    max_passo = 3 + 24 * DIAS_ANTEC
    with tempfile.NamedTemporaryFile(suffix=".grib2", delete=False) as t:
        for passo in range(3, max_passo + 1, 3):
            chave = f"gefs.{data:%Y%m%d}/00/atmos/pgrb2ap5/{pref}.t00z.pgrb2a.0p50.f{passo:03d}"
            idx = http(url_obj(BUCKET_OPER, chave + ".idx"), timeout=60).decode()
            for fx in faixas_apcp(idx, max_passo):
                t.write(http(url_obj(BUCKET_OPER, chave), faixa=fx, timeout=120))
        nome = t.name
    try:
        return chuva_diaria(ler_grib(nome, anel, cache))
    finally:
        os.unlink(nome)


def faixas_index_ecmwf(index_txt: str) -> list:
    """Linhas JSON do .index do ECMWF open data -> [(byte_ini, byte_fim)] de tp."""
    out = []
    for linha in index_txt.splitlines():
        linha = linha.strip()
        if not linha:
            continue
        try:
            j = json.loads(linha)
        except json.JSONDecodeError:
            continue
        if j.get("param") == "tp":
            out.append((int(j["_offset"]), int(j["_offset"]) + int(j["_length"]) - 1))
    return out


def passos_ecmwf() -> list:
    """Passos publicados pelo IFS 00 UTC: de 3 em 3 h ate 144 h, depois de 6 em 6 h.
    Como o dia local vai de 3+24(k-1) a 3+24k h, os dias 1-5 (ate 123 h) fecham;
    os dias 6-7 dependem de 147 h e 171 h, que nao existem, e ficam vazios."""
    limite = 3 + 24 * DIAS_ANTEC
    return list(range(3, 145, 3)) + list(range(150, limite + 1, 6))


def baixar_ecmwf(data: dt.date, membro: str, anel, cache) -> dict:
    erros = []
    for layout in ("ifs/0p25/oper", "0p4-beta/oper"):
        n_ok = 0
        try:
            with tempfile.NamedTemporaryFile(suffix=".grib2", delete=False) as t:
                for passo in passos_ecmwf():
                    chave = f"{data:%Y%m%d}/00z/{layout}/{data:%Y%m%d}000000-{passo}h-oper-fc"
                    try:
                        idx = http(url_obj(BUCKET_ECMWF, chave + ".index"), timeout=60).decode()
                    except urllib.error.HTTPError as e:
                        if e.code == 404:      # passo nao publicado: o dia que depende dele fica vazio
                            continue
                        raise
                    for fx in faixas_index_ecmwf(idx):
                        t.write(http(url_obj(BUCKET_ECMWF, chave + ".grib2"), faixa=fx, timeout=120))
                    n_ok += 1
                nome = t.name
        except Exception as e:
            erros.append(f"{layout}: {e}")
            continue
        if n_ok == 0:
            os.unlink(nome)
            erros.append(f"{layout}: nenhum passo encontrado")
            continue
        try:
            return chuva_diaria(ler_grib(nome, anel, cache))
        finally:
            os.unlink(nome)
    raise RuntimeError(" | ".join(erros))


# ---------------------------------------------------------------- rodadas
def rodadas_de_interesse() -> list:
    """Rodadas 00 UTC de (inicio - 3 d) ate (dia de P3 maximo) de cada episodio."""
    datas = set()
    with open(EPISODIOS, encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r.get("fonte_chuva") != "ANA postos":
                continue
            ini = dt.date.fromisoformat(r["inicio"])
            fim = dt.date.fromisoformat(r["dia_p3_max"])
            d = ini - dt.timedelta(days=3)
            while d <= fim:
                if INICIO_REFC <= d <= FIM_REFC or d >= INICIO_OPER:
                    datas.add(d)
                d += dt.timedelta(days=1)
    return sorted(datas)


def descobrir() -> dict:
    out = {"gerado_em_utc": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")}
    for rot, bucket, pref in (
        ("reforecast", BUCKET_REFC, "GEFSv12/reforecast/2011/2011071800/c00/"),
        ("operacional", BUCKET_OPER, "gefs.20240429/00/atmos/pgrb2ap5/gep01.t00z.pgrb2a.0p50.f02"),
        ("ecmwf_2024", BUCKET_ECMWF, "20240429/00z/ifs/0p25/oper/20240429000000-2"),
        ("ecmwf_2023", BUCKET_ECMWF, "20230902/00z/"),
    ):
        try:
            l1 = listar_s3(bucket, pref, delim="")
            out[rot] = {"prefixo": pref, "chaves": l1["chaves"][:40], "n": len(l1["chaves"])}
        except Exception as e:
            out[rot] = {"prefixo": pref, "erro": str(e)[:300]}
        print(f"[descoberta] {rot}: {json.dumps(out[rot], ensure_ascii=False)[:600]}", flush=True)
    SAIDA.mkdir(parents=True, exist_ok=True)
    (SAIDA / "descoberta_s3.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    return out


def ler_saida() -> dict:
    if not ARQ.exists():
        return {}
    with gzip.open(ARQ, "rt", encoding="utf-8", newline="") as f:
        return {(r["rodada_utc"], r["membro"], r["antecedencia_dias"]): r for r in csv.DictReader(f)}


def gravar_saida(linhas: dict) -> None:
    SAIDA.mkdir(parents=True, exist_ok=True)
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=COLUNAS, lineterminator="\n")
    w.writeheader()
    for k in sorted(linhas):
        w.writerow(linhas[k])
    tmp = ARQ.with_suffix(".tmp")
    with open(tmp, "wb") as raw, gzip.GzipFile(fileobj=raw, mode="wb", mtime=0) as gz:
        gz.write(buf.getvalue().encode("utf-8"))
    os.replace(tmp, ARQ)


def main(argv=None) -> int:
    try:
        sys.stdout.reconfigure(line_buffering=True)
    except AttributeError:
        pass
    ap = argparse.ArgumentParser()
    ap.add_argument("--orcamento-min", type=float, default=300)
    ap.add_argument("--so-descobrir", action="store_true")
    a = ap.parse_args(argv)
    fim_orc = time.monotonic() + a.orcamento_min * 60

    descobrir()
    if a.so_descobrir:
        return 0

    man = json.loads(MANIFESTO.read_text(encoding="utf-8")) if MANIFESTO.exists() else {"feitas": {}, "erros": {}}
    linhas = ler_saida()
    anel = anel_mascara()
    cache: dict = {}
    datas = rodadas_de_interesse()
    print(f"rodadas de interesse: {len(datas)} ({sum(d <= FIM_REFC for d in datas)} reforecast, "
          f"{sum(d >= INICIO_OPER for d in datas)} operacional)")
    tarefas = [(d, "reforecast" if d <= FIM_REFC else "operacional", m) for d in datas for m in MEMBROS]
    tarefas += [(d, "ecmwf", "ecmwf_hres") for d in datas if d >= INICIO_ECMWF]
    funcoes = {"reforecast": baixar_reforecast, "operacional": baixar_operacional, "ecmwf": baixar_ecmwf}
    print(f"tarefas: {len(tarefas)} (ECMWF: {sum(t[1] == 'ecmwf' for t in tarefas)})")
    novas = 0
    erros_seguidos = {f: 0 for f in funcoes}
    parada = set()
    for d, fonte, m in tarefas:
        chave = f"{d.isoformat()}|{m}"
        if chave in man["feitas"] or fonte in parada:
            continue
        if time.monotonic() >= fim_orc:
            print("orcamento de tempo esgotado; continua na proxima rodada")
            break
        try:
            dias = funcoes[fonte](d, m, anel, cache)
            erros_seguidos[fonte] = 0
        except Exception as e:
            man["erros"][chave] = str(e)[:300]
            erros_seguidos[fonte] += 1
            print(f"[{fonte}] {d} {m}: ERRO {e}")
            if erros_seguidos[fonte] >= 15:
                print(f"15 erros seguidos em {fonte}: layout do S3 mudou? ver descoberta_s3.json; segue com as outras fontes")
                parada.add(fonte)
            continue
        if not dias:
            man["erros"][chave] = "nenhum dia local completo"
            continue
        for k, mm in dias.items():
            linhas[(f"{d.isoformat()}T00Z", m, str(k))] = {
                "rodada_utc": f"{d.isoformat()}T00Z", "fonte": fonte, "membro": m,
                "dia_local": (d + dt.timedelta(days=k - 1)).isoformat(),
                "antecedencia_dias": k, "chuva_mm": mm}
        esperados = DIAS_ESPERADOS[fonte]
        tent = man.setdefault("tentativas", {})
        tent[chave] = tent.get(chave, 0) + 1
        if len(dias) >= esperados or tent[chave] >= MAX_TENTATIVAS:
            # completa, ou incompleta de forma persistente na fonte: nao insiste mais
            man["feitas"][chave] = len(dias)
            man.setdefault("parciais", {}).pop(chave, None)
            if len(dias) < esperados:
                man.setdefault("parciais", {})[chave] = f"{len(dias)}/{esperados} dias apos {tent[chave]} tentativas"
        else:
            man.setdefault("parciais", {})[chave] = f"{len(dias)}/{esperados} dias; tenta de novo na proxima rodada"
        man["erros"].pop(chave, None)
        novas += 1
        print(f"[{fonte}] {d} {m}: {dias}")
        if novas % 25 == 0:
            gravar_saida(linhas)
            MANIFESTO.write_text(json.dumps(man, ensure_ascii=False, indent=1, sort_keys=True), encoding="utf-8")
    gravar_saida(linhas) if linhas else None
    man.update({"research_only": True, "rodadas_de_interesse": len(datas),
                "gerado_em_utc": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")})
    MANIFESTO.write_text(json.dumps(man, ensure_ascii=False, indent=1, sort_keys=True), encoding="utf-8")
    print(f"novas: {novas}; feitas: {len(man['feitas'])}; erros: {len(man['erros'])}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
