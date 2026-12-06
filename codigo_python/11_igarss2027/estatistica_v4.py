#!/usr/bin/env python3
"""IGARSS 2027 - testes estatísticos v4 (após a 2ª revisão independente).

Uso: python estatistica_v4.py resultados_v4 [resultados_v4_p30 ...]
Para pastas de Early alternativo (p30, lag6), N0 e A vêm de resultados_v4 (não usam o Early),
de modo que a família de testes é idêntica entre versões.

Para cada estação x horizonte x modelo:
  - comparações contra N0 (A, B_op, AB_op) e pareadas (B_op x A, AB_op x B_op, AB_op x A);
  - dPERS do ensemble das sementes (10 no artigo) e IC 95% por bootstrap circular em blocos de 7 dias;
  - Diebold-Mariano (erro quadrático, HAC Bartlett) com L = 168 h (principal) e L = 48 / 336 (sensibilidade);
  - Holm pré-especificado por estação x modelo sobre os 12 testes contra N0 (3 configs x 4 horizontes),
    BH-FDR global sobre os 72 testes contra N0 como sensibilidade; BH próprio para as pareadas;
  - dPERS por semente (pareado por semente): nº de sementes com ganho, mínimo e máximo;
  - dPERS por ano de teste (a dobra 2025 é a única cronológica de fato) e sinal (melhora / piora / misto);
  - dPERS em vazão alta (obs ou atual > P95) com bootstrap por evento (eventos >= 6 h, fundidos se < 72 h);
  - dPERS estratificado por disponibilidade dos postos a montante (L.JOSE, 86298000, 86306000) em t.
Saída: <pasta>/estatistica.csv
"""
import json, os, sys
from pathlib import Path
import numpy as np, pandas as pd
from math import erf, sqrt

RAIZ = Path(__file__).resolve().parents[2]
BASE = RAIZ / "pesquisas/igarss2027"
B, BLOCO = 1000, 24 * 7
MONTANTE = ["L.JOSE", "86298000", "86306000"]
CFGS = ["A", "B_op", "AB_op"]
PARES = [("B_op", "A"), ("AB_op", "B_op"), ("AB_op", "A")]


def pers(o, p, a):
    return 1 - np.sum((o - p) ** 2) / np.sum((o - a) ** 2)


def dm(e1, e0, L):
    d = e1 ** 2 - e0 ** 2
    n = len(d); dc = d - d.mean()
    v = np.dot(dc, dc) / n
    for k in range(1, L + 1):
        v += 2 * (1 - k / (L + 1)) * np.dot(dc[k:], dc[:-k]) / n
    z = d.mean() / np.sqrt(v / n)
    return float(z), float(2 * (1 - 0.5 * (1 + erf(abs(z) / sqrt(2)))))


def boot_circular(o, p1, p0, a, rng):
    n = len(o); nb = int(np.ceil(n / BLOCO)); out = []
    for _ in range(B):
        idx = ((rng.integers(0, n, nb)[:, None] + np.arange(BLOCO)) % n).ravel()[:n]
        out.append(pers(o[idx], p1[idx], a[idx]) - pers(o[idx], p0[idx], a[idx]))
    return np.percentile(out, [2.5, 97.5])


def eventos(D, lim):
    alta = ((D.obs > lim) | (D.atual > lim))
    t = D.index[alta.values]
    lab, ult, ids = 0, None, []
    for tt in t:
        if ult is None or tt - ult > pd.Timedelta(hours=72):
            lab += 1
        ids.append(lab); ult = tt
    ev = pd.Series(ids, index=t)
    dur = ev.groupby(ev).size()
    return ev[ev.isin(dur[dur >= 6].index)]


def holm(ps):
    ps = np.asarray(ps, float); o = np.argsort(ps); m = len(ps); adj = np.empty(m); run = 0
    for r, i in enumerate(o):
        run = max(run, min(1, (m - r) * ps[i])); adj[i] = run
    return adj


