#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Catalogo objetivo de cheias + episodios de chuva forte (com e sem cheia).

Le o que o robo baixar_historico_bacia.py publicou em assets/data/historico_bacia/
e gera, para a pesquisa "vai inundar ou nao":

  catalogo_cheias.csv     picos independentes de cota diaria acima de limiares
                          (Santa Tereza 10/13/15 m; Muçum 18 m; Encantado; Estrela)
  episodios_chuva.csv     todo episodio com chuva de 3 dias na bacia >= 80 mm,
                          rotulado com o maior nivel nos 0-5 dias seguintes
                          -> inclui os CASOS NEGATIVOS (chuva forte sem cheia)
  catalogo_resumo.json    contagens, cobertura e avisos

Definicoes (todas explicitas, para revisao):
  - Chuva da bacia (ANA): media diaria dos postos com dado naquele dia; dia com
    menos de MIN_POSTOS postos validos fica vazio (nunca zero).
  - Chuva da bacia (ERA5-Land): media das 32 sub-bacias ponderada pela area.
  - Antecedente: soma de 5 a 35 dias antes do inicio do episodio; API diario
    k=0,90; umidade do solo ERA5-Land (0-7 e 28-100 cm) no dia anterior.
  - Picos: maximo local da cota diaria acima do limiar, separados por >= 7 dias.
    AVISO: cota diaria convencional da ANA e a media das leituras de 7 h e 17 h;
    subestima o pico instantaneo. Serve para ROTULAR eventos, nao para medir pico.

Uso:  python -B scripts/historico_bacia/catalogo_cheias.py [--base assets/data/historico_bacia]
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd

RAIZ = Path(__file__).resolve().parents[2]
SUBBACIAS_GEOJSON = RAIZ / "assets/data/hec_hms_g040_full_basin/full_basin_subbasins.geojson"
MIN_COBERTURA_RESPOSTA = 0.8
ESTACOES = {  # codigo: (nome, limiares de cota em cm)
    "86472600": ("Santa Tereza", [1000, 1300, 1500]),
    "86510000": ("Muçum", [1800]),
    "86720000": ("Encantado", []),
    "86879300": ("Estrela", []),
}
MIN_POSTOS = 5
LIMIAR_EPISODIO_MM = 80.0
SEPARACAO_DIAS = 7
JANELA_RESPOSTA_DIAS = 5


def ler(caminho: Path, col_data: str) -> pd.DataFrame:
    return pd.read_csv(caminho, parse_dates=[col_data]).set_index(col_data).sort_index()


def chuva_bacia_ana(base: Path) -> pd.DataFrame:
    series = {}
    for p in sorted((base / "ana_diario/chuva").glob("*.csv.gz")):
        s = ler(p, "data")["chuva_mm"]
        series[p.name.split(".")[0]] = s[(s >= 0) & (s <= 500)]  # fora da faixa fisica -> descartado
    if not series:
        return pd.DataFrame(columns=["chuva_ana_mm", "n_postos"])
    df = pd.DataFrame(series)
    # calendario diario completo: dia sem nenhum posto aparece como vazio
    df = df.reindex(pd.date_range(df.index.min(), df.index.max(), freq="D"))
    n = df.notna().sum(axis=1)
    media = df.mean(axis=1).where(n >= MIN_POSTOS)
    return pd.DataFrame({"chuva_ana_mm": media, "n_postos": n})


def era5_bacia(base: Path) -> pd.DataFrame:
    man = json.loads((base / "manifesto_latest.json").read_text(encoding="utf-8"))
    partes, pesos = [], []
    for p in sorted((base / "era5land").glob("*.csv.gz")):
        area = (man["series"].get(f"era5land/{p.name.split('.')[0]}") or {}).get("area_km2")
        if not area:
            continue
        partes.append(ler(p, "data"))
        pesos.append(float(area))
    if not partes:
        return pd.DataFrame()
    cols = ["chuva_mm", "umid_0_7", "umid_7_28", "umid_28_100"]
    # Denominador = area TOTAL das 32 sub-bacias, nao so das ja baixadas
    # (durante a carga inicial so parte das sub-bacias existe).
    gj = json.loads(SUBBACIAS_GEOJSON.read_text(encoding="utf-8"))
    area_total = sum(float(f["properties"].get("area_km2") or 0) for f in gj["features"])
    out = {}
    for c in cols:
        m = pd.concat([d[c].rename(i) for i, d in enumerate(partes) if c in d], axis=1)
        w = pd.Series(pesos, index=range(len(pesos)))[m.columns]
        val = (m * w).sum(axis=1, min_count=1) / m.notna().mul(w).sum(axis=1)
        # so usa o dia se >= 80% da area tiver dado
        out[f"era5_{c}"] = val.where(m.notna().mul(w).sum(axis=1) >= 0.8 * area_total)
    df = pd.DataFrame(out)
    return df.reindex(pd.date_range(df.index.min(), df.index.max(), freq="D")) if len(df) else df


