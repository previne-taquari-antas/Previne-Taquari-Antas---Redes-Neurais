#!/usr/bin/env python3
"""IGARSS 2027 - Trabalho 1: chuva in situ (A) vs IMERG (B) vs integrada (A+B).

Alvo: nível em Santa Tereza (STA.TEREZA) e Muçum (MUCUM) em t+4, t+8, t+12 h
(previsto como variação em relação ao nível atual).

Configurações de entrada (mesmo estado hidrológico em todas, só muda a chuva):
  N0   : sem chuva (só níveis)               -> controle
  A    : rede pluviométrica in situ
  B    : IMERG Final (médias por sub-bacia)   -> "ideal", sem latência
  B_op : IMERG Early defasado 4 h             -> o que existiria em tempo real
  AB   : A + B
  AB_op: A + B_op

Métodos: MLP (sklearn) e LSTM (PyTorch), 3 sementes cada.
  v2 (resultados_v2): mlpc = MLP 32/16 com validação cronológica; mlpp = MLP com camadas
  proporcionais às entradas (2n, n); lgbm = LightGBM (não usado: só redes neurais);
  cnn = CNN 1D temporal (24 h); IMERG Early até t-4 h (--lag-early 5); pluviômetros com >= 50% de dados.
Validação: deixa-um-ano-fora (2023, 2024, 2025, 2026 jan-jul).
Métricas: NSE, PERS (índice de persistência), RMSE, e as mesmas na faixa de cheia
(nível atual ou futuro acima do P95), além de erro de pico por evento.

Uso: python experimento.py --alvos STA.TEREZA MUCUM --metodos mlp lstm
"""
import argparse, json, time
from pathlib import Path
import numpy as np, pandas as pd

RAIZ = Path(__file__).resolve().parents[2]
DADOS = RAIZ / "pesquisas/igarss2027/dados"
OUT = RAIZ / "pesquisas/igarss2027/resultados"
HORIZ = [4, 8, 12]
NIVEIS_CM = ["MUCUM", "STA.TEREZA", "L.JOSE", "86298000", "86306000", "86447000", "86505500", "86507000"]
COTAS = ["86125500", "86430900", "86448000", "86505400"]  # cotas de reservatório (só variação)
ACUM = [1, 3, 6, 12, 24, 48]
ANOS_TESTE = [2023, 2024, 2025, 2026]
MIN_COB = 0.0  # cobertura mínima de um pluviômetro no período para entrar (v2: 0.5)
LAG_EARLY = 4  # horas; v2: 5 (meia-hora t-5..t-4:30 publicada ~4 h depois => disponível antes de t)


def carregar_niveis():
    n = pd.read_csv(DADOS / "niveis_horarios_2023_2026.csv", index_col=0, parse_dates=True)
    n = n.drop(columns=[c for c in ["86472000", "86472600"] if c in n])
    return n.asfreq("1h")


def carregar_chuva_gauge(idx):
    r = pd.read_csv(RAIZ / "assets/data/chuvas_horarias.csv")
    r.index = pd.to_datetime(r.COD_SEQUENCIAL.astype(str), format="%Y%m%d%H%M")
    cols = [c for c in r.columns if c.startswith("chuva_") and r[c].notna().sum() > 1000]
    r = r[cols].reindex(idx)
    return r[[c for c in r.columns if r[c].notna().mean() >= MIN_COB]]