def bh(ps):
    ps = np.asarray(ps, float); m = len(ps); o = np.argsort(ps); adj = np.empty(m); run = 1
    for r in range(m - 1, -1, -1):
        i = o[r]; run = min(run, ps[i] * m / (r + 1)); adj[i] = run
    return adj


def carregar(pasta, alvo, hh, cfg, met):
    ref = os.environ.get("IGARSS_REF")
    src = (BASE / ref if ref else pasta) if cfg in ("N0", "A") else pasta
    f = src / f"{alvo}_{hh}_{cfg}_{met}_pred.csv.gz"
    if not f.exists():
        return None, None
    return pd.read_csv(f, index_col=0, parse_dates=True), json.load(open(src / f"{alvo}_{hh}_{cfg}_{met}.json"))["geral"]


def comparar(D1, D0, lim, mont_ok, rng):
    o, a, p1, p0 = D0.obs.values, D0.atual.values, D1.prev.values, D0.prev.values
    r = {"dPERS": pers(o, p1, a) - pers(o, p0, a)}
    lo, hi = boot_circular(o, p1, p0, a, rng)
    r.update(IC95_lo=lo, IC95_hi=hi)
    for L in (48, 168, 336):
        z, p = dm(o - p1, o - p0, L)
        r[f"DM_L{L}"], r[f"p_L{L}"] = z, p
    sem = [c for c in D0 if c.startswith("prev_s") and c in D1]
    ds = [pers(o, D1[c].values, a) - pers(o, D0[c].values, a) for c in sem]
    r.update(sementes_com_ganho=int(np.sum(np.array(ds) > 0)), n_sementes=len(ds),
             dPERS_sem_min=float(np.min(ds)), dPERS_sem_max=float(np.max(ds)), dPERS_sem_media=float(np.mean(ds)))
    anos = {}
    for y in sorted(set(D0.ano_teste)):
        m = D0.ano_teste.values == y
        anos[int(y)] = pers(o[m], p1[m], a[m]) - pers(o[m], p0[m], a[m])
        r[f"dPERS_{int(y)}"] = anos[int(y)]
    r["sinal_anos"] = "melhora" if all(v > 0 for v in anos.values()) else "piora" if all(v < 0 for v in anos.values()) else "misto"
    for nome, m in [("com_montante", mont_ok), ("sem_montante", ~mont_ok)]:
        r[f"dPERS_{nome}"] = pers(o[m], p1[m], a[m]) - pers(o[m], p0[m], a[m]) if m.sum() > 100 else np.nan
        r[f"n_{nome}"] = int(m.sum())
    ev = eventos(D0, lim)
    mc = D0.index.isin(ev.index)
    r["dPERS_alta"] = pers(o[mc], p1[mc], a[mc]) - pers(o[mc], p0[mc], a[mc])
    ids = ev.unique(); pos = {e: np.where(D0.index.isin(ev.index[ev == e]))[0] for e in ids}
    dc = []
    for _ in range(B):
        idx = np.concatenate([pos[e] for e in rng.choice(ids, len(ids))])
        dc.append(pers(o[idx], p1[idx], a[idx]) - pers(o[idx], p0[idx], a[idx]))
    r.update(IC95_alta_lo=np.percentile(dc, 2.5), IC95_alta_hi=np.percentile(dc, 97.5), n_eventos=len(ids))
    return r


