#!/usr/bin/env python3
"""IGARSS 2027 - efeito de acrescentar a chuva prevista pelo ECMWF (modelo europeu) a cada configuração.

Uso: python estatistica_ec.py resultados_v5

Para cada estação x horizonte x rede, compara X_EC contra X, com X em N0, A, B_op e AB_op
(mesmas redes, mesmas sementes, mesmo teste; a única diferença é a chuva prevista do ECMWF).
Também compara cada X_EC contra N0 e AB_op_EC contra AB_op.

Período principal: horas com previsão ECMWF disponível (arquivo aberto começa em 12/07/2023).
Sensibilidade: período completo (antes de 12/07/2023 o modelo _EC não tem a previsão e ec_falta = 1).

Testes iguais aos de estatistica_v4.py (DM HAC L = 168 h, sensibilidade 48/336 h, bootstrap em blocos de
7 dias, teste do sinal entre sementes). Holm por estação x rede sobre os 16 testes X_EC x X
(4 configurações x 4 horizontes); BH sobre os 96 testes do mesmo tipo.
Saída: <pasta>/estatistica_ec.csv
"""
import json, sys
from pathlib import Path
import numpy as np, pandas as pd
from scipy.stats import binomtest

sys.path.insert(0, str(Path(__file__).parent))
from estatistica_v4 import BASE, MONTANTE, comparar, holm, bh  # noqa: E402

BASES = ["N0", "A", "B_op", "AB_op"]


def carregar(pasta, alvo, hh, cfg, met):
    f = pasta / f"{alvo}_{hh}_{cfg}_{met}_pred.csv.gz"
    if not f.exists():
        return None, None
    return pd.read_csv(f, index_col=0, parse_dates=True), json.load(open(pasta / f"{alvo}_{hh}_{cfg}_{met}.json"))["geral"]


def pers(o, p, a):
    return 1 - np.sum((o - p) ** 2) / np.sum((o - a) ** 2)


def main(nome):
    pasta = BASE / nome
    rng = np.random.default_rng(42)
    niv = pd.read_csv(BASE / "dados/niveis_horarios_2023_2026.csv", index_col=0, parse_dates=True).asfreq("1h")
    ec = pd.read_csv(BASE / "dados/ecmwf_tp_zonas.csv", parse_dates=["base"])
    ini_ec = ec.base.min() - pd.Timedelta(hours=3) + pd.Timedelta(hours=9)  # BRT + latência usada no modelo
    lin = []
    for alvo in ["MUCUM", "STATEREZA"]:
        for h in [4, 8, 12, 16]:
            hh = f"h{h}"
            for met in ["mlpc", "cnn", "lstm"]:
                D = {c: carregar(pasta, alvo, hh, c, met) for c in BASES + [b + "_EC" for b in BASES]}
                if D["N0"][0] is None:
                    continue
                lim = D["N0"][1]["limiar_P95_cm"]
                pares = [(b + "_EC", b) for b in BASES] + [(b + "_EC", "N0") for b in BASES if b != "N0"] + [("AB_op_EC", "B_op_EC"), ("AB_op_EC", "A_EC")]
                for c1, c0 in pares:
                    if D[c1][0] is None or D[c0][0] is None:
                        continue
                    idx = D[c0][0].index.intersection(D[c1][0].index)
                    for periodo, m in [("com_ecmwf", idx >= ini_ec), ("completo", np.ones(len(idx), bool))]:
                        D0, D1 = D[c0][0].loc[idx[m]], D[c1][0].loc[idx[m]]
                        mont_ok = niv[MONTANTE].reindex(D0.index).notna().all(axis=1).values
                        r = comparar(D1, D0, lim, mont_ok, rng)
                        lin.append({"estacao": alvo, "horizonte_h": h, "modelo": met, "comparacao": f"{c1} x {c0}",
                                    "periodo": periodo, "n_horas": int(m.sum()),
                                    "PERS_ref": pers(D0.obs.values, D0.prev.values, D0.atual.values),
                                    "PERS_cfg": pers(D0.obs.values, D1.prev.values, D0.atual.values), **r})
                print(alvo, hh, met, flush=True)
    T = pd.DataFrame(lin)
    T["tipo"] = np.where(T.comparacao.isin([f"{b}_EC x {b}" for b in BASES]), "ec_x_base",
                         np.where(T.comparacao.str.endswith("x N0"), "ec_x_n0", "pareada_ec"))
    T["p_holm"] = np.nan
    T["p_bh"] = np.nan
    for (per, tipo), g in T.groupby(["periodo", "tipo"]):
        T.loc[g.index, "p_bh"] = bh(g.p_L168.values)
        for _, gi in g.groupby(["estacao", "modelo"]):
            T.loc[gi.index, "p_holm"] = holm(gi.p_L168.values)
    T["p_sinal_sementes"] = [binomtest(int(k), int(n), 0.5).pvalue if n else 1.0
                             for k, n in zip(T.sementes_com_ganho, T.n_sementes)]
    T["significativo"] = (T.p_holm < 0.05) & (T.p_bh < 0.05)
    T["robusto"] = T.significativo & (T.p_L336 < 0.05) & (T.p_sinal_sementes < 0.05)
    T.round(5).to_csv(pasta / "estatistica_ec.csv", index=False)
    S = T[T.periodo == "com_ecmwf"]
    for c, g in S.groupby("comparacao"):
        s = g[g.significativo]
        print(f"{c:20s} dPERS médio {g.dPERS.mean():+.3f}  sig+ {(s.dPERS > 0).sum():2d}  sig- {(s.dPERS < 0).sum():2d}  robustos {g.robusto.sum():2d}")


if __name__ == "__main__":
    for p in sys.argv[1:] or ["resultados_v5"]:
        main(p)