def acumulados(s, prefixo, lag=0):
    """Acumulados móveis terminando em t-lag (lag simula latência)."""
    s = s.shift(lag) if lag else s
    return pd.DataFrame({f"{prefixo}_a{h}": s.rolling(h, min_periods=max(1, h // 2)).sum() for h in ACUM})


def montar_features(niv, config):
    f = {}
    for c in NIVEIS_CM:
        x = niv[c].interpolate(limit=3)
        f[f"{c}_n"] = x
        for d in [1, 2, 4, 8]:
            f[f"{c}_d{d}"] = x - x.shift(d)
    for c in COTAS:
        x = niv[c].interpolate(limit=3)
        for d in [1, 4]:
            f[f"{c}_d{d}"] = x - x.shift(d)
    F = pd.DataFrame(f, index=niv.index)
    partes = [F]
    if "A" in config:
        g = carregar_chuva_gauge(niv.index)
        media = g.mean(axis=1)  # média das estações disponíveis
        partes.append(acumulados(media, "pluvio_med"))
        for c in g.columns:
            partes.append(acumulados(g[c], c)[[f"{c}_a6", f"{c}_a24"]])
        partes.append(pd.DataFrame({"pluvio_n_ok": g.notna().sum(axis=1)}, index=niv.index))
    for tag, prod, lag in [("B", "final", 0), ("Bop", "early", LAG_EARLY)]:
        usar = ("B" in config and "op" not in config and tag == "B") or ("op" in config and tag == "Bop")
        if not usar:
            continue
        im = pd.read_csv(DADOS / f"imerg_{prod}_zonas.csv", index_col=0, parse_dates=True).reindex(niv.index)
        for z in im.columns:
            a = acumulados(im[z], f"im_{z}", lag)
            partes.append(a if z == "BACIA" else a[[f"im_{z}_a6", f"im_{z}_a24", f"im_{z}_a48"]])
    X = pd.concat(partes, axis=1)
    return X


def nse(o, p):
    return 1 - np.sum((o - p) ** 2) / np.sum((o - o.mean()) ** 2)


def pers(o, p, atual):
    return 1 - np.sum((o - p) ** 2) / np.sum((o - atual) ** 2)


def metricas(obs, pred, atual, limiar):
    m = {"n": int(len(obs)), "NSE": nse(obs, pred), "PERS": pers(obs, pred, atual),
         "RMSE_cm": float(np.sqrt(np.mean((obs - pred) ** 2)))}
    alta = (obs > limiar) | (atual > limiar)
    if alta.sum() > 20:
        m.update({"n_cheia": int(alta.sum()), "NSE_cheia": nse(obs[alta], pred[alta]),
                  "PERS_cheia": pers(obs[alta], pred[alta], atual[alta]),
                  "RMSE_cheia_cm": float(np.sqrt(np.mean((obs[alta] - pred[alta]) ** 2)))})
    return m


def eventos_pico(t, obs, pred, limiar):
    """Picos observados acima do limiar separados por >=72 h: erro de pico (cm) e atraso (h)."""
    s = pd.Series(obs, index=t)
    p = pd.Series(pred, index=t)
    acima = s[s > limiar]
    res = []
    if acima.empty:
        return res
    grupos = (acima.index.to_series().diff() > pd.Timedelta(hours=72)).cumsum()
    for _, g in acima.groupby(grupos):
        tp = g.idxmax()
        jan = slice(tp - pd.Timedelta(hours=36), tp + pd.Timedelta(hours=36))
        pp = p[jan]
        if pp.empty:
            continue
        res.append({"pico_obs_t": str(tp), "pico_obs_cm": float(g.max()), "pico_prev_cm": float(pp.max()),
                    "erro_pico_cm": float(pp.max() - g.max()),
                    "atraso_h": float((pp.idxmax() - tp) / pd.Timedelta(hours=1))})
    return res


# ---------------- modelos ----------------
def treinar_mlp(Xtr, ytr, Xva, yva, seed):
    from sklearn.neural_network import MLPRegressor
    m = MLPRegressor(hidden_layer_sizes=(32, 16), alpha=1e-3, learning_rate_init=1e-3, max_iter=400,
                     early_stopping=True, validation_fraction=0.15, n_iter_no_change=20, random_state=seed)
    m.fit(Xtr, ytr)
    return lambda X: m.predict(X)


def treinar_lstm(Xtr, ytr, Xva, yva, seed, seq=24):
    import torch, torch.nn as nn
    torch.manual_seed(seed); np.random.seed(seed)
    torch.set_num_threads(4)

    class Net(nn.Module):
        def __init__(s, nin):
            super().__init__()
            s.l = nn.LSTM(nin, 32, batch_first=True)
            s.o = nn.Sequential(nn.Linear(32, 16), nn.ReLU(), nn.Linear(16, 1))
        def forward(s, x):
            h, _ = s.l(x)
            return s.o(h[:, -1]).squeeze(-1)

    net = Net(Xtr.shape[2])
    opt = torch.optim.Adam(net.parameters(), 1e-3, weight_decay=1e-5)
    Xt, yt = torch.tensor(Xtr, dtype=torch.float32), torch.tensor(ytr, dtype=torch.float32)
    Xv, yv = torch.tensor(Xva, dtype=torch.float32), torch.tensor(yva, dtype=torch.float32)
    best, best_state, pac = 1e18, None, 0
    for ep in range(80):
        net.train()
        perm = torch.randperm(len(Xt))
        for i in range(0, len(Xt), 256):
            b = perm[i:i + 256]
            opt.zero_grad()
            loss = ((net(Xt[b]) - yt[b]) ** 2).mean()
            loss.backward(); opt.step()
        net.eval()
        with torch.no_grad():
            lv = ((net(Xv) - yv) ** 2).mean().item()
        if lv < best:
            best, best_state, pac = lv, {k: v.clone() for k, v in net.state_dict().items()}, 0
        else:
            pac += 1
            if pac >= 10:
                break
    net.load_state_dict(best_state); net.eval()

    def prever(X):
        with torch.no_grad():
            return net(torch.tensor(X, dtype=torch.float32)).numpy()
    return prever


def treinar_mlp_torch(Xtr, ytr, Xva, yva, seed, ocultas):
    """MLP com parada antecipada em validação cronológica (fim do treino)."""
    import torch, torch.nn as nn
    torch.manual_seed(seed); np.random.seed(seed)
    torch.set_num_threads(4)
    camadas, nin = [], Xtr.shape[1]
    for k in ocultas:
        camadas += [nn.Linear(nin, k), nn.ReLU()]; nin = k
    net = nn.Sequential(*camadas, nn.Linear(nin, 1))
    opt = torch.optim.Adam(net.parameters(), 1e-3, weight_decay=1e-5)
    Xt, yt = torch.tensor(Xtr), torch.tensor(ytr)
    Xv, yv = torch.tensor(Xva), torch.tensor(yva)
    best, best_state, pac = 1e18, None, 0
    for ep in range(300):
        net.train()
        perm = torch.randperm(len(Xt))
        for i in range(0, len(Xt), 256):
            b = perm[i:i + 256]
            opt.zero_grad()
            loss = ((net(Xt[b]).squeeze(-1) - yt[b]) ** 2).mean()
            loss.backward(); opt.step()
        net.eval()
        with torch.no_grad():
            lv = ((net(Xv).squeeze(-1) - yv) ** 2).mean().item()
        if lv < best:
            best, best_state, pac = lv, {k: v.clone() for k, v in net.state_dict().items()}, 0
        else:
            pac += 1
            if pac >= 20:
                break
    net.load_state_dict(best_state); net.eval()

    def prever(X):
        with torch.no_grad():
            return net(torch.tensor(X)).squeeze(-1).numpy()
    return prever


def treinar_cnn(Xtr, ytr, Xva, yva, seed, seq=24):
    """CNN 1D temporal: 2 convoluções (32 filtros, kernel 3) sobre a janela de 24 h + densa 16."""
    import torch, torch.nn as nn
    torch.manual_seed(seed); np.random.seed(seed)
    torch.set_num_threads(4)

    class Net(nn.Module):
        def __init__(s, nin):
            super().__init__()
            s.c = nn.Sequential(nn.Conv1d(nin, 32, 3, padding=1), nn.ReLU(), nn.Conv1d(32, 32, 3, padding=1), nn.ReLU())
            s.o = nn.Sequential(nn.Linear(64, 16), nn.ReLU(), nn.Linear(16, 1))
        def forward(s, x):
            z = s.c(x.transpose(1, 2))
            return s.o(torch.cat([z[:, :, -1], z.mean(-1)], 1)).squeeze(-1)

    net = Net(Xtr.shape[2])
    opt = torch.optim.Adam(net.parameters(), 1e-3, weight_decay=1e-5)
    Xt, yt = torch.tensor(Xtr, dtype=torch.float32), torch.tensor(ytr, dtype=torch.float32)
    Xv, yv = torch.tensor(Xva, dtype=torch.float32), torch.tensor(yva, dtype=torch.float32)
    best, best_state, pac = 1e18, None, 0
    for ep in range(80):
        net.train()
        perm = torch.randperm(len(Xt))
        for i in range(0, len(Xt), 256):
            b = perm[i:i + 256]
            opt.zero_grad()
            loss = ((net(Xt[b]) - yt[b]) ** 2).mean()
            loss.backward(); opt.step()
        net.eval()
        with torch.no_grad():
            lv = ((net(Xv) - yv) ** 2).mean().item()
        if lv < best:
            best, best_state, pac = lv, {k: v.clone() for k, v in net.state_dict().items()}, 0
        else:
            pac += 1
            if pac >= 10:
                break
    net.load_state_dict(best_state); net.eval()

    def prever(X):
        with torch.no_grad():
            return net(torch.tensor(X, dtype=torch.float32)).numpy()
    return prever


def treinar_lgbm(Xtr, ytr, Xva, yva, seed):
    import lightgbm as lgb
    m = lgb.LGBMRegressor(n_estimators=2000, learning_rate=0.03, num_leaves=31, min_child_samples=40,
                          subsample=0.8, subsample_freq=1, colsample_bytree=0.8, reg_lambda=1.0,
                          random_state=seed, verbose=-1, n_jobs=4)
    m.fit(Xtr, ytr, eval_set=[(Xva, yva)], callbacks=[lgb.early_stopping(100, verbose=False)])
    return lambda X: m.predict(X)


def sequencias(Xn, idx_validos, seq):
    return np.stack([Xn[i - seq + 1:i + 1] for i in idx_validos])


def rodar(alvo, h, config, metodo, niv, seeds=(1, 2, 3), seq=24):
    X = montar_features(niv, config)
    atual = niv[alvo]
    fut = niv[alvo].shift(-h)
    y = fut - atual
    # padronização simples + preenchimento (faltas viram 0 após padronizar)
    ok = atual.notna() & fut.notna() & X[[f"{alvo}_n", f"{alvo}_d1"]].notna().all(axis=1)
    ano = X.index.year
    limiar = float(niv[alvo].quantile(0.95))
    preds = []
    for teste in ANOS_TESTE:
        tr_mask = ok & (ano != teste)
        te_mask = ok & (ano == teste)
        mu, sd = X[tr_mask].mean(), X[tr_mask].std().replace(0, 1)
        Xn = ((X - mu) / sd).fillna(0).clip(-10, 10).values.astype(np.float32)
        ysd = float(y[tr_mask].std())
        pos = np.arange(len(X))
        itr = pos[tr_mask.values & (pos >= seq)]
        ite = pos[te_mask.values & (pos >= seq)]
        # validação = 15% final (cronológico) do treino
        corte = int(len(itr) * 0.85)
        iv, itr2 = itr[corte:], itr[:corte]
        yn = (y.values / ysd).astype(np.float32)
        P = []
        for s in seeds:
            if metodo == "mlp":
                f = treinar_mlp(Xn[itr], yn[itr], None, None, s)
                P.append(f(Xn[ite]))
            elif metodo in ("mlpc", "mlpp"):
                nin = Xn.shape[1]
                oc = (32, 16) if metodo == "mlpc" else (2 * nin, nin)
                f = treinar_mlp_torch(Xn[itr2], yn[itr2], Xn[iv], yn[iv], s, oc)
                P.append(f(Xn[ite]))
            elif metodo == "lgbm":
                f = treinar_lgbm(Xn[itr2], yn[itr2], Xn[iv], yn[iv], s)
                P.append(f(Xn[ite]))
            elif metodo == "cnn":
                f = treinar_cnn(sequencias(Xn, itr2, seq), yn[itr2], sequencias(Xn, iv, seq), yn[iv], s, seq)
                P.append(np.concatenate([f(sequencias(Xn, ite[i:i + 4096], seq)) for i in range(0, len(ite), 4096)]))
            else:
                f = treinar_lstm(sequencias(Xn, itr2, seq), yn[itr2], sequencias(Xn, iv, seq), yn[iv], s, seq)
                P.append(np.concatenate([f(sequencias(Xn, ite[i:i + 4096], seq)) for i in range(0, len(ite), 4096)]))
        pm = np.mean(P, axis=0) * ysd
        preds.append(pd.DataFrame({"obs": fut.values[ite], "atual": atual.values[ite],
                                   "prev": atual.values[ite] + pm, "ano_teste": teste}, index=X.index[ite]))
    D = pd.concat(preds)
    m = metricas(D.obs.values, D.prev.values, D.atual.values, limiar)
    m.update({"alvo": alvo, "horizonte_h": h, "config": config, "metodo": metodo, "limiar_P95_cm": limiar,
              "n_features": X.shape[1]})
    por_ano = {int(a): metricas(g.obs.values, g.prev.values, g.atual.values, limiar) for a, g in D.groupby("ano_teste")}
    picos = eventos_pico(D.index, D.obs.values, D.prev.values, limiar)
    return m, por_ano, picos, D


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--alvos", nargs="+", default=["STA.TEREZA", "MUCUM"])
    ap.add_argument("--horizontes", nargs="+", type=int, default=HORIZ)
    ap.add_argument("--configs", nargs="+", default=["N0", "A"])
    ap.add_argument("--metodos", nargs="+", default=["mlp", "lstm"])
    ap.add_argument("--fim", default=None, help="corta a série (ex.: 2025-09-30, fim do IMERG Final V07)")
    ap.add_argument("--saida", default=None, help="pasta de resultados (padrão: resultados)")
    ap.add_argument("--lag-early", type=int, default=4, help="atraso do IMERG Early em horas (v2: 5)")
    ap.add_argument("--min-cobertura", type=float, default=0.0, help="cobertura mínima de um pluviômetro (v2: 0.5)")
    a = ap.parse_args()
    global OUT, ANOS_TESTE, MIN_COB, LAG_EARLY
    MIN_COB = a.min_cobertura
    LAG_EARLY = a.lag_early
    if a.saida:
        OUT = RAIZ / "pesquisas/igarss2027" / a.saida
    OUT.mkdir(parents=True, exist_ok=True)
    niv = carregar_niveis()
    if a.fim:
        niv = niv[: pd.Timestamp(a.fim) + pd.Timedelta(hours=23)]
    ANOS_TESTE = sorted(set(niv.index.year))
    for alvo in a.alvos:
        for h in a.horizontes:
            for met in a.metodos:
                for cfg in a.configs:
                    tag = f"{alvo.replace('.', '')}_h{h}_{cfg}_{met}"
                    if (OUT / f"{tag}.json").exists():
                        continue
                    t0 = time.time()
                    m, pa, pk, D = rodar(alvo, h, cfg, met, niv)
                    json.dump({"geral": m, "por_ano": pa, "picos": pk}, open(OUT / f"{tag}.json", "w"), indent=1)
                    D.round(1).to_csv(OUT / f"{tag}_pred.csv.gz")
                    print(f"{tag:35s} NSE={m['NSE']:.3f} PERS={m['PERS']:.3f} RMSE={m['RMSE_cm']:.1f} "
                          f"PERS_cheia={m.get('PERS_cheia', float('nan')):.3f} RMSE_cheia={m.get('RMSE_cheia_cm', float('nan')):.1f} "
                          f"({time.time()-t0:.0f}s)", flush=True)


if __name__ == "__main__":
    main()