def main(pasta):
    pasta = BASE / pasta
    ref = BASE / os.environ.get("IGARSS_REF", pasta.name)
    faltam = [f"{a}_h{h}_{c}_{m}" for a in ["MUCUM", "STATEREZA"] for h in [4, 8, 12, 16] for m in ["mlpc", "cnn", "lstm"]
              for c in ["N0"] + CFGS
              if not ((ref if c in ("N0", "A") else pasta) / f"{a}_h{h}_{c}_{m}_pred.csv.gz").exists()]
    assert not faltam, f"grade incompleta ({len(faltam)} faltando), ex.: {faltam[:3]}"
    rng = np.random.default_rng(42)
    niv = pd.read_csv(BASE / "dados/niveis_horarios_2023_2026.csv", index_col=0, parse_dates=True).asfreq("1h")
    lin = []
    for alvo in ["MUCUM", "STATEREZA"]:
        for h in [4, 8, 12, 16]:
            hh = f"h{h}"
            for met in ["mlpc", "cnn", "lstm"]:
                D0, g0 = carregar(pasta, alvo, hh, "N0", met)
                if D0 is None:
                    continue
                lim = g0["limiar_P95_cm"]
                mont_ok = niv[MONTANTE].reindex(D0.index).notna().all(axis=1).values
                Ds = {c: carregar(pasta, alvo, hh, c, met) for c in CFGS}
                for cfg in CFGS:
                    D1, g1 = Ds[cfg]
                    if D1 is None:
                        continue
                    r = comparar(D1.reindex(D0.index), D0, lim, mont_ok, rng)
                    lin.append({"estacao": alvo, "horizonte_h": h, "modelo": met, "comparacao": f"{cfg} x N0",
                                "PERS_ref": g0["PERS"], "PERS_cfg": g1["PERS"], **r})
                for c1, c0 in PARES:
                    if Ds[c1][0] is None or Ds[c0][0] is None:
                        continue
                    r = comparar(Ds[c1][0].reindex(D0.index), Ds[c0][0].reindex(D0.index), lim, mont_ok, rng)
                    lin.append({"estacao": alvo, "horizonte_h": h, "modelo": met, "comparacao": f"{c1} x {c0}",
                                "PERS_ref": Ds[c0][1]["PERS"], "PERS_cfg": Ds[c1][1]["PERS"], **r})
                print(alvo, hh, met, flush=True)
    T = pd.DataFrame(lin)
    vsn0 = T.comparacao.str.endswith("x N0")
    T["p_holm"] = np.nan
    for _, idx in T[vsn0].groupby(["estacao", "modelo"]).groups.items():
        T.loc[idx, "p_holm"] = holm(T.loc[idx, "p_L168"].values)
    T["p_bh_global"] = np.nan
    T.loc[vsn0, "p_bh_global"] = bh(T.loc[vsn0, "p_L168"].values)
    T.loc[~vsn0, "p_bh_global"] = bh(T.loc[~vsn0, "p_L168"].values)
    T["direcao"] = np.where(T.dPERS > 0, "melhora", "piora")
    T["significativo"] = (T.p_holm < 0.05) | (~vsn0 & (T.p_bh_global < 0.05))
    from scipy.stats import binomtest
    T["p_sinal_sementes"] = [binomtest(int(k), int(n), 0.5).pvalue if n else 1.0
                             for k, n in zip(T.sementes_com_ganho, T.n_sementes)]
    T["robusto"] = (T.significativo & (T.p_bh_global < 0.05) & (T.p_L336 < 0.05) & (T.p_sinal_sementes < 0.05)
                    & ((T.sementes_com_ganho > T.n_sementes / 2) == (T.dPERS > 0)))  # sementes no mesmo sentido do ensemble
    # sensibilidade: critério original (todas as sementes no mesmo sentido), definido quando havia 5 sementes
    T["robusto_todas_sementes"] = T.robusto & ((T.sementes_com_ganho == 0) | (T.sementes_com_ganho == T.n_sementes))
    T.to_csv(pasta / "estatistica.csv", index=False, float_format="%.6g")
    print(T[vsn0 & T.significativo][["estacao", "horizonte_h", "modelo", "comparacao", "dPERS", "p_holm", "robusto"]].to_string())


if __name__ == "__main__":
    for p in sys.argv[1:] or ["resultados_v4"]:
        main(p)
