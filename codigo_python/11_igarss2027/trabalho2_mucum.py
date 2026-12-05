#!/usr/bin/env python3
"""IGARSS 2027 - Trabalho 2: do nível previsto à mancha em Muçum.

Usa as previsões de nível de Muçum do Trabalho 1 (validação deixa-um-ano-fora,
então 2024 é teste fora da amostra) e avalia, para cada cheia acima de 12 m:
  1. erro de pico (cm) e atraso (h) da previsão em 4, 8 e 12 h;
  2. mancha HAND (mosaico 2 m drone+ANADEM): área inundada e casas atingidas
     no pico observado vs previsto (HAND = régua - 5,0 m, bankfull do projeto);
  3. maio/2024: 15 marcas de cheia do SGB -> erro da hipótese de lâmina plana
     (nível da régua vs marca) e erro total (previsão vs marca);
  4. Sentinel-1: tempo entre o pico e a passagem mais próxima, e nível na passagem.
Saída: pesquisas/igarss2027/resultados/trabalho2_*.csv/json
"""
import json, os, sys
from pathlib import Path
import numpy as np, pandas as pd

RAIZ = Path(__file__).resolve().parents[2]
RES = RAIZ / "pesquisas/igarss2027" / os.environ.get("IGARSS_RES", "resultados")
DADOS = RAIZ / "pesquisas/igarss2027/dados"
BANKFULL_M = 5.0


def area_hand(hand_m, contornos):
    niv = np.array([f["properties"]["nivel_m"] for f in contornos])
    area = np.array([f["properties"]["area_ha"] for f in contornos])
    return float(np.interp(hand_m, niv, area))


def casas_atingidas(hand_m, casas):
    F = casas["campos"]; ci, pi = F.index("cota_alaga"), F.index("pessoas")
    sel = [c for c in casas["casas"] if c[ci] is not None and c[ci] <= hand_m]
    return len(sel), float(sum(c[pi] or 0 for c in sel))


def picos(serie, limiar=1200):
    s = serie[serie > limiar]
    g = (s.index.to_series().diff() > pd.Timedelta(hours=72)).cumsum()
    return [gg.idxmax() for _, gg in s.groupby(g)]


def main(config="A", metodo="mlp"):
    contornos = json.load(open(RAIZ / "assets/data/mucum_inundacao/contornos_mancha.json"))["features"]
    casas = json.load(open(DADOS / "casas_mucum.json"))
    marcas = json.load(open(RAIZ / "assets/data/research_mucum_flood_marks_latest.json"))["marks"]
    linhas = []
    for h in [4, 8, 12]:
        f = RES / f"MUCUM_h{h}_{config}_{metodo}_pred.csv.gz"
        if not f.exists():
            print("falta", f); continue
        D = pd.read_csv(f, index_col=0, parse_dates=True)
        obs_t = D.obs.copy(); obs_t.index = D.index + pd.Timedelta(hours=h)  # nível no instante-alvo
        prev_t = D.prev.copy(); prev_t.index = obs_t.index
        for tp in picos(obs_t):
            jan = slice(tp - pd.Timedelta(hours=36), tp + pd.Timedelta(hours=36))
            po, pp = obs_t[jan].max(), prev_t[jan].max()
            tpp = prev_t[jan].idxmax()
            ho, hp = po / 100 - BANKFULL_M, pp / 100 - BANKFULL_M
            co, pessoas_o = casas_atingidas(ho, casas)
            cp, pessoas_p = casas_atingidas(hp, casas)
            linhas.append({"horizonte_h": h, "pico_t": tp, "pico_obs_cm": po, "pico_prev_cm": round(pp, 1),
                           "erro_pico_cm": round(pp - po, 1), "atraso_h": (tpp - tp) / pd.Timedelta(hours=1),
                           "area_obs_ha": round(area_hand(ho, contornos), 1), "area_prev_ha": round(area_hand(hp, contornos), 1),
                           "casas_obs": co, "casas_prev": cp, "pessoas_obs": round(pessoas_o), "pessoas_prev": round(pessoas_p)})
    T = pd.DataFrame(linhas)
    T.to_csv(RES / f"trabalho2_picos_{config}_{metodo}.csv", index=False)
    print(T.to_string())

    # marcas maio/2024 (nível em referência da régua, m)
    mk = [m for m in marcas if m.get("elevation_m") is not None and not m["name"].startswith("RN")]
    pico_maio = T[(T.pico_t >= "2024-04-29") & (T.pico_t <= "2024-05-06")]
    resumo = {"marcas": [{"nome": m["name"], "lat": m["latitude"], "lon": m["longitude"], "nivel_marca_m": m["elevation_m"]} for m in mk]}
    if not pico_maio.empty:
        g_obs = pico_maio.pico_obs_cm.iloc[0] / 100
        resumo["pico_regua_obs_m"] = g_obs
        el = np.array([m["elevation_m"] for m in mk])
        resumo["lamina_plana_erro_m"] = {"media": float(np.mean(g_obs - el)), "min": float(np.min(g_obs - el)), "max": float(np.max(g_obs - el))}
        resumo["previsao_vs_marcas_m"] = {}
        for _, r in pico_maio.iterrows():
            e = r.pico_prev_cm / 100 - el
            resumo["previsao_vs_marcas_m"][f"{int(r.horizonte_h)}h"] = {"vies": float(e.mean()), "rmse": float(np.sqrt((e ** 2).mean())), "mae": float(np.abs(e).mean())}
    json.dump(resumo, open(RES / f"trabalho2_marcas_{config}_{metodo}.json", "w"), indent=1, ensure_ascii=False, default=str)
    print(json.dumps({k: v for k, v in resumo.items() if k != "marcas"}, indent=1, default=str))


if __name__ == "__main__":
    main(*(sys.argv[1:3] if len(sys.argv) > 2 else []))