def picos(cota: pd.Series, limiar: float) -> pd.DataFrame:
    s = cota.dropna()
    acima = s[s >= limiar]
    if acima.empty:
        return pd.DataFrame(columns=["data_pico", "cota_cm"])
    # agrupa dias acima do limiar em blocos separados por >= SEPARACAO_DIAS
    grupo = (acima.index.to_series().diff().dt.days.fillna(999) >= SEPARACAO_DIAS).cumsum()
    linhas = []
    for _, g in acima.groupby(grupo):
        linhas.append({"data_pico": g.idxmax(), "cota_cm": g.max(), "dias_acima": len(g)})
    return pd.DataFrame(linhas)


def api(chuva: pd.Series, k: float = 0.90) -> pd.Series:
    vals, acc = [], np.nan
    for v in chuva.to_numpy():
        if np.isnan(v):
            acc = np.nan          # lacuna interrompe o indice (nao inventa)
        else:
            acc = v if np.isnan(acc) else k * acc + v
        vals.append(acc)
    return pd.Series(vals, index=chuva.index)


def episodios(chuva: pd.Series, cotas: dict, era5: pd.DataFrame, fonte: str) -> pd.DataFrame:
    chuva = chuva.asfreq("D")          # janelas = dias de calendario, nao observacoes
    p3 = chuva.rolling(3, min_periods=3).sum()
    p5 = chuva.rolling(5, min_periods=5).sum()
    api90 = api(chuva)
    cand = p3[p3 >= LIMIAR_EPISODIO_MM]
    if cand.empty:
        return pd.DataFrame()
    grupo = (cand.index.to_series().diff().dt.days.fillna(999) > 3).cumsum()
    linhas = []
    for _, g in cand.groupby(grupo):
        fim = g.idxmax()                      # dia em que P3 e maximo
        ini = fim - pd.Timedelta(days=2)
        # janela completa de 31 dias de calendario: dia fora da serie conta como lacuna
        ante = chuva.reindex(pd.date_range(ini - pd.Timedelta(days=35), ini - pd.Timedelta(days=5), freq="D"))
        linha = {
            "fonte_chuva": fonte, "inicio": ini.date(), "dia_p3_max": fim.date(),
            "p3_mm": round(g.max(), 1), "p5_mm": round(p5.get(fim, np.nan), 1),
            "p1_max_mm": round(chuva.loc[ini:fim].max(), 1),
            "ante_5_35d_mm": round(ante.sum(), 1) if ante.notna().mean() >= 0.9 else np.nan,
            "api90_vespera": round(api90.get(ini - pd.Timedelta(days=1), np.nan), 1),
        }
        if not era5.empty:
            vesp = ini - pd.Timedelta(days=1)
            for c in ("era5_umid_0_7", "era5_umid_28_100"):
                linha[f"{c}_vespera"] = era5[c].get(vesp, np.nan) if c in era5 else np.nan
        for cod, (nome, _) in ESTACOES.items():
            c = cotas.get(cod)
            if c is None:
                continue
            base = c.loc[ini - pd.Timedelta(days=3): ini - pd.Timedelta(days=1)]
            resp = c.loc[ini: fim + pd.Timedelta(days=JANELA_RESPOSTA_DIAS)]
            linha[f"cota_base_{cod}"] = base.min() if base.notna().any() else np.nan
            linha[f"cota_max_{cod}"] = resp.max() if resp.notna().any() else np.nan
            dias_janela = (fim - ini).days + JANELA_RESPOSTA_DIAS + 1
            fim_janela = fim + pd.Timedelta(days=JANELA_RESPOSTA_DIAS)
            completa = (resp.notna().sum() / dias_janela >= MIN_COBERTURA_RESPOSTA
                        and c.last_valid_index() is not None and c.last_valid_index() >= fim_janela)
            linha[f"janela_completa_{cod}"] = bool(completa)
        linhas.append(linha)
    df = pd.DataFrame(linhas)
    for cod, (nome, limiares) in ESTACOES.items():
        col = f"cota_max_{cod}"
        if col not in df:
            continue
        for lim in limiares:
            # 1 = cota observada passou o limiar; 0 so com janela de resposta
            # completa e encerrada; senao vazio (falta de dado nunca vira "nao")
            acima = df[col] >= lim
            df[f"cheia_{cod}_{lim}"] = np.where(acima, 1.0,
                                                np.where(df[f"janela_completa_{cod}"], 0.0, np.nan))
    return df


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=str(RAIZ / "assets/data/historico_bacia"))
    a = ap.parse_args(argv)
    base = Path(a.base)
    resumo = {"research_only": True, "avisos": [
        "cota diaria convencional (media 7h/17h) subestima o pico instantaneo",
        "rotulo vazio = sem cota no periodo, nunca 'nao houve cheia'"]}

    cotas = {}
    for cod in ESTACOES:
        p = base / "ana_diario/cota" / f"{cod}.csv.gz"
        if p.exists():
            cotas[cod] = ler(p, "data")["cota_cm"]

    cat = []
    for cod, (nome, limiares) in ESTACOES.items():
        if cod in cotas:
            for lim in limiares:
                pk = picos(cotas[cod], lim)
                pk.insert(0, "limiar_cm", lim)
                pk.insert(0, "estacao", f"{cod} {nome}")
                cat.append(pk)
            resumo[f"cota_{cod}"] = {"primeiro": str(cotas[cod].first_valid_index()),
                                     "ultimo": str(cotas[cod].last_valid_index()),
                                     "dias_validos": int(cotas[cod].notna().sum())}
    catalogo = pd.concat(cat, ignore_index=True) if cat else \
        pd.DataFrame(columns=["estacao", "limiar_cm", "data_pico", "cota_cm", "dias_acima"])
    catalogo.to_csv(base / "catalogo_cheias.csv", index=False)   # sempre regrava (sem arquivo velho)
    if not catalogo.empty:
        resumo["picos_por_limiar"] = {f"{e} >= {l} cm": int(n) for (e, l), n in
                                      catalogo.groupby(["estacao", "limiar_cm"]).size().items()}

    ana = chuva_bacia_ana(base)
    era5 = era5_bacia(base)
    eps = []
    if not ana.empty:
        eps.append(episodios(ana["chuva_ana_mm"], cotas, era5, "ANA postos"))
    if not era5.empty and "era5_chuva_mm" in era5:
        eps.append(episodios(era5["era5_chuva_mm"], cotas, era5, "ERA5-Land"))
    eps = [e for e in eps if not e.empty]
    ep = pd.concat(eps, ignore_index=True) if eps else pd.DataFrame(columns=["fonte_chuva", "inicio", "p3_mm"])
    ep.to_csv(base / "episodios_chuva.csv", index=False)       # sempre regrava (sem arquivo velho)
    resumo["episodios"] = {}
    if not ep.empty:
        tab = {}
        for fonte, g in ep.groupby("fonte_chuva"):
            d = {"episodios": int(len(g))}
            for col in [c for c in g if c.startswith("cheia_")]:
                d[col] = {"cheia": int((g[col] == 1).sum()), "sem_cheia": int((g[col] == 0).sum()),
                          "sem_cota": int(g[col].isna().sum())}
            tab[fonte] = d
        resumo["episodios"] = tab
    (base / "catalogo_resumo.json").write_text(json.dumps(resumo, ensure_ascii=False, indent=1, default=str),
                                               encoding="utf-8")
    print(json.dumps(resumo, ensure_ascii=False, indent=1, default=str))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
