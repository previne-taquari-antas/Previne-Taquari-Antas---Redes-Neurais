#!/usr/bin/env python3
"""IGARSS 2027 - Trabalho 1: chuva in situ (A) vs IMERG (B) vs integrada (A+B).

Alvo: nível em Santa Tereza (STA.TEREZA) e Muçum (MUCUM) em t+4, t+8, t+12, t+16 h
(previsto como variação em relação ao nível atual).

Configurações usadas no artigo (v6; mesmo estado hidrológico em todas, só muda a chuva):
  N0     : sem chuva (níveis e cotas a montante)          -> controle
  A      : 57 pluviômetros telemétricos ANA, IDW por zona, até t-1 h
  B_op   : IMERG Early (meias-horas), por zona, até t-5 h  -> o que existiria em tempo real
  AB_op  : A + B_op + Early corrigido pela razão pluviômetro/Early de 30 dias (imcorr_*)
  X_EC   : X + chuva prevista do ECMWF IFS para (t, t+k], k = 3, 6, 12, 18 h (rodada publicada em t)
Histórico (não usado no artigo): B/AB com IMERG Final, lag-early 5, mlp/mlpp/lgbm (v1-v4).

v3 (--v3, resultados_v3): correções da revisão independente — ffill (sem interpolar com o futuro),
  QC de 'zero travado' nos pluviômetros, pluviômetros defasados 1 h, faltas preenchidas pela média dos
  outros postos + fração de falta nas últimas 24 h, log1p nos acumulados de chuva, corte em ±50 dp,
  zona de exclusão entre treino e ano de teste, Final com lag 1, Early com lag 5 (até t-4 h),
  previsões por semente gravadas.
v4 (--v4, resultados_v4): 2ª revisão — QC dos pluviômetros só com o passado e sem IMERG Final;
  máscaras de falta (instantânea e 24 h) para cada posto de nível; CNN e LSTM com o mesmo orçamento
  do MLP (300 épocas, paciência 20); LSTM com acesso direto a x_t; exclusão de 96 h após o ano de teste;
  picos indexados no tempo de validade (t+h); commit marcado como -dirty se o código não estiver commitado.
  Obs.: o corte ±50 é nas entradas padronizadas (desvios-padrão), não no alvo.
v5 (--v5): rede telemétrica ANA (57 postos, IDW por zona), zonas BHO6, Early com as duas meias-horas e
  só até t-5 h (--lag-early 6), validação em blocos de 30 dias ordenados pela cheia, Early corrigido
  pelos pluviômetros no integrado, 10 sementes.
v6 (--v6, resultados_v6): 3ª e 4ª revisões — exclusão pós-teste de 2x720+96 h (fator k de 30 dias sobre o
  QC de 30 dias), k propagado no máximo 30 dias, folga de 96 h entre validação e treino, fator k com
  pluviômetro e Early nas mesmas horas ((t-6, t-5]), entradas constantes no treino zeradas, gravação atômica.
  Níveis: leitura instantânea ANA na hora cheia (BRT), conferida por verificar_niveis_ana.py. Configurações *_EC: + chuva prevista do ECMWF IFS (só a rodada
  já publicada em t, pela hora real de publicação, dados/ecmwf_publicacao.csv; disponibilidade_ecmwf.py).
  IMERG Early "as-of" (red team A2): cada hora só entra nas somas se as duas meias-horas já estavam postadas no
  GES DISC em t (dados/imerg_early_disponivel.csv; disponibilidade_imerg.py); arquivos retrospectivos (antes de
  jun/2024) recebem atraso sorteado da distribuição em tempo real (semente 0); + im_atrasadas6. Integrado: k com
  48 h a mais de defasagem, aplicado às somas as-of. Níveis fracionários de MUCUM/STA.TEREZA viram NaN.
Métodos usados no artigo: mlpc (MLP 32/16), cnn, lstm; 10 sementes (v5/v6).
  v2 (resultados_v2): mlpc = MLP 32/16 com validação cronológica; mlpp = MLP com camadas
  proporcionais às entradas (2n, n); lgbm = LightGBM (não usado: só redes neurais);
  cnn = CNN 1D temporal (24 h); IMERG Early até t-4 h (--lag-early 5); pluviômetros com >= 50% de dados.
Validação: deixa-um-ano-fora (2023, 2024, 2025 até 30/09; validação cruzada, não simulação cronológica).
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
HORIZ = [4, 8, 12, 16]
NIVEIS_CM = ["MUCUM", "STA.TEREZA", "L.JOSE", "86298000", "86306000", "86447000", "86505500", "86507000"]
COTAS = ["86125500", "86430900", "86448000", "86505400"]  # cotas de reservatório (só variação)
ACUM = [1, 3, 6, 12, 24, 48]
ANOS_TESTE = [2023, 2024, 2025, 2026]
COMMIT = ""
CODIGO_HASH = ""  # sha1 de experimento.py + arquivos de dados usados (identifica a versão de cada rodada)
MIN_COB = 0.0  # cobertura mínima de um pluviômetro no período para entrar (v2: 0.5)
V3 = False      # correções da revisão (ver docstring)
V4 = False      # 2ª revisão: QC causal sem Final, máscaras de falta nos níveis, mesmo orçamento de treino, LSTM com x_t
V6 = False      # v5 + exclusão pós-teste de 720+96 h (janelas de 30 dias), folga de validação de 96 h, fator k alinhado
V5 = False      # 3ª rodada: rede telemétrica ANA por zona, validação em blocos com cheias, Early corrigido no integrado
EPOCAS, PACIENCIA = 80, 10  # CNN/LSTM na v3; v4: 300/20 como o MLP
EARLY_CSV = ""  # sufixo do CSV do Early (ex.: _p30 = todas as meias-horas)
SEEDS = (1, 2, 3)
LAG_EARLY = 6  # horas (artigo: --lag-early 6, chuva até t-5 h; na v6 ainda filtrada pela hora real de publicação)


def carregar_niveis():
    n = pd.read_csv(DADOS / "niveis_horarios_2023_2026.csv", index_col=0, parse_dates=True)
    n = n.drop(columns=[c for c in ["86472000", "86472600"] if c in n])
    if V6:  # leituras da ANA são inteiras (cm); valores fracionários (21 em STA.TEREZA, 23 em MUCUM, 2023) são derivados
        for c in ["MUCUM", "STA.TEREZA"]:
            n.loc[n[c] % 1 != 0, c] = np.nan
    return n.asfreq("1h")


def carregar_chuva_gauge(idx):
    r = pd.read_csv(RAIZ / "assets/data/chuvas_horarias.csv")
    r.index = pd.to_datetime(r.COD_SEQUENCIAL.astype(str), format="%Y%m%d%H%M")
    cols = [c for c in r.columns if c.startswith("chuva_") and r[c].notna().sum() > 1000]
    r = r[cols].reindex(idx)
    return r[[c for c in r.columns if r[c].notna().mean() >= MIN_COB]]


def qc_pluviometros(g):
    """v3: remove 'zero travado' — dia com < 1 mm no posto enquanto o IMERG Final na bacia ou
    outro posto passa de 10 mm; mês com < 30% do IMERG Final (quando este >= 60 mm).
    (O Final é usado só para limpeza histórica, nunca como entrada do modelo.)"""
    fin = pd.read_csv(DADOS / "imerg_final_zonas.csv", index_col=0, parse_dates=True)["BACIA"]
    g = g.copy()
    dia = g.resample("1D").sum(min_count=12)
    fd = fin.resample("1D").sum(min_count=12).reindex(dia.index)
    for c in g.columns:
        outros = dia.drop(columns=c).max(axis=1)
        ruim = (dia[c] < 1) & ((fd >= 10) | (outros >= 10))
        mes = g[c].resample("MS").sum(min_count=24 * 20)
        fm = fin.resample("MS").sum(min_count=24 * 20).reindex(mes.index)
        mes_ruim = (fm >= 60) & (mes < 0.3 * fm)
        dias_ruins = set(ruim[ruim].index.normalize())
        meses_ruins = set(mes_ruim[mes_ruim].index.to_period("M"))
        m = g.index.normalize().isin(list(dias_ruins)) | g.index.to_period("M").isin(list(meses_ruins))
        g.loc[m, c] = np.nan
    return g


def qc_pluviometros_causal(g):
    """v4: QC só com o passado e sem IMERG Final. Na hora t o valor do posto é descartado se
    (a) nas 24 h até t o posto soma < 1 mm enquanto outro posto soma >= 10 mm, ou
    (b) nos 30 dias até t o posto soma < 30% da média dos outros postos (quando esta >= 60 mm)."""
    g = g.copy()
    s24 = g.rolling(24, min_periods=12).sum()
    s30 = g.rolling(720, min_periods=480).sum()
    ruins = {}
    for c in g.columns:
        o24 = s24.drop(columns=c).max(axis=1)
        o30 = s30.drop(columns=c).mean(axis=1)
        ruins[c] = ((s24[c] < 1) & (o24 >= 10)) | ((o30 >= 60) & (s30[c] < 0.3 * o30))
    for c in g.columns:
        g.loc[ruins[c].values, c] = np.nan
    return g


def qc_rede_ana(g, xy):
    """v5: QC causal da rede telemétrica. Na hora t o valor de um posto é descartado se
    (a) valor horário > 120 mm; (b) nas 24 h até t soma < 1 mm enquanto a mediana dos vizinhos (<= 30 km) soma >= 10 mm;
    (c) nos 30 dias até t soma < 30% da mediana dos vizinhos (quando esta >= 60 mm); (d) 72 h seguidas com o mesmo valor > 0."""
    g = g.where((g >= 0) & (g <= 120))
    s24 = g.rolling(24, min_periods=12).sum()
    s30 = g.rolling(720, min_periods=480).sum()
    cods = list(g.columns)
    for c in cods:
        d = np.hypot((xy.loc[cods, "lon"] - xy.loc[c, "lon"]) * 97.4, (xy.loc[cods, "lat"] - xy.loc[c, "lat"]) * 110.6)
        viz = [k for k in cods if k != c and d[k] <= 30]
        if len(viz) == 0:
            continue
        o24, o30 = s24[viz].median(axis=1), s30[viz].median(axis=1)
        trav = (g[c].diff().abs() < 1e-9) & (g[c] > 0)
        trav = trav.rolling(72, min_periods=72).sum() >= 71
        ruim = ((s24[c] < 1) & (o24 >= 10)) | ((o30 >= 60) & (s30[c] < 0.3 * o30)) | trav
        g.loc[ruim.values, c] = np.nan
    return g


def chuva_zonas_ana(idx):
    """v5: média areal horária por zona (mesmas 5 zonas do IMERG + bacia) por IDW (p=2) dos postos
    telemétricos disponíveis em cada hora, numa grade de 0,05°. Retorna (zonas, nº de postos válidos)."""
    from shapely.geometry import shape, Point
    xy = pd.read_csv(DADOS / "ana_postos.csv", dtype={"codigo": str}).set_index("codigo")
    g = pd.read_csv(DADOS / "ana_chuva_horaria.csv", index_col=0, parse_dates=True).reindex(idx)
    g.columns = [str(c) for c in g.columns]
    xy = xy.loc[[c for c in g.columns if c in xy.index]]
    g = qc_rede_ana(g[list(xy.index)], xy)
    zs = json.load(open(DADOS / "zonas_v5.geojson"))["features"]
    nomes = [z["properties"]["subbasin_id"] for z in zs]
    pts, zona = [], []
    for k, z in enumerate(zs):
        geo = shape(z["geometry"]); x0, y0, x1, y1 = geo.bounds
        for lon in np.arange(x0, x1, 0.05) + 0.025:
            for lat in np.arange(y0, y1, 0.05) + 0.025:
                if geo.contains(Point(lon, lat)):
                    pts.append((lon, lat)); zona.append(k)
    pts, zona = np.array(pts), np.array(zona)
    dx = (pts[:, None, 0] - xy.lon.values[None]) * 97.4
    dy = (pts[:, None, 1] - xy.lat.values[None]) * 110.6
    w0 = 1 / np.maximum(np.hypot(dx, dy), 1.0) ** 2              # pontos x postos
    V = g.values; M = ~np.isnan(V); V0 = np.nan_to_num(V)
    campo = (V0 @ w0.T) / np.where(M @ w0.T > 0, M @ w0.T, np.nan)  # horas x pontos
    Z = pd.DataFrame({n: np.nanmean(campo[:, zona == k], axis=1) for k, n in enumerate(nomes)}, index=idx)
    Z["BACIA"] = np.nanmean(campo, axis=1)
    return Z, pd.Series(M.sum(axis=1), index=idx)


LAG_EC = 9          # h: v5 — latência fixa. v6 usa o horário real de publicação (dados/ecmwf_publicacao.csv)
IDADE_MAX_EC = 24   # h: idade máxima da rodada em t (passos até 42 h - janela de 18 h)
JANELAS_EC = [3, 6, 12, 18]


def chuva_ecmwf(idx):
    """Chuva PREVISTA pelo ECMWF IFS HRES para (t, t+k], k em JANELAS_EC, por zona, usando só a rodada mais recente
    já publicada em t (base <= t - LAG_EC). O acumulado de 3 em 3 h é interpolado linearmente por hora.
    Antes de 12/07/2023 (início do arquivo aberto) as variáveis ficam vazias e ec_falta = 1."""
    T = pd.read_csv(DADOS / "ecmwf_tp_zonas.csv", parse_dates=["base"])
    T = T[T["base"] >= "2023-07-12"]  # início do arquivo contínuo (GCS); rodadas avulsas de jan/2023 ficam fora
    T["base"] = T["base"] - pd.Timedelta(hours=3)  # UTC -> BRT (índice dos níveis está em UTC-3)
    zonas = [c for c in T.columns if c not in ("base", "passo_h")]
    passos = np.arange(0, 43)
    cum, ult = {}, {}
    for b, g in T.groupby("base"):
        g = g.set_index("passo_h")[zonas].reindex(range(0, 43, 3))
        g.loc[0] = 0.0
        g = g.interpolate(limit_area="inside")
        validos = g.dropna().index
        if len(validos) < 2:
            continue
        g = g.loc[:validos.max()]
        cum[b] = np.stack([np.interp(passos, g.index.values, np.maximum.accumulate(g[z].values)) for z in zonas], 1)
        ult[b] = int(validos.max())  # último passo com dado (interp não extrapola além dele)
    bases = np.array(sorted(cum), dtype="datetime64[ns]")
    kmax = max(JANELAS_EC)
    out = np.full((len(idx), len(zonas), len(JANELAS_EC)), np.nan)
    idade = np.full(len(idx), np.nan)
    tv = idx.values.astype("datetime64[ns]")
    if V6:  # rodada usada = a de base mais recente cujo arquivo já estava publicado em t (Last-Modified real)
        pub = pd.read_csv(DADOS / "ecmwf_publicacao.csv", parse_dates=["base", "publicado"]).dropna(subset=["publicado"])
        pub = pub.assign(base=pub.base - pd.Timedelta(hours=3), publicado=pub.publicado - pd.Timedelta(hours=3))  # BRT
        pub = pub[pub.base.isin(pd.DatetimeIndex(bases))].sort_values("publicado")
        disp = pub.publicado.values.astype("datetime64[ns]")
        melhor = np.maximum.accumulate(pub.base.values.astype("datetime64[ns]"))  # base mais recente já publicada
        j = np.searchsorted(disp, tv, side="right") - 1
        pos = np.where(j >= 0, np.searchsorted(bases, melhor[np.maximum(j, 0)]), -1)
    else:
        pos = np.searchsorted(bases, tv - np.timedelta64(LAG_EC, "h"), side="right") - 1
    for i, p in enumerate(pos):
        if p < 0:
            continue
        b = pd.Timestamp(bases[p])
        a = int((tv[i] - bases[p]) / np.timedelta64(1, "h"))
        if a > IDADE_MAX_EC or a + kmax > ult[b]:
            continue
        C = cum[b]
        for j, k in enumerate(JANELAS_EC):
            out[i, :, j] = C[a + k] - C[a]
        idade[i] = a
    f = {}
    for zi, z in enumerate(zonas):
        for j, k in enumerate(JANELAS_EC):
            if z == "BACIA" or k in (6, 12, 18):
                f[f"ec_{z}_f{k}"] = np.log1p(np.maximum(out[:, zi, j], 0))
    f["ec_idade"] = idade
    f["ec_falta"] = np.isnan(idade).astype(float)
    return pd.DataFrame(f, index=idx)


def early_asof(idx, lag):
    """v6: IMERG Early como um sistema operacional o veria em t. Janelas ancoradas como na v5 (hora H = [H, H+1),
    deslocada `lag` h), mas cada hora só entra se as suas duas meias-horas já estavam postadas no GES DISC em t
    (dados/imerg_early_disponivel.csv). Para arquivos de reprocessamento retrospectivo (postados > 48 h depois, antes
    de jun/2024) sorteia-se, com semente fixa, um atraso da distribuição observada em tempo real.
    Retorna (somas por zona e janela, nº de horas atrasadas entre as 6 mais recentes da janela)."""
    im = pd.read_csv(DADOS / f"imerg_early_zonas{EARLY_CSV}.csv", index_col=0, parse_dates=True).reindex(idx)
    D = pd.read_csv(DADOS / "imerg_early_disponivel.csv", parse_dates=["inicio_utc", "disponivel_utc"])
    D["hora"] = (D.inicio_utc - pd.Timedelta(hours=3)).dt.floor("h")          # rótulo BRT da hora (início)
    rt = D[~D.retro]
    rng = np.random.default_rng(0)
    atraso = np.where(D.retro, rng.choice(rt.atraso_h.values, len(D)), D.atraso_h.values)
    D["disp"] = D.inicio_utc - pd.Timedelta(hours=3) + pd.to_timedelta(atraso, unit="h")  # atraso_h é medido a partir do início da meia-hora
    H = D.groupby("hora").agg(disp=("disp", "max"), n=("disp", "size"))
    H.loc[H.n < 2, "disp"] = pd.Timestamp.max  # hora sem as duas meias-horas no GES DISC: nunca disponível
    disp = H.disp.reindex(idx).fillna(pd.Timestamp.max)
    t_ok = np.ceil((disp - idx[0]) / pd.Timedelta(hours=1)).clip(upper=len(idx) + 10).values  # 1º t (posição) em que a hora entra
    pos = np.arange(len(idx))
    atrasada = t_ok > pos + lag                                                  # hora H não estava pronta em t = H + lag
    out, nat = {}, np.zeros(len(idx))
    for z in im.columns:
        v = im[z].values
        AC = acumulados(im[z], "x", lag)
        for w in ACUM:
            A = AC[f"x_a{w}"].values.copy()
            for Hp in np.where(atrasada & ~np.isnan(v))[0]:
                t0, t1 = Hp + lag, min(Hp + lag + w - 1, int(t_ok[Hp]) - 1, len(idx) - 1)
                if t1 >= t0:
                    A[t0:t1 + 1] -= v[Hp]
            out[(z, w)] = np.maximum(A, 0)
    for Hp in np.where(atrasada)[0]:  # nº de horas da janela [t-lag-5, t-lag] ainda não postadas em t
        t0, t1 = Hp + lag, min(Hp + lag + 5, int(t_ok[Hp]) - 1, len(idx) - 1)
        if t1 >= t0:
            nat[t0:t1 + 1] += 1
    return out, nat


def acumulados(s, prefixo, lag=0):
    """Acumulados móveis terminando em t-lag (lag simula latência)."""
    s = s.shift(lag) if lag else s
    return pd.DataFrame({f"{prefixo}_a{h}": s.rolling(h, min_periods=max(1, h // 2)).sum() for h in ACUM})


def montar_features(niv, config):
    f = {}
    preencher = (lambda x: x.ffill(limit=3)) if V3 else (lambda x: x.interpolate(limit=3))  # v3: só passado
    rlog = (lambda d: np.log1p(d.clip(lower=0))) if V3 else (lambda d: d)  # v3: log1p nos acumulados de chuva
    for c in NIVEIS_CM:
        x = preencher(niv[c])
        if V4:  # máscara de falta: o modelo sabe quando o posto parou (ex.: sensor saturado na cheia)
            f[f"{c}_falta"] = niv[c].isna().astype(float)
            f[f"{c}_falta24"] = niv[c].isna().astype(float).rolling(24, min_periods=1).mean()
        f[f"{c}_n"] = x
        for d in [1, 2, 4, 8]:
            f[f"{c}_d{d}"] = x - x.shift(d)
    for c in COTAS:
        x = preencher(niv[c])
        for d in [1, 4]:
            f[f"{c}_d{d}"] = x - x.shift(d)
    F = pd.DataFrame(f, index=niv.index)
    partes = [F]
    if "A" in config and V5:  # rede telemétrica ANA, mesma estrutura de variáveis do IMERG (zonas + bacia)
        Z, nok = chuva_zonas_ana(niv.index)
        Z, nok = Z.shift(1), nok.shift(1)  # rótulo H = chuva de (H-1, H] (hora-final); shift(1) -> só até t-1 h (1 h conservador)
        for z in Z.columns:
            a = rlog(acumulados(Z[z], f"pl_{z}"))
            partes.append(a if z == "BACIA" else a[[f"pl_{z}_a6", f"pl_{z}_a24", f"pl_{z}_a48"]])
        partes.append(pd.DataFrame({"pl_nok": nok, "pl_falta24": Z["BACIA"].isna().astype(float).rolling(24, min_periods=1).mean()}, index=niv.index))
    elif "A" in config and V3:
        g = (qc_pluviometros_causal if V4 else qc_pluviometros)(carregar_chuva_gauge(niv.index)).shift(1)  # rótulo pode ir até H+45 min -> usa só até t-1
        falta = g.isna()
        gi = g.apply(lambda col: col.fillna(g.drop(columns=col.name).mean(axis=1)))  # preenche pela média dos outros postos
        partes.append(rlog(acumulados(gi.mean(axis=1), "pluvio_med")))
        for c in g.columns:
            partes.append(rlog(acumulados(gi[c], c)[[f"{c}_a6", f"{c}_a24"]]))
            partes.append(pd.DataFrame({f"{c}_falta": falta[c].rolling(24, min_periods=1).mean()}, index=niv.index))
    elif "A" in config:
        g = carregar_chuva_gauge(niv.index)
        media = g.mean(axis=1)  # média das estações disponíveis
        partes.append(acumulados(media, "pluvio_med"))
        for c in g.columns:
            partes.append(acumulados(g[c], c)[[f"{c}_a6", f"{c}_a24"]])
        partes.append(pd.DataFrame({"pluvio_n_ok": g.notna().sum(axis=1)}, index=niv.index))
    for tag, prod, lag in [("B", "final", 1 if V3 else 0), ("Bop", "early", LAG_EARLY)]:
        usar = ("B" in config and "op" not in config and tag == "B") or ("op" in config and tag == "Bop")
        if not usar:
            continue
        suf = EARLY_CSV if prod == "early" else ""
        im = pd.read_csv(DADOS / f"imerg_{prod}_zonas{suf}.csv", index_col=0, parse_dates=True).reindex(niv.index)
        if V6 and tag == "Bop":
            somas, nat = early_asof(niv.index, lag)
            for z in im.columns:
                ws = ACUM if z == "BACIA" else [6, 24, 48]
                partes.append(pd.DataFrame({f"im_{z}_a{w}": np.log1p(somas[(z, w)]) for w in ws}, index=niv.index))
            partes.append(pd.DataFrame({"im_atrasadas6": nat}, index=niv.index))
            continue
        for z in im.columns:
            a = rlog(acumulados(im[z], f"im_{z}", lag))
            partes.append(a if z == "BACIA" else a[[f"im_{z}_a6", f"im_{z}_a24", f"im_{z}_a48"]])
    if V5 and "A" in config and "op" in config:
        # integrado: Early corrigido de forma causal pela razão rede/Early dos últimos 30 dias (ambos já disponíveis em t)
        e = pd.read_csv(DADOS / f"imerg_early_zonas{EARLY_CSV}.csv", index_col=0, parse_dates=True).reindex(niv.index)["BACIA"].shift(LAG_EARLY)
        # v6: mesmas horas do Early. ANA rotula pelo fim da hora (H = (H-1, H]) e já tem shift(1); Early rotula pelo
        # início (H = [H, H+1)) com shift(LAG_EARLY). shift(LAG_EARLY-2) a mais na ANA -> ambos cobrem (t-6, t-5].
        p = Z["BACIA"].shift(LAG_EARLY - 2) if V6 else Z["BACIA"]
        m = e.notna() & p.notna()
        k = (p.where(m).rolling(720, min_periods=360).sum() / e.where(m).rolling(720, min_periods=360).sum()).clip(1 / 3, 3)
        k = k.ffill(limit=720 if V6 else None).fillna(1)  # v6: k não se propaga por mais de 30 dias sem dado
        if V6:  # k calculado só com horas de >= 48 h atrás (já postadas) e aplicado às somas do Early disponíveis em t
            k = k.shift(48).fillna(1)
            somas, _ = early_asof(niv.index, LAG_EARLY)
            partes.append(pd.DataFrame({f"imcorr_BACIA_a{w}": np.log1p(k.values * somas[("BACIA", w)]) for w in ACUM}, index=niv.index))
        else:
            partes.append(rlog(acumulados(e * k, "imcorr_BACIA")))
        partes.append(pd.DataFrame({"imcorr_k": np.log(k)}, index=niv.index))
    if "EC" in config:  # chuva prevista pelo ECMWF (modelo europeu), só a rodada já publicada em t
        partes.append(chuva_ecmwf(niv.index))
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
            s.o = nn.Sequential(nn.Linear(32 + (nin if V4 else 0), 16), nn.ReLU(), nn.Linear(16, 1))
        def forward(s, x):
            h, _ = s.l(x)
            z = torch.cat([h[:, -1], x[:, -1]], 1) if V4 else h[:, -1]  # v4: acesso direto a x_t
            return s.o(z).squeeze(-1)

    net = Net(Xtr.shape[2])
    opt = torch.optim.Adam(net.parameters(), 1e-3, weight_decay=1e-5)
    Xt, yt = torch.tensor(Xtr, dtype=torch.float32), torch.tensor(ytr, dtype=torch.float32)
    Xv, yv = torch.tensor(Xva, dtype=torch.float32), torch.tensor(yva, dtype=torch.float32)
    best, best_state, pac = 1e18, None, 0
    for ep in range(EPOCAS):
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
            if pac >= PACIENCIA:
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
    for ep in range(EPOCAS):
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
            if pac >= PACIENCIA:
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


def rodar(alvo, h, config, metodo, niv, seeds=None, seq=24):
    seeds = seeds or SEEDS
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
        if V3:  # zona de exclusão: alvo do treino não pode cair no ano de teste, nem janelas de 48 h o atravessarem
            ini, fim_ = X.index[ano == teste].min(), X.index[ano == teste].max()
            gap = (X.index >= ini - pd.Timedelta(hours=h + 1)) & (X.index <= fim_ + pd.Timedelta(hours=(2 * 720 + 96) if V6 else 96 if V4 else 72))  # v6: k (720 h) sobre QC (720 h)
            tr_mask = tr_mask & ~gap
        mu, sd = X[tr_mask].mean(), X[tr_mask].std().replace(0, 1)
        Xn = ((X - mu) / sd).fillna(0).clip(-50 if V3 else -10, 50 if V3 else 10).values.astype(np.float32)
        if V6:  # entrada constante no treino (ex.: ec_falta quando o teste é 2023) não tem peso treinado -> zera
            Xn[:, (X[tr_mask].std().fillna(0) == 0).values] = 0
        ysd = float(y[tr_mask].std())
        pos = np.arange(len(X))
        itr = pos[tr_mask.values & (pos >= seq)]
        ite = pos[te_mask.values & (pos >= seq)]
        if V5:
            # validação em blocos de 30 dias do treino, escolhidos pela cheia de cada bloco (só dados de treino):
            # ordena os blocos pelo nível máximo e manda 1 de cada 7 (posições 3, 10, 17...) para a validação, de modo
            # que ela tenha cheias sem tirar as 3 maiores do treino; folga entre treino e validação de 48 h (v5) / 96 h (v6)
            t_ = X.index[itr]; b_ = ((t_ - t_[0]) // pd.Timedelta(days=30)).values
            mx = pd.Series(atual.values[itr]).groupby(b_).max().sort_values(ascending=False)
            bval = set(mx.index[3::7])
            ev = np.isin(b_, list(bval))
            tv = pd.Series(ev.astype(float), index=t_).reindex(X.index).fillna(0)
            perto = tv.rolling(193 if V6 else 97, center=True, min_periods=1).max().reindex(t_).values > 0
            iv, itr2 = itr[ev], itr[~ev & ~perto]
        else:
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
        Dt = pd.DataFrame({"obs": fut.values[ite], "atual": atual.values[ite],
                           "prev": atual.values[ite] + pm, "ano_teste": teste}, index=X.index[ite])
        for s_, p_ in zip(seeds, P):
            Dt[f"prev_s{s_}"] = atual.values[ite] + p_ * ysd
        preds.append(Dt)
    D = pd.concat(preds)
    m = metricas(D.obs.values, D.prev.values, D.atual.values, limiar)
    m.update({"alvo": alvo, "horizonte_h": h, "config": config, "metodo": metodo, "limiar_P95_cm": limiar,
              "n_features": X.shape[1], "v3": V3, "v4": V4, "v5": V5, "v6": V6, "epocas": EPOCAS, "paciencia": PACIENCIA, "lag_early": LAG_EARLY, "early_csv": EARLY_CSV, "min_cob": MIN_COB,
              "seeds": list(seeds), "commit": COMMIT, "codigo_hash": CODIGO_HASH})
    m["PERS_sementes"] = [float(pers(D.obs.values, D[c].values, D.atual.values)) for c in D if c.startswith("prev_s")]
    por_ano = {int(a): metricas(g.obs.values, g.prev.values, g.atual.values, limiar) for a, g in D.groupby("ano_teste")}
    picos = eventos_pico(D.index + (pd.Timedelta(hours=h) if V4 else pd.Timedelta(0)), D.obs.values, D.prev.values, limiar)
    return m, por_ano, picos, D


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--alvos", nargs="+", default=["STA.TEREZA", "MUCUM"])
    ap.add_argument("--horizontes", nargs="+", type=int, default=HORIZ)
    ap.add_argument("--configs", nargs="+", default=["N0", "A"])
    ap.add_argument("--metodos", nargs="+", default=["mlp", "lstm"])
    ap.add_argument("--fim", default=None, help="corta a série (ex.: 2025-09-30, fim do IMERG Final V07)")
    ap.add_argument("--saida", default=None, help="pasta de resultados (padrão: resultados)")
    ap.add_argument("--v3", action="store_true", help="aplica as correções da revisão")
    ap.add_argument("--v4", action="store_true", help="v3 + correções da 2ª revisão (implica --v3)")
    ap.add_argument("--v6", action="store_true", help="v5 + correções da 3ª revisão (exclusão 816 h, folga 96 h, k alinhado)")
    ap.add_argument("--v5", action="store_true", help="v4 + rede ANA por zona, validação em blocos com cheias, Early corrigido no integrado")
    ap.add_argument("--early-csv", default="", help="sufixo do CSV do Early (ex.: _p30)")
    ap.add_argument("--sementes", type=int, default=3)
    ap.add_argument("--lag-early", type=int, default=6, help="atraso do IMERG Early em horas (artigo: 6; v2: 5)")
    ap.add_argument("--min-cobertura", type=float, default=0.0, help="cobertura mínima de um pluviômetro (v2: 0.5)")
    a = ap.parse_args()
    global CODIGO_HASH, V6, OUT, ANOS_TESTE, MIN_COB, LAG_EARLY, V3, V4, V5, EARLY_CSV, SEEDS, COMMIT, EPOCAS, PACIENCIA
    V6 = a.v6
    V5 = a.v5 or V6
    V4 = a.v4 or V5
    V3, EARLY_CSV, SEEDS = a.v3 or V4, a.early_csv, tuple(range(1, a.sementes + 1))
    if V4:
        EPOCAS, PACIENCIA = 300, 20
    import subprocess
    COMMIT = subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True, cwd=RAIZ).stdout.strip()
    if subprocess.run(["git", "diff", "--quiet", "HEAD", "--", "codigo_python/11_igarss2027"], cwd=RAIZ).returncode:
        COMMIT += "-dirty"
    import hashlib
    hs = hashlib.sha1(Path(__file__).read_bytes())
    for arq in ["niveis_horarios_2023_2026.csv", "ana_chuva_horaria.csv", "ana_postos.csv", "zonas_v5.geojson",
                f"imerg_early_zonas{a.early_csv}.csv", "ecmwf_tp_zonas.csv", "ecmwf_publicacao.csv", "imerg_early_disponivel.csv"]:
        if (DADOS / arq).exists():
            hs.update((DADOS / arq).read_bytes())
    CODIGO_HASH = hs.hexdigest()[:12]
    MIN_COB = a.min_cobertura
    LAG_EARLY = a.lag_early
    if a.saida:
        OUT = RAIZ / "pesquisas/igarss2027" / a.saida
    OUT.mkdir(parents=True, exist_ok=True)
    niv = carregar_niveis()
    if a.fim:
        niv = niv[: pd.Timestamp(a.fim) + pd.Timedelta(hours=23)]
    ANOS_TESTE = sorted(set(niv.index.year))

    def pronta(tag):
        """Rodada só conta como pronta se o JSON abre, tem o mesmo código e dados (hash) e a previsão existe."""
        try:
            g = json.load(open(OUT / f"{tag}.json"))["geral"]
        except Exception:
            return False
        return g.get("v6") == V6 and g.get("codigo_hash") == CODIGO_HASH and (OUT / f"{tag}_pred.csv.gz").exists()
    for alvo in a.alvos:
        for h in a.horizontes:
            for met in a.metodos:
                for cfg in a.configs:
                    tag = f"{alvo.replace('.', '')}_h{h}_{cfg}_{met}"
                    if pronta(tag):
                        continue
                    t0 = time.time()
                    m, pa, pk, D = rodar(alvo, h, cfg, met, niv)
                    # grava a previsão e só depois o JSON, de forma atômica: rodada interrompida nunca parece pronta
                    tmp = OUT / f"{tag}_pred.tmp.csv.gz"
                    D.round(1).to_csv(tmp); tmp.replace(OUT / f"{tag}_pred.csv.gz")
                    tmp = OUT / f"{tag}.json.tmp"
                    json.dump({"geral": m, "por_ano": pa, "picos": pk}, open(tmp, "w"), indent=1); tmp.replace(OUT / f"{tag}.json")
                    print(f"{tag:35s} NSE={m['NSE']:.3f} PERS={m['PERS']:.3f} RMSE={m['RMSE_cm']:.1f} "
                          f"PERS_cheia={m.get('PERS_cheia', float('nan')):.3f} RMSE_cheia={m.get('RMSE_cheia_cm', float('nan')):.1f} "
                          f"({time.time()-t0:.0f}s)", flush=True)


if __name__ == "__main__":
    main()
