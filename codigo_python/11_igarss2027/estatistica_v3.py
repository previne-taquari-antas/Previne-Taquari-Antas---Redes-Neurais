#!/usr/bin/env python3
"""IGARSS 2027 - testes estatísticos sobre resultados_v3.

Para cada estação x horizonte x modelo, compara cada configuração com chuva (A, B_op, AB_op)
contra N0 (sem chuva), pareado por hora de teste:
  - dPERS e IC 95% por bootstrap em blocos móveis de 7 dias;
  - teste de Diebold-Mariano (erro quadrático, variância HAC Newey-West, 48 defasagens);
  - dPERS por ano de teste (sinal consistente nos 3 anos?);
  - dPERS nas horas de cheia com bootstrap por evento (reamostra eventos inteiros);
  - PERS médio +- desvio entre sementes;
  - p-valores do DM corrigidos por Holm dentro de cada estação x modelo.
Saída: pesquisas/igarss2027/resultados_v3/estatistica.csv
"""
import json, glob
from pathlib import Path
import numpy as np, pandas as pd
from math import erf, sqrt

RAIZ = Path(__file__).resolve().parents[2]
import os
RES = RAIZ / "pesquisas/igarss2027" / os.environ.get("IGARSS_RES", "resultados_v3")
B = 1000
BLOCO = 24 * 7
rng = np.random.default_rng(42)


def pers(o, p, a):
    return 1 - np.sum((o - p) ** 2) / np.sum((o - a) ** 2)


def dm(e1, e2, L=48):
    d = e1 ** 2 - e2 ** 2
    n = len(d); m = d.mean(); dc = d - m
    v = np.dot(dc, dc) / n
    for k in range(1, L + 1):
        v += 2 * (1 - k / (L + 1)) * np.dot(dc[k:], dc[:-k]) / n
    stat = m / np.sqrt(v / n)
    p = 2 * (1 - 0.5 * (1 + erf(abs(stat) / sqrt(2))))
    return float(stat), float(p)


def boot_blocos(o, p1, p0, a):
    n = len(o); nb = int(np.ceil(n / BLOCO)); out = []
    for _ in range(B):
        ini = rng.integers(0, n - BLOCO, nb)
        idx = (ini[:, None] + np.arange(BLOCO)).ravel()[:n]
        out.append(pers(o[idx], p1[idx], a[idx]) - pers(o[idx], p0[idx], a[idx]))
    return np.percentile(out, [2.5, 97.5])


def eventos(D, limiar):
    alta = ((D.obs > limiar) | (D.atual > limiar)).values
    t = D.index.to_series()
    ev = (pd.Series(alta, index=D.index) & ~pd.Series(alta, index=D.index).shift(1, fill_value=False)).cumsum()
    ev = ev.where(alta)
    # funde eventos separados por < 72 h
    ids = ev.dropna()
    novo, ult, lab = {}, None, 0
    for tt, e in ids.items():
        if ult is None or (tt - ult) > pd.Timedelta(hours=72):
            lab += 1
        novo[tt] = lab; ult = tt
    return pd.Series(novo)


def holm(ps):
    ps = np.asarray(ps); o = np.argsort(ps); m = len(ps); adj = np.empty(m); run = 0
    for r, i in enumerate(o):
        run = max(run, min(1, (m - r) * ps[i])); adj[i] = run
    return adj


def main():
    lin = []
    for f0 in sorted(glob.glob(str(RES / "*_N0_*_pred.csv.gz"))):
        base = Path(f0).name.replace("_pred.csv.gz", "")
        alvo, hh, _, met = base.split("_")
        lim = json.load(open(RES / f"{base}.json"))["geral"]["limiar_P95_cm"]
        D0 = pd.read_csv(f0, index_col=0, parse_dates=True)
        for cfg in ["A", "B_op", "AB_op"]:
            f1 = RES / f"{alvo}_{hh}_{cfg}_{met}_pred.csv.gz"
            if not f1.exists():
                continue
            D1 = pd.read_csv(f1, index_col=0, parse_dates=True).reindex(D0.index)
            o, a, p0, p1 = D0.obs.values, D0.atual.values, D0.prev.values, D1.prev.values
            g = json.load(open(RES / f"{alvo}_{hh}_{cfg}_{met}.json"))["geral"]
            g0 = json.load(open(RES / f"{base}.json"))["geral"]
            st, p = dm(o - p1, o - p0)
            lo, hi = boot_blocos(o, p1, p0, a)
            anos = {int(y): pers(o[m], p1[m], a[m]) - pers(o[m], p0[m], a[m]) for y in sorted(set(D0.ano_teste)) for m in [D0.ano_teste.values == y]}
            ev = eventos(D0, lim)
            dc = []
            ids = ev.unique()
            pos = {e: np.where(D0.index.isin(ev.index[ev == e]))[0] for e in ids}
            for _ in range(B):
                esc = rng.choice(ids, len(ids))
                idx = np.concatenate([pos[e] for e in esc])
                dc.append(pers(o[idx], p1[idx], a[idx]) - pers(o[idx], p0[idx], a[idx]))
            mc = D0.index.isin(ev.index)
            lin.append({"estacao": alvo, "horizonte_h": int(hh[1:]), "modelo": met, "config": cfg,
                        "PERS_N0": round(g0["PERS"], 4), "PERS_cfg": round(g["PERS"], 4),
                        "dPERS": round(g["PERS"] - g0["PERS"], 4), "IC95_lo": round(lo, 4), "IC95_hi": round(hi, 4),
                        "DM": round(st, 2), "p_DM": p,
                        **{f"dPERS_{y}": round(v, 4) for y, v in anos.items()},
                        "sinal_consistente": all(v > 0 for v in anos.values()) or all(v < 0 for v in anos.values()),
                        "dPERS_cheia": round(pers(o[mc], p1[mc], a[mc]) - pers(o[mc], p0[mc], a[mc]), 4),
                        "IC95_cheia_lo": round(np.percentile(dc, 2.5), 4), "IC95_cheia_hi": round(np.percentile(dc, 97.5), 4),
                        "n_eventos": len(ids),
                        "PERS_sementes_media": round(float(np.mean(g["PERS_sementes"])), 4),
                        "PERS_sementes_dp": round(float(np.std(g["PERS_sementes"])), 4)})
            print(alvo, hh, met, cfg, lin[-1]["dPERS"], lin[-1]["IC95_lo"], lin[-1]["IC95_hi"], flush=True)
    T = pd.DataFrame(lin)
    T["p_DM_holm"] = np.nan
    for _, idx in T.groupby(["estacao", "modelo"]).groups.items():
        T.loc[idx, "p_DM_holm"] = holm(T.loc[idx, "p_DM"].values)
    T.to_csv(RES / "estatistica.csv", index=False)
    print(T.to_string())


if __name__ == "__main__":
    main()
