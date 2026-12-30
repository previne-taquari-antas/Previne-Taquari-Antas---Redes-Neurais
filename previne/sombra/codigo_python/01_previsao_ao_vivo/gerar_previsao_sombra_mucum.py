#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Robô em SOMBRA — RNAs v2 de Muçum (4 h e 8 h com estações a montante).

Não altera o feed público (previsao_ao_vivo_mucum.json). Roda de hora em hora,
grava previsao_sombra_mucum.json e um histórico permanente
(historico_previsao_sombra_mucum.jsonl) para comparar com o observado antes de
qualquer promoção ao site.

Contrato dos modelos: assets/data/mucum_modelos_sombra.json. Diferenças em
relação ao robô principal, exigidas pelo treino v2:
  * chuva "media_dos_acumulados_por_posto": acumulado de k horas por posto só
    se as k horas existem; média dos postos com valor; chuva da hora H = soma
    das leituras com carimbo em (H-1h, H];
  * limites mínimo/máximo por estação (barragens em cota absoluta);
  * controle de qualidade ao vivo: leitura <= 0, erro de bit (~16384 em régua
    < 50 m) e sensor travado (>= 6 h com o mesmo valor enquanto Muçum varia
    > 30 cm) viram dado ausente;
  * hierarquia de reserva por horizonte: usa o primeiro nível com todas as
    entradas e base com antecedência suficiente; publica o nível usado e o motivo;
  * faixa de incerteza (E95 da auditoria por situação: subida / >= 1500 cm / geral);
  * (18/11/2026) modelos lineares (tipo_modelo = "linear": intercepto + coeficientes, sem .mat) e
    entrada "chuva_exp_idw" (IDW posto -> sub-bacia com pesos fixos, média por área, filtro
    exponencial de 12 h) com o QC diário de chuva da v2 sobre `qc_chuva_postos`: reserva v4 de
    Muçum para horas sem a Linha José Júlio (4/8 h só registro, nível 0; 12 h novo horizonte).
  * (24/11/2026) receita final v4 (tipo_modelo = "mistura"): peso_xgb x xgboost raso (árvores em JSON,
    avaliadas em Python puro, faltantes permitidos) + (1 - peso_xgb) x 1º ridge da cascata com entradas
    completas; entradas novas "mm3_nivel" (média das 3 últimas variações horárias, >= 2) e "chuva_area"
    (chuva média por área de uma região do contrato, IDW de todos os postos com dado na hora; op acum / dif / exp).
  * (25/11/2026) versão final v4t (mistura com "ml" e "pistas"): chuva por sub-bacia com TODOS os postos (ANA +
    CEMADEN ao vivo pelo mapa interativo; QC diário conjunto), guardada entre rodadas em estado_chuva_subbacias_mucum.csv
    (35 dias, para o balde de umidade do solo); entradas "pista" (índice de chegada, balde PDM50, postos a montante,
    nowcast dos pluviômetros; mucum_pistas_v4t.py) e "chuva_area" com fonte_chuva = "v4t"; parte de aprendizado de
    máquina = média de componentes (árvores .npz, GRU em numpy, árvores JSON antigas).
  * (08/12/2026) Santa Tereza v4t (mesma estrutura do Muçum): ridge com imputação + indicador de falta
    (linear "ridge_imp": faltante -> média do treino + coluna 0/1, padronização com corte em ±8; opcionalmente
    preenche Linha José Júlio por outro ridge antes), chuva_area op "ef" (acumulado x API 168 h / norma) e
    "exige_estacoes" (nível da mistura que só vale com aquelas estações na hora-base). O contrato pode ler o
    estado de chuva do Muçum sem regravá-lo ("estado_chuva_csv", "gravar_estado_chuva": false).
O mesmo script atende Santa Tereza: `--contrato assets/data/santa_tereza_modelos_sombra.json`
(o contrato define "alvo", "saida_json" e "historico_jsonl").
EXPERIMENTAL — não é alerta oficial.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import importlib.util
import json
import os
import sys
import time
import xml.etree.ElementTree as ET

AQUI = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("robo_mucum", os.path.join(AQUI, "gerar_previsao_ao_vivo_mucum.py"))
R = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(R)

RAIZ = R.RAIZ
CONTRATO = os.path.join(RAIZ, "assets", "data", "mucum_modelos_sombra.json")
SAIDA = os.path.join(RAIZ, "previsao_sombra_mucum.json")
HISTORICO = os.path.join(RAIZ, "historico_previsao_sombra_mucum.jsonl")
ALVO = R.ALVO
PRAZO_ANA_S = 240       # 85 postos, 8 em paralelo, 15 s x 2 tentativas; 120 s deixava ~1/3 sem resposta (22/12)
CHUVA_RECENTE_H = 3      # posto conta como "com chuva" se tem leitura válida nas últimas 3 h (a ANA atrasa 1-2 h)
DIAS_JANELA = 4          # lags até 24 h + chuva 48 h + diferença 24/48 h
TRAVADO_H = 6
TRAVADO_VARIACAO_ALVO_CM = 30.0
REGIOES_CHUVA = {}       # contrato['regioes_chuva'] (receita v4)
POSTOS_IDW = []          # contrato['postos_chuva_idw']
_CACHE_AREA = {}
_specpv = importlib.util.spec_from_file_location("mucum_pistas_v4t", os.path.join(AQUI, "mucum_pistas_v4t.py"))
PV = importlib.util.module_from_spec(_specpv)
_specpv.loader.exec_module(PV)
ESTADO_CHUVA = os.path.join(RAIZ, "estado_chuva_subbacias_mucum.csv")
CEMADEN_URL = "https://mapservices.cemaden.gov.br/MapaInterativoWS/resources/horario/{id}/{horas}"
PISTAS = None            # PV.Pistas da versão final v4t (contrato com "pistas") ou None
CHUVA_V4T = None         # grade horária da chuva por sub-bacia: {"horas", "idx", "S"}
_CACHE_V4T = {}
_CACHE_PISTAS = {}
_ARQ = {}


def coletar_limitado(itens, coletar, limite_s, workers=8):
    """Uma fonte lenta nao impede a emissao dos modelos com dados completos.

    Resultados fora do prazo permanecem ausentes. Nao se usam zeros, valores
    antigos ou preenchimento de lacunas para substituir a coleta encerrada.
    """
    from concurrent.futures import ThreadPoolExecutor, wait
    pool = ThreadPoolExecutor(max_workers=workers)
    futuros = {pool.submit(coletar, item): item for item in itens}
    concluidos, pendentes = wait(futuros, timeout=limite_s)
    dados, ausentes = {}, []
    for futuro in concluidos:
        item = futuros[futuro]
        try:
            dados[item] = futuro.result()
        except Exception as erro:
            ausentes.append(item)
            print(f"[coleta sombra {item}] erro: {erro}")
    for futuro in pendentes:
        futuro.cancel()
        ausentes.append(futuros[futuro])
    # O context manager esperaria toda a fila, anulando o limite da rodada.
    # Requisicoes ja iniciadas terminam sob seus proprios timeouts de rede.
    pool.shutdown(wait=False, cancel_futures=True)
    return dados, sorted(ausentes)


# ---------------------------------------------------------------- leitura ANA
def _parse_xml(xml):
    root = ET.fromstring(xml)
    linhas = [row for row in root.iter()]
    if not any(_campo(r, "DataHora") for r in linhas) and (root.text or "").strip().startswith("<"):
        linhas = list(ET.fromstring(root.text).iter())
    return linhas


def _campo(row, nome):
    for ch in row:
        if R._local(ch.tag) == nome:
            return (ch.text or "").strip()
    return None


def series_da_resposta(xml):
    """(nível em hora cheia exata, chuva por hora com rótulo (H-1, H])."""
    niveis, chuva = {}, {}
    for row in _parse_xml(xml):
        dh = _campo(row, "DataHora")
        if not dh:
            continue
        t = R._parse_hora(dh)
        if t is None:
            continue
        nv = _campo(row, "Nivel")
        if nv not in (None, "") and t.minute == 0 and t.second == 0:
            try:
                niveis[t] = float(nv.replace(",", "."))
            except ValueError:
                pass
        ch = _campo(row, "Chuva")
        if ch not in (None, ""):
            try:
                v = float(ch.replace(",", "."))
            except ValueError:
                continue
            if v < 0 or v > 100:
                continue
            hora = t if (t.minute == 0 and t.second == 0) else t.replace(minute=0, second=0, microsecond=0) + dt.timedelta(hours=1)
            chuva[hora] = chuva.get(hora, 0.0) + v
    return niveis, chuva


def _serie_nivel_ou_chuva(xml):
    """aceita a resposta se tiver nível OU chuva (posto só pluviométrico não pode virar 'sem resposta')"""
    serie, nbytes, ultima = R._serie_de_xml(xml)
    if serie:
        return serie, nbytes, ultima
    return R._serie_chuva_de_xml(xml)


def baixar(cod, dias=None):
    xml = R._obter_xml_ana(cod, dias or DIAS_JANELA, R.ANA_TIMEOUT_NIVEL_S, R.ANA_RETRIES_NIVEL, _serie_nivel_ou_chuva, "ANA sombra")
    if xml is None:
        return {}, {}
    return series_da_resposta(xml)



def recuperar_niveis_reais_mucum(niveis, agora):
    """Recupera somente observações reais de hora cheia, nunca interpola."""
    import urllib.request
    cod = "86510000"
    if ALVO != cod:
        return []
    serie = niveis.setdefault(cod, {})
    fim = agora.replace(minute=0, second=0, microsecond=0)
    horas = {fim - dt.timedelta(hours=k) for k in range(1, 25)}
    recuperadas = []
    def incorporar(pares, origem):
        for t, v in pares:
            if t in horas and t not in serie and R.nivel_plausivel(v, cod):
                serie[t] = float(v)
                recuperadas.append({"hora": t.isoformat(timespec="minutes"), "fonte": origem})
    try:
        with open(R.ANA_NIVEIS_CACHE_SAIDA, encoding="utf-8") as f:
            cache = json.load(f)
        if cache.get("schema_version") == 1:
            incorporar(((dt.datetime.fromisoformat(t), float(v))
                        for t, v in cache.get("estacoes", {}).get(cod, [])), "cache ANA observado")
    except (OSError, ValueError, TypeError) as e:
        print(f"[MUC sombra] cache observado indisponível: {e}")
    faltam = horas - set(serie)
    if faltam:
        inicio = min(faltam)
        url = (f"{R.ANA_ESPELHO}?codEstacao={cod}&dataInicio={inicio:%d/%m/%Y}"
               f"&dataFim={fim:%d/%m/%Y}")
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "previne-robo/1.0"})
            with urllib.request.urlopen(req, timeout=R.ANA_TIMEOUT_NIVEL_S) as resp:
                extras, _ = series_da_resposta(resp.read())
            incorporar(extras.items(), "ANA espelho oficial")
        except Exception as e:
            print(f"[MUC sombra] espelho ANA indisponível: {e}")
    print("[MUC sombra] observações recuperadas:", recuperadas,
          "| horas ainda ausentes:", sorted(t.isoformat(timespec="minutes") for t in horas - set(serie)))
    return recuperadas


def series_cemaden(d):
    """Resposta do mapa interativo do CEMADEN -> chuva por hora (BRT). Como no treino (10_CHUVA_TODAS): hora do dado =
    data + horário (UTC, fim da hora) - 3 h."""
    s = {}
    for data, vals in zip(d.get("datas") or [], d.get("acumulados") or []):
        try:
            dia = dt.datetime.strptime(data, "%d/%m/%Y")
        except (TypeError, ValueError):
            continue
        for i, v in enumerate(vals or []):
            if v is None:
                continue
            try:
                v = float(v)
                h = int(str(d["horarios"][i]).rstrip("h"))
            except (TypeError, ValueError, IndexError, KeyError):
                continue
            if 0 <= v <= 100:
                s[dia + dt.timedelta(hours=h) - dt.timedelta(hours=3)] = v
    return s


def cemaden_no_ar(idestacao, timeout=12):
    """Sonda o servidor do CEMADEN com um pedido curto (3 h de um posto)."""
    import urllib.request
    try:
        req = urllib.request.Request(CEMADEN_URL.format(id=int(idestacao), horas=3), headers={"User-Agent": "previne-robo/1.0"})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            json.loads(r.read().decode("utf-8"))
        return True
    except Exception as e:      # noqa: BLE001
        print(f"[CEMADEN sondagem] erro: {e}")
        return False


def baixar_cemaden(idestacao, horas):
    import urllib.request
    url = CEMADEN_URL.format(id=int(idestacao), horas=int(horas))
    for k in range(2):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "previne-robo/1.0"})
            with urllib.request.urlopen(req, timeout=20) as r:
                return series_cemaden(json.loads(r.read().decode("utf-8")))
        except Exception as e:      # noqa: BLE001 — posto sem resposta vira posto sem dado
            print(f"[CEMADEN {idestacao}] tent={k + 1} erro: {e}")
    return {}


CEMADEN_RODADA_MIN = 30   # validade da coleta do CEMADEN que uma cidade deixa para as seguintes


def caminho_cemaden_rodada():
    return os.path.join(RAIZ, "cemaden_rodada.local.json")


def guardar_cemaden_rodada(series, agora, horas, caminho=None):
    """(30/12/2026) Deixa a resposta bruta do CEMADEN para as próximas cidades da mesma rodada: o servidor atende os 129
    postos da primeira e para de responder à mesma máquina, e as outras ficavam sem CEMADEN. Só entra posto que respondeu."""
    series = {c: s for c, s in series.items() if s}
    if not series:
        return
    caminho = caminho or caminho_cemaden_rodada()
    tmp = caminho + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as f:
        json.dump({"schema_version": 1, "coletado_em": agora.isoformat(timespec="seconds"), "horas": int(horas),
                   "postos": {c: {h.isoformat(timespec="minutes"): v for h, v in sorted(s.items())} for c, s in series.items()}},
                  f, separators=(",", ":"))
    os.replace(tmp, caminho)


def ler_cemaden_rodada(codigos, agora, horas, caminho=None):
    """Coleta deixada há no máximo CEMADEN_RODADA_MIN minutos, com pelo menos a janela pedida. Devolve (séries, coletado_em);
    ({}, None) se não serve. Posto ausente continua ausente: nunca vira zero."""
    try:
        with open(caminho or caminho_cemaden_rodada(), encoding="utf-8") as f:
            d = json.load(f)
        quando = dt.datetime.fromisoformat(d["coletado_em"])
        if d.get("schema_version") != 1 or int(d["horas"]) < horas \
                or not dt.timedelta(0) <= agora - quando <= dt.timedelta(minutes=CEMADEN_RODADA_MIN):
            return {}, None
        series = {c: {dt.datetime.fromisoformat(h): float(v) for h, v in d["postos"][c].items()} for c in codigos if c in d["postos"]}
    except (OSError, ValueError, TypeError, KeyError, AttributeError):
        return {}, None
    return (series, d["coletado_em"]) if series else ({}, None)


# ------------------------------------------------------- controle de qualidade
def qc_niveis(cod, serie, limites, alvo_serie=None):
    lim = limites.get(cod, {})
    mn, mx = float(lim.get("min", 0.0)), float(lim.get("max", R.NIVEL_PLAUSIVEL_MAX_CM))
    limpa = {}
    for t, v in serie.items():
        if v <= 0 or v < mn or v > mx:
            continue
        if mx <= 5000 and 16000 <= v <= 21384:
            continue
        limpa[t] = v
    # salto impossível (mesma regra do treino): |v - última leitura aceita| > salto_max_1h
    # é descartado até o nível voltar; só uma interrupção real da série bruta (> 3 h sem
    # leitura) refaz a âncora
    salto = lim.get("salto_max_1h")
    if salto:
        ancora, anterior = None, None
        for t in sorted(limpa):
            v = limpa[t]
            continua = anterior is not None and t - anterior <= dt.timedelta(hours=3)
            anterior = t
            if ancora is not None and continua and abs(v - ancora) > float(salto):
                limpa.pop(t)
                continue
            ancora = v
    if cod == ALVO or not limpa:
        return limpa
    horas = sorted(limpa)
    i = 0
    while i < len(horas):
        j = i
        while (j + 1 < len(horas) and horas[j + 1] - horas[j] == dt.timedelta(hours=1)
               and limpa[horas[j + 1]] == limpa[horas[i]]):
            j += 1
        if j - i + 1 >= TRAVADO_H and alvo_serie:
            vals = [alvo_serie[h] for h in horas[i:j + 1] if h in alvo_serie]
            if vals and max(vals) - min(vals) > TRAVADO_VARIACAO_ALVO_CM:
                for h in horas[i:j + 1]:
                    limpa.pop(h, None)
        i = j + 1
    return limpa


# -------------------------------------------------------------------- entradas
def _n(niveis, cod, t):
    return (niveis.get(cod) or {}).get(t)


_MONTANTE_COMPLETO = {}


def completar_montante(niveis, t):
    """(01/12/2026) Na hora em que o robô roda, a ANA quase sempre ainda não entregou a hora t dos postos a montante
    (só Muçum chega). Sem isso a cascata do v4t caía para ROB (só Muçum) e o xgboost/GRU recebiam buraco: ao vivo,
    25-30/11, erro +4/+8/+12 h de 27/58/70 cm contra 13/35/50 cm com os dados completos. Reprodução offline: estender
    a hora t de cada posto a montante pela tendência da última hora (2·N(t-1) − N(t-2)) recupera 13/39/53 cm; repetir
    N(t-1) só 23/49/58. Muçum (alvo) nunca é preenchido. Vale só para as misturas v4t; as RNAs MATLAB continuam
    recuando a hora-base.
    (23/12/2026) Até 2 h: desde 19/12 a cascata caiu para ROB em 230 de 344 rodadas porque LJJ/86497400 chegavam 2 h
    atrasados. CV 78 cheias (AUDITORIA_MUCUM_STZ_20261220/04_MONTANTE_ATRASADO): HID com montante estendido 2 h pela
    tendência ganha do ROB na mistura v4t (+8 h MAE 29,7 x 30,9, subida 54,2 x 56,0; +12 h 43,9 x 46,2, subida
    79,9 x 84,4); com 3 h empata, então o limite fica em 2 h."""
    chave = (id(niveis), t)
    if chave in _MONTANTE_COMPLETO:
        return _MONTANTE_COMPLETO[chave]
    h = lambda k: t - dt.timedelta(hours=k)
    out, preenchidos = dict(niveis), []
    for cod, serie in niveis.items():
        if cod == ALVO or not serie or t in serie:
            continue
        for atraso in (1, 2):         # última leitura em t-atraso; estende pela tendência da hora anterior a ela
            base, antes = h(atraso), h(atraso + 1)
            if base in serie and antes in serie and all(h(j) not in serie for j in range(atraso)):
                v = serie[base] - serie[antes]
                out[cod] = dict(serie)
                for j in range(atraso):
                    out[cod][h(j)] = serie[base] + (atraso - j) * v
                preenchidos.append(cod)
                break
    _MONTANTE_COMPLETO[chave] = (out, preenchidos)
    return out, preenchidos


def _acum_posto(chuva, posto, fim, janela):
    vals = [(chuva.get(posto) or {}).get(fim - dt.timedelta(hours=h)) for h in range(janela)]
    return None if any(v is None for v in vals) else float(sum(vals))


def _media_acumulados(inp, chuva, t, deslocamento=0):
    fim = t - dt.timedelta(hours=deslocamento)
    acc = [_acum_posto(chuva, p, fim, int(inp["janela_h"])) for p in inp["estacoes"]]
    acc = [a for a in acc if a is not None]
    return sum(acc) / len(acc) if acc else None


def qc_chuva_postos(chuva, postos):
    """QC diário da v2 (qc_chuva) sobre os postos baixados: total do dia (rótulo da hora) contra a mediana
    dos demais; subregistro (< 0,2 x mediana com mediana >= 15 mm) ou excesso (> 4 x mediana + 50 e > 80 mm)
    anula o dia inteiro; hora > 100 mm é anulada."""
    dia = {p: {} for p in postos}
    for p in postos:
        for h, v in (chuva.get(p) or {}).items():
            dia[p][h.date()] = dia[p].get(h.date(), 0.0) + v
    limpa = dict(chuva)
    for p in postos:
        serie = chuva.get(p) or {}
        ruins = set()
        for d, tot in dia[p].items():
            outros = sorted(dia[q][d] for q in postos if q != p and d in dia[q])
            if not outros:
                continue
            k = len(outros)
            med = outros[k // 2] if k % 2 else (outros[k // 2 - 1] + outros[k // 2]) / 2
            if (tot < 0.2 * med and med >= 15) or (tot > 4 * med + 50 and tot > 80):
                ruins.add(d)
        limpa[p] = {h: v for h, v in serie.items() if h.date() not in ruins and v <= 100}
    return limpa


def _chuva_exp_idw(inp, chuva, t):
    """Chuva média da região (IDW posto -> sub-bacia com pesos fixos, só postos com dado na hora; média ponderada
    pela área) filtrada por c_t = exp(-1/tau) c_{t-1} + p_t, desde o início da janela baixada; hora sem posto = 0."""
    import math
    postos, W, areas = inp["postos"], inp["pesos_idw_sub_x_posto"], inp["areas_km2"]
    a = math.exp(-1.0 / float(inp.get("tau_h", 12)))
    horas = [h for p in postos for h in (chuva.get(p) or {})]
    if not horas or max(horas) < t - dt.timedelta(hours=int(inp.get("horas_minimas_recentes", 3))):
        return None
    inicio = min(horas)
    if t - inicio < dt.timedelta(hours=int(inp.get("aquecimento_h", 48))):
        return None
    c, h = 0.0, inicio
    while h <= t:
        num_area = den_area = 0.0
        vals = [(j, (chuva.get(p) or {}).get(h)) for j, p in enumerate(postos)]
        vals = [(j, v) for j, v in vals if v is not None]
        if vals:
            for i, ar in enumerate(areas):
                den = sum(W[i][j] for j, _ in vals)
                if den > 0:
                    num_area += ar * sum(W[i][j] * v for j, v in vals) / den
                    den_area += ar
        c = a * c + (num_area / den_area if den_area > 0 else 0.0)
        h += dt.timedelta(hours=1)
    return c


def _media_area_hora(reg, chuva, h):
    """Chuva média ponderada pela área da região na hora h: IDW (pesos fixos sub-bacia x posto) só com os postos
    que têm dado na hora; nenhum posto com dado -> None (como a base: NaN, nunca zero)."""
    chave = (id(chuva), reg, h)
    if chave in _CACHE_AREA:
        return _CACHE_AREA[chave]
    import numpy as np
    g = REGIOES_CHUVA[reg]
    if "_W" not in g:
        g["_W"] = np.asarray(g["pesos_idw_sub_x_posto"], float)
        g["_a"] = np.asarray(g["areas_km2"], float)
    js, vs = [], []
    for j, p in enumerate(POSTOS_IDW):
        v = (chuva.get(p) or {}).get(h)
        if v is not None:
            js.append(j)
            vs.append(v)
    if not js:
        r = None
    else:
        Wj = g["_W"][:, js]
        sub = Wj @ np.asarray(vs, float) / Wj.sum(axis=1)
        r = float(sub @ g["_a"] / g["_a"].sum())
    _CACHE_AREA[chave] = r
    return r


def _acum_area(reg, chuva, fim, k):
    vals = [_media_area_hora(reg, chuva, fim - dt.timedelta(hours=i)) for i in range(k)]
    return None if any(v is None for v in vals) else float(sum(vals))


def _chuva_area(inp, chuva, t):
    reg, op = inp["regiao"], inp["op"]
    if op == "acum":
        return _acum_area(reg, chuva, t, int(inp["janela_h"]))
    if op == "dif":
        k = int(inp["janela_h"])
        a, b = _acum_area(reg, chuva, t, k), _acum_area(reg, chuva, t - dt.timedelta(hours=k), k)
        return None if None in (a, b) else a - b
    if op == "exp":
        import math
        horas = [h for p in POSTOS_IDW for h in (chuva.get(p) or {})]
        if not horas or max(horas) < t - dt.timedelta(hours=int(inp.get("horas_minimas_recentes", 3))):
            return None
        inicio = min(horas)
        if t - inicio < dt.timedelta(hours=int(inp.get("aquecimento_h", 48))):
            return None
        a, c, h = math.exp(-1.0 / float(inp["tau_h"])), 0.0, inicio
        while h <= t:
            v = _media_area_hora(reg, chuva, h)
            c = a * c + (v if v is not None else 0.0)
            h += dt.timedelta(hours=1)
        return c
    raise ValueError(f"op de chuva_area não suportada: {op}")


# ------------------------------------------- versão final v4t: chuva por sub-bacia (todos os postos) e pistas
def ler_estado_chuva(subs, caminho=None):
    """estado_chuva_subbacias_mucum.csv: 'hora;sub...' e uma linha por hora (vazio = sem posto). {hora: [valores]}"""
    import math
    caminho = caminho or ESTADO_CHUVA
    if not os.path.exists(caminho):
        return {}
    with open(caminho, encoding="utf-8") as f:
        cab = f.readline().strip().split(";")
        if cab[1:] != list(subs):
            print("estado de chuva com sub-bacias diferentes do contrato: ignorado")
            return {}
        est = {}
        for linha in f:
            p = linha.rstrip("\n").split(";")
            if len(p) != len(subs) + 1:
                continue
            try:
                est[dt.datetime.strptime(p[0], "%Y-%m-%dT%H:%M")] = [float(v) if v else math.nan for v in p[1:]]
            except ValueError:
                continue
    return est


def gravar_estado_chuva(G, subs, caminho=None):
    import numpy as np
    linhas = ["hora;" + ";".join(subs)]
    for h, row in zip(G["horas"], G["S"]):
        if np.isfinite(row).any():
            linhas.append(h.strftime("%Y-%m-%dT%H:%M") + ";" + ";".join(
                "" if not np.isfinite(v) else (f"{v:.2f}".rstrip("0").rstrip(".") or "0") for v in row))
    with open(caminho or ESTADO_CHUVA, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(linhas) + "\n")
    return len(linhas) - 1


def caminho_cache_chuva_postos():
    """Chuva horária bruta de cada posto, guardada entre rodadas (um arquivo por contrato, só neste PC)."""
    base = os.path.splitext(os.path.basename(CONTRATO))[0]
    return os.path.join(RAIZ, f"cache_chuva_postos_{base}.local.json")


def juntar_cache_chuva_postos(brutos, fim, horas_guardar, caminho=None, gravar=True):
    """Junta a chuva baixada agora com a guardada na rodada anterior, posto a posto e hora a hora.

    Antes, as horas recentes eram refeitas só com os postos que responderam na rodada; numa rodada em que a ANA
    demorava e só 1-10 postos chegavam, a chuva de 22/12 11:00 ia de 1,74 mm (64 postos) a 0,00 mm (1-4 postos).
    Aqui, um posto que não respondeu agora entra com as horas que ele mesmo já tinha mandado; a hora que o posto
    manda de novo substitui a guardada. Nunca se cria hora que o posto não mandou, nem zero no lugar de ausência.
    Devolve (juntos, postos que entraram só com o guardado)."""
    caminho = caminho or caminho_cache_chuva_postos()
    limite = fim - dt.timedelta(hours=horas_guardar)
    cache = {}
    try:
        with open(caminho, encoding="utf-8") as f:
            d = json.load(f)
        if d.get("schema_version") == 1:
            cache = {c: {dt.datetime.fromisoformat(h): float(v) for h, v in s.items()} for c, s in d.get("postos", {}).items()}
    except (OSError, ValueError, TypeError, AttributeError):
        cache = {}
    juntos, so_cache = {}, []
    for cod in sorted(set(brutos) | set(cache)):
        novo = brutos.get(cod) or {}
        serie = {h: v for h, v in cache.get(cod, {}).items() if limite <= h <= fim}
        if serie and not novo:
            so_cache.append(cod)
        serie.update(novo)
        juntos[cod] = serie
    if gravar:
        saida = {"schema_version": 1, "gerado_em": fim.isoformat(timespec="minutes"), "horas_guardadas": horas_guardar,
                 "postos": {c: {h.isoformat(timespec="minutes"): v for h, v in sorted(s.items()) if limite <= h <= fim}
                            for c, s in juntos.items() if s}}
        tmp = caminho + ".tmp"
        with open(tmp, "w", encoding="utf-8", newline="\n") as f:
            json.dump(saida, f, separators=(",", ":"))
        os.replace(tmp, caminho)
    return juntos, so_cache


def postos_com_chuva_recente(chuva_postos, postos, fim, horas=CHUVA_RECENTE_H):
    """Quantos postos de cada fonte têm alguma leitura de chuva válida nas últimas `horas` h (zero medido conta)."""
    limite = fim - dt.timedelta(hours=horas)
    return {f: sum(1 for p in postos if p["fonte"] == f and any(limite <= h <= fim for h in chuva_postos.get(p["codigo"]) or {}))
            for f in ("ANA", "CEMADEN")}


def montar_chuva_v4t(chuva_postos, fim, inicio_fresco, estado):
    """Grade horária (janela_chuva_h horas até fim) da chuva por sub-bacia: horas >= inicio_fresco vêm do IDW dos postos
    baixados agora (se algum posto tem dado); as demais vêm do estado salvo e, onde o estado não tem a hora (primeira
    rodada, robô parado), do IDW dos postos que cobrem a hora (CEMADEN 720 h)."""
    import numpy as np
    C = PISTAS.C
    n = int(C["janela_chuva_h"])
    horas = [fim - dt.timedelta(hours=n - 1 - i) for i in range(n)]
    idx = {h: i for i, h in enumerate(horas)}
    cods = [p["codigo"] for p in C["postos"]]
    V = np.full((n, len(cods)), np.nan)
    for j, c in enumerate(cods):
        for h, v in (chuva_postos.get(c) or {}).items():
            i = idx.get(h)
            if i is not None:
                V[i, j] = v
    if "_W" not in C:
        C["_W"] = np.asarray(C["pesos_idw_sub_x_posto"], float)
    Sf = PV.chuva_subbacias(V, C["_W"])
    S = np.full((n, len(C["sub_bacias"])), np.nan)
    for h, vals in estado.items():
        i = idx.get(h)
        if i is not None:
            S[i] = vals
    tem = np.isfinite(Sf).any(1)
    fresca = tem & np.array([h >= inicio_fresco for h in horas])
    lacuna = tem & ~np.isfinite(S).any(1)
    S[fresca | lacuna] = Sf[fresca | lacuna]
    return {"horas": horas, "idx": idx, "S": S, "postos_com_dado": int(np.isfinite(V).any(0).sum())}


def _media_v4t(reg):
    import numpy as np
    chave = ("media", reg)
    if chave not in _CACHE_V4T:
        sub = PISTAS.C["regioes"][reg]
        _CACHE_V4T[chave] = PV.media_area(CHUVA_V4T["S"][:, sub], PISTAS.A_km2[sub])
    return _CACHE_V4T[chave]


def _serie_v4t(reg, op, k):
    """série da região na grade: acum k (NaN se alguma hora sem dado, como rolling min_periods=k) ou filtro exp (tau k)"""
    import numpy as np
    chave = (reg, op, k)
    if chave not in _CACHE_V4T:
        m = _media_v4t(reg)
        if op == "exp":
            s = PV.filtro_exp(m, k)
        else:
            z = np.concatenate([[0.0], np.cumsum(np.nan_to_num(m, nan=0.0))])
            f = np.concatenate([[0], np.cumsum(~np.isfinite(m))])
            s = np.full(len(m), np.nan)
            i = np.arange(k - 1, len(m))
            s[i] = np.where(f[i + 1] - f[i + 1 - k] == 0, z[i + 1] - z[i + 1 - k], np.nan)
        _CACHE_V4T[chave] = s
    return _CACHE_V4T[chave]


def _cobertura_v4t(i, n):
    """horas com algum posto entre as n horas até a posição i da grade"""
    import numpy as np
    ok = np.isfinite(CHUVA_V4T["S"][max(0, i - n + 1):i + 1]).any(1)
    return int(ok.sum())


def _chuva_area_v4t(inp, t):
    import numpy as np
    if CHUVA_V4T is None or t not in CHUVA_V4T["idx"]:
        return None
    i = CHUVA_V4T["idx"][t]
    reg, op = inp["regiao"], inp["op"]
    if op == "exp":
        aq = int(inp.get("aquecimento_h", 48))
        rec = int(inp.get("horas_minimas_recentes", 3))
        if i + 1 < aq or _cobertura_v4t(i, aq) < 0.9 * aq or _cobertura_v4t(i, rec + 1) == 0:
            return None
        v = _serie_v4t(reg, "exp", int(inp["tau_h"]))[i]
    elif op == "acum":
        v = _serie_v4t(reg, "acum", int(inp["janela_h"]))[i]
    elif op == "dif":
        k = int(inp["janela_h"])
        a = _serie_v4t(reg, "acum", k)
        v = a[i] - a[i - k] if i - k >= 0 else np.nan
    elif op == "ef":       # chuva efetiva (STZ): acumulado de k h x umidade antecedente (acumulado de api_h) / norma
        v = _serie_v4t(reg, "acum", int(inp["janela_h"]))[i] * _serie_v4t(reg, "acum", int(inp["api_h"]))[i] / float(inp["norma"])
    elif op == "cheg":     # (Encantado, 23/12/2026) chuva já caída na região que chega ao alvo em t + lag_h
        if _cobertura_v4t(i, 264) < 0.9 * 264:
            return None
        v = PISTAS.cheg_regiao(CHUVA_V4T["S"], i, reg, int(inp["lag_h"]), inp["variante"])
    else:
        raise ValueError(f"op de chuva_area não suportada: {op}")
    return float(v) if np.isfinite(v) else None


def pistas_em(niveis, t):
    """todas as pistas da versão final em t (None quando a chuva guardada não cobre o necessário)"""
    import numpy as np
    if t in _CACHE_PISTAS:
        return _CACHE_PISTAS[t]
    out = {}
    if PISTAS is not None:
        G = CHUVA_V4T
        i = G["idx"].get(t) if G else None
        if i is not None and _cobertura_v4t(i, 4) > 0:
            S = G["S"]
            if _cobertura_v4t(i, 72) >= 66:
                nc = PISTAS.nc(S, i, t.hour, t.month)
                out.update(nc)
                T = _carregar_npz(os.path.join(RAIZ, PISTAS.C["nowcast"]["arquivo"]))
                x = [nc[k] for k in PISTAS.C["nowcast"]["colunas"]]
                for mi, alvo in enumerate(PISTAS.C["nowcast"]["alvos"]):
                    out[f"NOW_{alvo}"] = max(PV.avaliar_arvores(T, x, mi), 0.0)
                extra = PISTAS.C.get("nowcast_extra")              # (27/12/2026) +16 h: só com --acompanhar
                if extra:
                    T = _carregar_npz(os.path.join(RAIZ, extra["arquivo"]))
                    for mi, alvo in enumerate(extra["alvos"]):
                        out[f"NOW_{alvo}"] = max(PV.avaliar_arvores(T, x, mi), 0.0)
            if _cobertura_v4t(i, 264) >= 0.9 * 264:            # API7 (168 h) + hidrograma (até ~80 h)
                out.update(PISTAS.cheg(S, i))
            if _cobertura_v4t(i, 720) >= 0.9 * 720:            # balde: 30 dias para esquecer a condição inicial
                out.update(PISTAS.pdm50(S, i))
                out.update(PISTAS.pdm_extra(S, i))
        def nivel(cod, h):                                     # buraco: último valor das 3 h anteriores
            for a in range(4):
                v = _n(niveis, cod, t - dt.timedelta(hours=h + a))
                if v is not None:
                    return v
            return None
        out.update(PISTAS.montante(nivel))
    out = {k: (None if v is None or not np.isfinite(v) else float(v)) for k, v in out.items()}
    _CACHE_PISTAS[t] = out
    return out


def _carregar_npz(caminho):
    if caminho not in _ARQ:
        import numpy as np
        with np.load(caminho, allow_pickle=False) as z:
            _ARQ[caminho] = PV.arvores_de_npz(z)
    return _ARQ[caminho]


def _carregar_json(caminho):
    if caminho not in _ARQ:
        with open(caminho, encoding="utf-8") as f:
            _ARQ[caminho] = json.load(f)
    return _ARQ[caminho]


_CACHE_UPSUB = {}


def _up_sub_em(niveis, t, lista):
    if t not in _CACHE_UPSUB:
        def nivel(cod, h):                                     # buraco: último valor das 3 h anteriores
            for a in range(4):
                v = _n(niveis, cod, t - dt.timedelta(hours=h + a))
                if v is not None:
                    return v
            return None
        _CACHE_UPSUB[t] = PISTAS.up_sub(nivel, lista)
    return _CACHE_UPSUB[t]


def prever_gru_xm(comp, niveis, chuva, t):
    """(21/12/2026) GRU_L72_XM: sequência de L h com os 13 sinais da GRU3 + pistas HID/CHEG contínuas (buraco = último
    valor anterior na janela) + máscaras de falta dos postos a montante (1 = sem leitura naquela hora)"""
    import numpy as np
    G = _carregar_json(os.path.join(RAIZ, comp["arquivo"]))
    L, nv = int(comp["L"]), int(comp["n_niveis"])
    hs = [t - dt.timedelta(hours=L - 1 - k) for k in range(L)]
    base = prever_gru({**comp, "_so_seq": True}, niveis, chuva, t)
    nps = len(comp["pistas_seq"])
    extra = np.full((L, nps), np.nan)
    for k, h in enumerate(hs):
        pz = dict(pistas_em(niveis, h))
        pz.update(_up_sub_em(niveis, h, G["up_sub"]))
        for j, nome in enumerate(comp["pistas_seq"]):
            v = pz.get(nome)
            extra[k, j] = np.nan if v is None else v
    for j in range(nps):                                       # ffill dentro da janela
        ult = np.nan
        for k in range(L):
            ult = extra[k, j] = extra[k, j] if np.isfinite(extra[k, j]) else ult
    mask = np.array([[0.0 if (niveis.get(c) or {}).get(h) is not None else 1.0 for c in comp["mascaras"]] for h in hs])
    seq = np.concatenate([base, np.nan_to_num(extra, nan=0.0), mask], 1)
    est, faltam = montar_entradas(comp["estaticas"], niveis, chuva, t)
    return PV.gru_prever(G, seq, est), faltam


def prever_gru(comp, niveis, chuva, t):
    """sequência das últimas L horas (níveis relativos ao valor em t, buraco = último valor anterior; chuva das
    regiões) + entradas estáticas em t -> variação prevista (cm)"""
    import numpy as np
    G = _carregar_json(os.path.join(RAIZ, comp["arquivo"]))
    L, nv = int(comp["L"]), int(comp["n_niveis"])
    hs = [t - dt.timedelta(hours=L - 1 - k) for k in range(L)]
    seq = np.full((L, len(comp["sinais"])), np.nan)
    for j, inp in enumerate(comp["sinais"]):
        if inp["tipo"] == "nivel":
            serie = niveis.get(inp["estacao"]) or {}
            antes = [h for h in serie if h < hs[0]]
            ult = serie[max(antes)] if antes else None
            for k, h in enumerate(hs):
                ult = serie.get(h, ult)
                seq[k, j] = np.nan if ult is None else ult
        else:
            for k, h in enumerate(hs):
                v = montar_entradas([inp], niveis, chuva, h)[0][0]
                seq[k, j] = np.nan if v is None else v
    seq[:, :nv] -= seq[-1:, :nv]
    if comp.get("_so_seq"):
        return np.nan_to_num(seq, nan=0.0)
    est, faltam = montar_entradas(comp["estaticas"], niveis, chuva, t)
    return PV.gru_prever(G, np.nan_to_num(seq, nan=0.0), est), faltam


def montar_entradas(inputs, niveis, chuva, t):
    x, faltam = [], []
    for inp in inputs:
        cod, tipo, h = inp.get("estacao"), inp["tipo"], int(inp.get("defasagem_h") or 0)
        v = None
        if tipo == "nivel":
            v = _n(niveis, cod, t - dt.timedelta(hours=h))
        elif tipo == "vel_nivel":
            a, b = _n(niveis, cod, t), _n(niveis, cod, t - dt.timedelta(hours=h))
            v = None if None in (a, b) else a - b
        elif tipo == "acel_nivel":
            a, b = _n(niveis, cod, t), _n(niveis, cod, t - dt.timedelta(hours=1))
            c, d = _n(niveis, cod, t - dt.timedelta(hours=h)), _n(niveis, cod, t - dt.timedelta(hours=h + 1))
            v = None if None in (a, b, c, d) else (a - b) - (c - d)
        elif tipo in ("mag_nivel", "desce_nivel"):
            # (LJJ, 21/12/2026) magnitude da onda: N(t) - mín(janela) ou máx(janela) - N(t), como
            # rolling(janela, min_periods=minimo).min/max do treino (janela inclui t; só horas com leitura)
            a = _n(niveis, cod, t)
            jan = [_n(niveis, cod, t - dt.timedelta(hours=k)) for k in range(int(inp.get("janela_h") or 72))]
            jan = [w for w in jan if w is not None]
            if a is not None and len(jan) >= int(inp.get("minimo_h") or 48):
                v = a - min(jan) if tipo == "mag_nivel" else max(jan) - a
        elif tipo == "chuva_acum":
            v = _media_acumulados(inp, chuva, t)
        elif tipo == "chuva_diferenca":
            # mesma definição do treino: média, entre os postos, da diferença de cada posto
            difs = []
            for p in inp["estacoes"]:
                pa = _acum_posto(chuva, p, t, int(inp["janela_h"]))
                pb = _acum_posto(chuva, p, t - dt.timedelta(hours=int(inp.get("janela_anterior_h") or inp["janela_h"])), int(inp["janela_h"]))
                if pa is not None and pb is not None:
                    difs.append(pa - pb)
            v = sum(difs) / len(difs) if difs else None
        elif tipo == "chuva_exp_idw":
            v = _chuva_exp_idw(inp, chuva, t)
        elif tipo == "mm3_nivel":
            difs = [(_n(niveis, cod, t - dt.timedelta(hours=k)), _n(niveis, cod, t - dt.timedelta(hours=k + 1))) for k in range(3)]
            difs = [a - b for a, b in difs if a is not None and b is not None]
            v = sum(difs) / len(difs) if len(difs) >= 2 else None
        elif tipo == "chuva_area":
            v = _chuva_area_v4t(inp, t) if inp.get("fonte_chuva") == "v4t" else _chuva_area(inp, chuva, t)
        elif tipo == "pista":
            v = pistas_em(niveis, t).get(inp["nome"])
        else:
            raise ValueError(f"tipo de entrada não suportado: {tipo}")
        x.append(v)
        if v is None:
            faltam.append(inp.get("nome") or f"inp{inp.get('ordem')}")
    return x, faltam


# ------------------------------------------------------------------- previsão
def _sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for bloco in iter(lambda: f.read(1 << 20), b""):
            h.update(bloco)
    return h.hexdigest().upper()


def faixa(modelo, nivel_base, subindo, previsto):
    fx = modelo.get("faixa_e95_cm") or {}
    if previsto >= 1500 and fx.get("acima_1500"):
        e, motivo = fx["acima_1500"], "nível previsto >= 1500 cm"
    elif subindo and fx.get("subida"):
        e, motivo = fx["subida"], "rio subindo"
    else:
        e, motivo = fx.get("geral"), "geral"
    if e is None:
        return None
    return {"min_cm": round(previsto - e), "max_cm": round(previsto + e), "e95_cm": round(e, 1), "situacao": motivo}


_XGB = {}


def carregar_xgb(caminho):
    if caminho not in _XGB:
        with open(caminho, encoding="utf-8") as f:
            _XGB[caminho] = json.load(f)
    return _XGB[caminho]


def avaliar_xgb(mod, x):
    """Árvores do xgboost em Python puro: nó = [coluna, limiar, sim, não, faltante, folha]; x < limiar (float32) -> sim;
    None -> ramo de faltante; média das sementes."""
    import numpy as np
    tot = 0.0
    for m in mod["modelos"]:
        s = m["base_score"]
        for arv in m["arvores"]:
            i = 0
            while arv[i][0] >= 0:
                f, thr, sim, nao, falt, _ = arv[i]
                v = x[f]
                i = falt if v is None else (sim if np.float32(v) < np.float32(thr) else nao)
            s += arv[i][5]
        tot += s
    return tot / len(mod["modelos"])


def _ridge_padronizado(r, X):
    """r = {"manter", "mu", "sd", "intercepto", "coeficientes"}: intercepto + coef · clip((X[manter] - mu) / sd, ±8)"""
    import numpy as np
    z = np.clip((X[np.asarray(r["manter"], int)] - np.asarray(r["mu"])) / np.asarray(r["sd"]), -8.0, 8.0)
    return float(r["intercepto"]) + float(np.asarray(r["coeficientes"]) @ z)


def _ridge_imp(m, x):
    """(STZ, 08/12/2026) ridge que aceita entradas faltando, como RIMP_LJ do treino (09_ljj.py):
    1) "preencher": cada coluna listada que falta é estimada por outro ridge a partir das demais (faltantes destas -> média)
       e uma coluna final marca 1 se algo foi preenchido; 2) faltante -> média do treino + indicador 0/1 por coluna;
    3) padronização do treino com corte em ±8 e ridge."""
    import numpy as np
    X = np.array([np.nan if v is None else float(v) for v in x])
    pre = m.get("preencher")
    if pre:
        base = X.copy()
        falta = 0.0
        for p in pre["colunas"]:
            j = int(p["coluna"])
            if np.isfinite(X[j]):
                continue
            outras = np.asarray(pre["outras"], int)
            Xo = np.where(np.isfinite(base[outras]), base[outras], np.asarray(pre["media_outras"]))
            X[j] = _ridge_padronizado(p, Xo)
            falta = 1.0
        X = np.append(X, falta)
    falt = ~np.isfinite(X)
    Xi = np.concatenate([np.where(falt, np.asarray(m["media_imputacao"]), X), falt.astype(float)])
    return _ridge_padronizado(m, Xi)


def _linear(m, x):
    if m.get("tipo") == "ridge_imp":
        return _ridge_imp(m, x)
    return float(m["intercepto"]) + sum(float(b) * v for b, v in zip(m["coeficientes"], x))


def _linear_pronto(lin, faltam):
    """ridge comum: todas as entradas; ridge_imp: só as listadas em "exige" (as demais são imputadas)"""
    if lin.get("tipo") == "ridge_imp":
        return not set(lin.get("exige", [])) & set(faltam)
    return not faltam


def _base_mistura(m, niveis, chuva, horas_alvo):
    """Hora-base mais recente (até 12 h atrás) em que algum ridge da cascata tem as entradas de que precisa."""
    for t in reversed(horas_alvo[-13:]):
        for lin in m["lineares"]:
            x, faltam = montar_entradas(lin["inputs"], niveis, chuva, t)
            if _linear_pronto(lin, faltam):
                return t, lin, x
    return None


def prever_horizonte(nivel_cfg, niveis_in, chuva, horas_alvo, agora):
    """Percorre a hierarquia do horizonte; devolve (escolhido, todos).
    (Encantado, 23/12/2026) modelo com "estacao_base": parte do nível desse posto, e não do alvo; serve de reserva
    quando a régua do alvo para (previsão = N_base(t) + variação aprendida em relação a N_base)."""
    horas_do_alvo = horas_alvo
    resultados, escolhido = [], None
    H = int(nivel_cfg["horizonte_h"])
    for m in sorted(nivel_cfg["modelos"], key=lambda m: m["nivel_hierarquia"]):
        niveis = niveis_in
        base_cod = m.get("estacao_base") or ALVO
        horas_alvo = horas_do_alvo if base_cod == ALVO else sorted(niveis_in.get(base_cod) or {})
        tipo = m.get("tipo_modelo")
        linear, mistura = tipo == "linear", tipo == "mistura"
        mat = None if (linear or mistura) else os.path.join(RAIZ, m["mat"])
        item = {"modelo": m["modelo_id"], "nivel_hierarquia": m["nivel_hierarquia"], "papel": m.get("papel"),
                "nome_exibicao": m.get("nome_exibicao") or m["modelo_id"], "horizonte_h": H, "disponivel": False}
        if base_cod != ALVO:
            item["estacao_base"] = base_cod
        if mistura:
            comps = m.get("ml") or [{"tipo": "xgb_json", "nome": "xgb", **m["xgb"]}]
            peso = float(m["peso_ml"] if "peso_ml" in m else m["peso_xgb"])
            erro = None
            for comp in comps:
                arq = os.path.join(RAIZ, comp["arquivo"])
                if not os.path.exists(arq):
                    erro = f"arquivo do componente {comp.get('nome')} ausente"
                elif comp.get("sha256") and _sha256(arq) != comp["sha256"].upper():
                    erro = f"sha256 do componente {comp.get('nome')} não confere"
            if m.get("pistas") and PISTAS is None:
                erro = "pistas v4t não carregadas"
            if erro:
                item["status"] = erro
                resultados.append(item)
                continue
            niveis_m, preench = completar_montante(niveis, horas_alvo[-1]) if horas_alvo else (niveis, [])
            if preench:
                item["montante_estendido_1h"] = preench
            niveis = niveis_m
            base = _base_mistura(m, niveis, chuva, horas_alvo)
            if base is None:
                lin = m["lineares"][-1]
                _, faltam = montar_entradas(lin["inputs"], niveis, chuva, horas_alvo[-1]) if horas_alvo else ([], ["sem dado de Muçum"])
                item.update({"status": f"entradas incompletas ({len(faltam)})", "entradas_faltando": faltam})
                resultados.append(item)
                continue
            t, lin, xl = base
            sem = [c for c in m.get("exige_estacoes", []) if _n(niveis_in, c, t) is None]
            if sem:     # nível treinado com estas estações: só vale com leitura real delas na hora-base
                item.update({"status": f"estações exigidas sem leitura na hora-base ({', '.join(sem)})",
                             "hora_modelo": t.isoformat(timespec="minutes")})
                resultados.append(item)
                continue
            vals, det, falt_x = [], {}, []
            for comp in comps:
                arq = os.path.join(RAIZ, comp["arquivo"])
                if comp["tipo"] == "gru":
                    v, fx = prever_gru(comp, niveis, chuva, t)
                elif comp["tipo"] == "gru_xm":
                    v, fx = prever_gru_xm(comp, niveis, chuva, t)
                else:
                    xx, fx = montar_entradas(comp["inputs"], niveis, chuva, t)
                    v = avaliar_xgb(carregar_xgb(arq), xx) if comp["tipo"] == "xgb_json" else PV.avaliar_arvores(_carregar_npz(arq), xx)
                vals.append(v)
                det[comp.get("nome") or comp["tipo"]] = {"variacao_cm": round(v, 1), "entradas_faltando": fx}
                falt_x += fx
            v_l = _linear(lin, xl)
            if m.get("gate"):     # (21/12/2026) ML = a·média(redes) + (1−a)·média(árvores); final = w·ML + (1−w)·ridge
                rd = [v for v, c_ in zip(vals, comps) if c_["tipo"] in ("gru", "gru_xm")]
                av = [v for v, c_ in zip(vals, comps) if c_["tipo"] not in ("gru", "gru_xm")]
                grupo = lin["nome"] if lin["nome"] in m["gate"] else "outro"
                peso, a_ = m["gate"][grupo]
                v_x = a_ * sum(rd) / len(rd) + (1 - a_) * sum(av) / len(av)
                item.update({"gate_grupo": grupo, "gate_w": peso, "gate_a": a_})
            else:
                v_x = sum(vals) / len(vals)
            pc = m.get("pesos_componentes")
            if pc:      # (LJJ, 21/12/2026) STACK: soma ponderada com os pesos NNLS de cada parte (ML pelo nome, ridge = "RIDGE")
                variacao = sum(float(pc[c.get("nome") or c["tipo"]]) * v for c, v in zip(comps, vals)) + float(pc["RIDGE"]) * v_l
            else:
                variacao = peso * v_x + (1 - peso) * v_l
            item.update({"linear_usado": lin["nome"], "variacao_xgb_cm": round(v_x, 1), "variacao_linear_cm": round(v_l, 1),
                         "xgb_entradas_faltando": falt_x})
            if m.get("ml"):
                item["componentes_ml"] = det
        else:
            if linear:
                pass
            elif not os.path.exists(mat):
                item["status"] = "MAT ausente"
                resultados.append(item)
                continue
            # modelo_sha256 identifica o MAT original; mat_sha256 confere a cópia pública, só com pesos e escalas.
            esperado = m.get("mat_sha256") or m.get("modelo_sha256")
            if esperado and _sha256(mat) != esperado.upper():
                item["status"] = "sha256 do MAT não confere"
                resultados.append(item)
                continue
            base = None
            for t in reversed(horas_alvo[-13:]):
                x, faltam = montar_entradas(m["inputs"], niveis, chuva, t)
                if not faltam:
                    base = (t, x)
                    break
            if base is None:
                x, faltam = montar_entradas(m["inputs"], niveis, chuva, horas_alvo[-1]) if horas_alvo else ([], ["sem dado de Muçum"])
                item.update({"status": f"entradas incompletas ({len(faltam)})", "entradas_faltando": faltam})
                resultados.append(item)
                continue
            t, x = base
            variacao = _linear(m, x) if linear else R.prever(mat, x)
        antecedencia, ok = R.antecedencia_efetiva({"horizonte_h": H}, t, agora)
        nivel_base = niveis[base_cod][t]
        previsto = nivel_base + variacao
        subindo = (niveis[base_cod].get(t - dt.timedelta(hours=1)) or nivel_base) < nivel_base
        item.update({
            "hora_modelo": t.isoformat(timespec="minutes"),
            "hora_alvo": (t + dt.timedelta(hours=H)).isoformat(timespec="minutes"),
            "nivel_base_cm": round(nivel_base, 1), "nivel_previsto_cm": round(previsto, 1),
            "antecedencia_efetiva_h": round(antecedencia, 2),
            "faixa_incerteza": faixa(m, nivel_base, subindo, previsto),
            "fora_do_treino": bool(previsto > float(m.get("maximo_treino_nivel_cm", 1e9))),
        })
        if not ok:
            item["status"] = f"base desatualizada (antecedência {antecedencia:.1f} h)"
        elif not R.nivel_plausivel(previsto, ALVO):
            item["status"] = "previsão fora da faixa plausível"
        else:
            item["status"], item["disponivel"] = "ok", True
            if escolhido is None and m["nivel_hierarquia"] >= 1:   # nível 0 = controle, só registro
                escolhido = item
        resultados.append(item)
        if mistura and item.get("nivel_previsto_cm") is not None:
            resultados += _componentes_como_robos(m, item, vals, v_x, v_l, nivel_base)
    return escolhido, resultados


def _componentes_como_robos(m, item, vals, v_x, v_l, nivel_base):
    """Cada parte da mistura vira um 'robô' próprio no histórico (só acompanhamento; nunca é escolhido pela hierarquia).
    v_x = variação do ML que entrou na mistura: média simples das partes ou, na GATE, a ponderada pelo grupo da ridge."""
    comps = m.get("ml") or [{"tipo": "xgb_json", "nome": "xgb"}]
    nomes = m.get("nomes_componentes", {})
    partes = [(c.get("nome") or c["tipo"], v) for c, v in zip(comps, vals)] + [("RIDGE", v_l)]
    if len(comps) > 1:
        partes.append(("ML", v_x))
    out = []
    for nome, v in partes:
        previsto = nivel_base + v
        out.append({"modelo": f"{m['modelo_id']}::{nome}", "nivel_hierarquia": item["nivel_hierarquia"], "papel": "componente",
                    "nome_exibicao": nomes.get(nome, f"{m.get('nome_exibicao', m['modelo_id'])} · só {nome}"),
                    "horizonte_h": item["horizonte_h"], "hora_modelo": item["hora_modelo"], "hora_alvo": item["hora_alvo"],
                    "nivel_base_cm": item["nivel_base_cm"], "nivel_previsto_cm": round(previsto, 1),
                    "antecedencia_efetiva_h": item["antecedencia_efetiva_h"],
                    "status": item["status"] if R.nivel_plausivel(previsto, ALVO) else "previsão fora da faixa plausível",
                    "disponivel": bool(item["disponivel"] and R.nivel_plausivel(previsto, ALVO))})
    return out


# ------------------------------------------------------------------ histórico
def atualizar_historico(registros_novos, niveis_alvo, recente=True):
    hist = {}
    if os.path.exists(HISTORICO):
        with open(HISTORICO, encoding="utf-8") as f:
            for linha in f:
                if linha.strip():
                    r = json.loads(linha)
                    hist[(r["modelo"], r["hora_modelo"])] = r
    for r in registros_novos:
        hist.setdefault((r["modelo"], r["hora_modelo"]), r)
    for r in hist.values():
        if r.get("observado_cm") is None:
            alvo = R._parse_hora(r["hora_alvo"])
            if alvo in niveis_alvo:
                r["observado_cm"] = round(niveis_alvo[alvo], 1)
                r["erro_cm"] = round(r["nivel_previsto_cm"] - r["observado_cm"], 1)
    with open(HISTORICO, "w", encoding="utf-8") as f:
        for r in sorted(hist.values(), key=lambda r: (r["hora_modelo"], r["modelo"])):
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    if recente:
        gravar_recente(hist.values())
    return len(hist)


DIAS_RECENTE = 10
NOMES, LOCAL = {}, None


def gravar_recente(registros, caminho=None):
    """Arquivo pequeno para a página de previsão: os últimos DIAS_RECENTE dias de TODOS os robôs em sombra, com nome legível.
    O histórico completo (jsonl) continua sendo a fonte permanente."""
    caminho = caminho or HISTORICO.replace("historico_", "").replace(".jsonl", "_recente.json")
    regs = [r for r in registros if r.get("hora_alvo")]
    if not regs:
        return
    fim = max(R._parse_hora(r["hora_alvo"]) for r in regs)
    ini = fim - dt.timedelta(days=DIAS_RECENTE)
    campos = ("modelo", "nivel_hierarquia", "horizonte_h", "hora_modelo", "hora_alvo", "nivel_base_cm", "nivel_previsto_cm",
              "observado_cm", "erro_cm", "status", "usado")
    out = []
    for r in sorted(regs, key=lambda r: (r["hora_alvo"], r["modelo"])):
        if R._parse_hora(r["hora_alvo"]) < ini:
            continue
        x = {k: r.get(k) for k in campos}
        x["nome_exibicao"] = r.get("nome_exibicao") or NOMES.get(r["modelo"]) or r["modelo"]
        x["papel"] = r.get("papel") or ("componente" if "::" in r["modelo"] else NOMES.get(("papel", r["modelo"])))
        out.append(x)
    with open(caminho, "w", encoding="utf-8") as f:
        json.dump({"gerado_em": R.agora_brt().isoformat(timespec="seconds"), "alvo": ALVO, "local": LOCAL,
                   "aviso": "SOMBRA EXPERIMENTAL — robôs calibrados em acompanhamento; não é alerta oficial.",
                   "dias": DIAS_RECENTE, "registros": out}, f, ensure_ascii=False, separators=(",", ":"))


def _nomes_do_contrato(contrato):
    nomes = {}
    for cfg in contrato["horizontes"].values():
        for m in cfg["modelos"]:
            nomes[m["modelo_id"]] = m.get("nome_exibicao") or m["modelo_id"]
            nomes[("papel", m["modelo_id"])] = m.get("papel")
            for k, v in (m.get("nomes_componentes") or {}).items():
                nomes[f"{m['modelo_id']}::{k}"] = v
    return nomes


def _registros(todos, escolhido, chuva_incompleta=False):
    """linhas do histórico de uma lista de resultados de prever_horizonte"""
    return [{k: it.get(k) for k in ("modelo", "nome_exibicao", "papel", "nivel_hierarquia", "horizonte_h", "hora_modelo", "hora_alvo",
                                    "nivel_base_cm", "nivel_previsto_cm", "antecedencia_efetiva_h", "status")}
            | {"observado_cm": None, "erro_cm": None, "usado": bool(escolhido and it["modelo"] == escolhido["modelo"]),
               "chuva_incompleta": chuva_incompleta}
            for it in todos if it.get("nivel_previsto_cm") is not None]


def acompanhar(caminho, niveis, chuva, horas_alvo, agora, chuva_incompleta=False):
    """(27/12/2026) Contrato EXTRA (+16 h em sombra), com os dados que a rodada normal já baixou e já limpou. Grava só os arquivos
    próprios do contrato extra; é chamado depois das saídas normais, que não mudam. Devolve a saída gravada."""
    global HISTORICO
    with open(caminho, encoding="utf-8") as f:
        contrato = json.load(f)
    if str(contrato["alvo"]) != ALVO:
        raise ValueError(f"contrato extra é de {contrato['alvo']}, a rodada é de {ALVO}")
    if contrato.get("pistas_extra"):
        with open(os.path.join(RAIZ, contrato["pistas_extra"]), encoding="utf-8") as f:
            extra = json.load(f)
        if _sha256(os.path.join(RAIZ, extra["nowcast_extra"]["arquivo"])) != extra["nowcast_extra"]["sha256"].upper():
            raise ValueError("sha256 do nowcast extra não confere")
        PISTAS.acrescentar(extra)
    _CACHE_PISTAS.clear()
    saida = {"gerado_em": agora.isoformat(timespec="seconds"), "aviso": "SOMBRA EXPERIMENTAL, só para acompanhar o erro — não publicado no site; não é alerta oficial.",
             "contrato": os.path.relpath(caminho, RAIZ).replace(os.sep, "/"), "alvo": ALVO,
             "ultima_hora_alvo": horas_alvo[-1].isoformat() if horas_alvo else None, "horizontes": {}}
    novos = []
    for chave, cfg in contrato["horizontes"].items():
        escolhido, todos = prever_horizonte(cfg, niveis, chuva, horas_alvo, agora) if horas_alvo else (None, [])
        saida["horizontes"][chave] = {"horizonte_h": cfg["horizonte_h"], "previsao": escolhido,
                                      "motivo": None if escolhido else "sem entradas completas ou base atual", "niveis": todos}
        novos += _registros(todos, escolhido, chuva_incompleta)
        print("[acompanhar]", chave, escolhido and escolhido["nivel_previsto_cm"], escolhido and escolhido["antecedencia_efetiva_h"])
    antigo, HISTORICO = HISTORICO, os.path.join(RAIZ, contrato["historico_jsonl"])
    try:
        saida["historico_registros"] = atualizar_historico(novos, niveis.get(ALVO, {}), recente=False)
    finally:
        HISTORICO = antigo
    with open(os.path.join(RAIZ, contrato["saida_json"]), "w", encoding="utf-8") as f:
        json.dump(saida, f, ensure_ascii=False, indent=1)
    return saida


def guardar_dados_locais(niveis, chuva, agora, dias=30, caminho=None):
    """(28/12/2026) Guarda SÓ NESTE PC o nível (cm, já com QC) e a chuva (mm) horários de cada posto ANA desta rodada, juntando com
    o guardado antes (a hora baixada de novo substitui). Serve às sombras que precisam de mais de DIAS_JANELA dias de história.
    Não entra em nenhuma previsão deste robô e não é publicado (*.local.json)."""
    base = os.path.splitext(os.path.basename(CONTRATO))[0]
    caminho = caminho or os.path.join(RAIZ, f"dados_sombra_{base}.local.json")
    limite = agora - dt.timedelta(days=dias)
    try:
        with open(caminho, encoding="utf-8") as f:
            d = json.load(f)
        if d.get("schema_version") != 1:
            d = {}
    except (OSError, ValueError, AttributeError):
        d = {}
    saida = {"schema_version": 1, "gerado_em": agora.isoformat(timespec="seconds"), "dias_guardados": dias}
    for nome, novos in (("niveis", niveis), ("chuva", chuva)):
        junto = {c: dict(x) for c, x in (d.get(nome) or {}).items()}
        for cod, serie in novos.items():
            junto.setdefault(cod, {}).update({h.isoformat(timespec="minutes"): float(v) for h, v in (serie or {}).items() if v is not None})
        corte = limite.isoformat(timespec="minutes")
        junto = {c: {h: v for h, v in sorted(x.items()) if h >= corte} for c, x in junto.items()}
        saida[nome] = {c: x for c, x in junto.items() if x}
    tmp = caminho + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as f:
        json.dump(saida, f, separators=(",", ":"))
    os.replace(tmp, caminho)
    return caminho


def main(argv=None):
    global ALVO, SAIDA, HISTORICO, CONTRATO
    argv = sys.argv[1:] if argv is None else argv
    if "--contrato" in argv:
        CONTRATO = os.path.join(RAIZ, argv[argv.index("--contrato") + 1])
    agora = R.agora_brt()
    contrato = json.load(open(CONTRATO, encoding="utf-8"))
    ALVO = str(contrato.get("alvo") or ALVO)
    SAIDA = os.path.join(RAIZ, contrato.get("saida_json") or os.path.basename(SAIDA))
    HISTORICO = os.path.join(RAIZ, contrato.get("historico_jsonl") or os.path.basename(HISTORICO))
    global NOMES, LOCAL
    NOMES = _nomes_do_contrato(contrato)
    LOCAL = contrato.get("local") or ("Santa Tereza" if "santa_tereza" in os.path.basename(CONTRATO) else "Muçum")
    limites = contrato.get("limites_estacao_cm", {})
    global REGIOES_CHUVA, POSTOS_IDW
    REGIOES_CHUVA = contrato.get("regioes_chuva", {})
    POSTOS_IDW = contrato.get("postos_chuva_idw", [])
    estacoes = [ALVO] + sorted({c for hz in contrato["horizontes"].values() for m in hz["modelos"]
                                for c in m.get("estacoes_nivel", []) + m.get("estacoes_chuva", [])} - {ALVO})
    estacoes = estacoes + sorted(set(contrato.get("qc_chuva_postos", [])) - set(estacoes))
    estacoes = estacoes + sorted(set(POSTOS_IDW) - set(estacoes))
    # versão final v4t: chuva de todos os postos (ANA + CEMADEN) por sub-bacia, com estado entre rodadas
    global PISTAS, CHUVA_V4T, ESTADO_CHUVA
    if contrato.get("estado_chuva_csv"):
        ESTADO_CHUVA = os.path.join(RAIZ, contrato["estado_chuva_csv"])
    arq_pistas = sorted({m["pistas"] for hz in contrato["horizontes"].values() for m in hz["modelos"] if m.get("pistas")})
    PISTAS = PV.Pistas(json.load(open(os.path.join(RAIZ, arq_pistas[0]), encoding="utf-8"))) if arq_pistas else None
    dias = int(argv[argv.index("--dias-chuva") + 1]) if "--dias-chuva" in argv else DIAS_JANELA
    postos_v4t = PISTAS.C["postos"] if PISTAS else []
    estado, horas_cem = {}, 24 * min(dias, 30) + 3
    if PISTAS:
        estado = ler_estado_chuva(PISTAS.C["sub_bacias"])
        h0 = agora.replace(minute=0, second=0, microsecond=0)
        antigas = [h0 - dt.timedelta(hours=k) for k in range(24 * DIAS_JANELA, 700)]   # o balde exige 30 dias; CEMADEN dá 720 h
        if sum(h in estado for h in antigas) < 0.9 * len(antigas):          # estado incompleto: CEMADEN 720 h nesta rodada
            horas_cem = 720
            print(f"estado da chuva cobre {sum(h in estado for h in antigas)} de {len(antigas)} horas antigas: CEMADEN 720 h")
    ana_v4t = [p["codigo"] for p in postos_v4t if p["fonte"] == "ANA"]
    estacoes = estacoes + sorted(set(ana_v4t) - set(estacoes))
    # (23/12/2026) a fila anda na ordem de envio: postos das ridges da cascata (LJJ, 86497400...) primeiro, para que
    # um estouro de prazo derrube postos secundários e não o HID (com 240 s ainda sobravam ~30 postos sem resposta)
    chave = {i.get("estacao") for hz in contrato["horizontes"].values() for m in hz["modelos"]
             for lin in m.get("lineares", []) for i in lin["inputs"]} - {None}
    estacoes = [ALVO] + [c for c in estacoes[1:] if c in chave] + [c for c in estacoes[1:] if c not in chave]
    niveis, chuva = {}, {}
    inicio_coleta = time.monotonic()
    ana, ana_pendentes = coletar_limitado(
        estacoes, lambda cod: baixar(cod, dias if cod in ana_v4t else None), PRAZO_ANA_S)
    for cod in estacoes:
        niveis[cod], chuva[cod] = ana.get(cod, ({}, {}))
    cem = [p for p in postos_v4t if p["fonte"] == "CEMADEN"]
    por_codigo = {p["codigo"]: p for p in cem}
    reuso, reuso_de = ler_cemaden_rodada(por_codigo, R.agora_brt(), horas_cem) if por_codigo else ({}, None)
    cem_fora = bool(por_codigo) and not reuso and not cemaden_no_ar(next(iter(por_codigo.values()))["idestacao"])
    if reuso:         # outra cidade desta rodada já baixou os mesmos postos: não repete os pedidos
        print(f"[CEMADEN] {len(reuso)} postos reaproveitados da coleta de {reuso_de}")
        chuva_cem, cem_pendentes = reuso, sorted(set(por_codigo) - set(reuso))
    elif cem_fora:      # servidor parado: nao gasta 60 s esperando 120 postos que nao vao responder
        print("[CEMADEN] servidor sem resposta na sondagem: do CEMADEN, só a chuva já guardada de rodadas anteriores")
        chuva_cem, cem_pendentes = {}, list(por_codigo)
    else:
        chuva_cem, cem_pendentes = coletar_limitado(
            list(por_codigo), lambda cod: baixar_cemaden(por_codigo[cod]["idestacao"], horas_cem), 60)
        guardar_cemaden_rodada(chuva_cem, R.agora_brt(), horas_cem)
    coleta = {"duracao_s": round(time.monotonic() - inicio_coleta, 1),
              "ANA_sem_resposta_no_prazo": ana_pendentes,
              "CEMADEN_sem_resposta_no_prazo": cem_pendentes,
              "CEMADEN_fora_do_ar": cem_fora,
              "CEMADEN_reaproveitado_de": reuso_de,
              "ausencia_vira_zero": False}
    print("[coleta sombra]", coleta)
    # A emissao usa o horario posterior a coleta para rejeitar alvos que
    # venceram durante a espera. Nunca registrar uma emissao retroativa.
    agora = R.agora_brt()
    # chuva de cada posto: a desta rodada por cima da guardada (posto que não respondeu entra com o que já mandou)
    rodada = {c: chuva.get(c) or {} for c in estacoes} | {c: chuva_cem.get(c) or {} for c in por_codigo}
    juntos, so_cache = juntar_cache_chuva_postos(
        rodada, agora.replace(minute=0, second=0, microsecond=0), 24 * max(dias, DIAS_JANELA) + 6,
        gravar="--nao-gravar-cache-chuva" not in argv)
    for cod in estacoes:
        chuva[cod] = juntos.get(cod) or {}
    chuva_cem = {c: juntos.get(c) or {} for c in por_codigo}
    print("[chuva sombra] postos que entraram só com a chuva da rodada anterior:", so_cache)
    resumo_v4t = None
    if PISTAS:
        brutos = {c: chuva.get(c) or {} for c in ana_v4t} | chuva_cem
        fim = agora.replace(minute=0, second=0, microsecond=0)
        limpos = qc_chuva_postos(brutos, [c for c in brutos if brutos[c]])
        inicio_fresco = (agora - dt.timedelta(days=dias)).replace(minute=0, second=0, microsecond=0) + dt.timedelta(hours=2)
        CHUVA_V4T = montar_chuva_v4t(limpos, fim, inicio_fresco, estado)
        if contrato.get("gravar_estado_chuva", True):
            n_linhas = gravar_estado_chuva(CHUVA_V4T, PISTAS.C["sub_bacias"])
        else:          # Santa Tereza lê o estado do Muçum (mesma grade de sub-bacias) e não o regrava
            import numpy as np
            n_linhas = int(np.isfinite(CHUVA_V4T["S"]).any(1).sum())
        com = lambda f: sum(1 for p in postos_v4t if p["fonte"] == f and rodada.get(p["codigo"]))     # responderam agora
        resumo_v4t = {"postos_com_dado": {"ANA": com("ANA"), "CEMADEN": com("CEMADEN")},
                      "postos_no_contrato": {"ANA": len(ana_v4t), "CEMADEN": len(cem)},
                      "postos_so_da_rodada_anterior": {f: sum(1 for p in postos_v4t if p["fonte"] == f and p["codigo"] in so_cache)
                                                       for f in ("ANA", "CEMADEN")},
                      "postos_com_chuva_recente": postos_com_chuva_recente(limpos, postos_v4t, fim),
                      "obs": "INMET entrou no treino, mas não é baixado ao vivo (exige token)",
                      "horas_no_estado_lido": len(estado), "horas_com_chuva_na_grade": n_linhas, "cemaden_horas_pedidas": horas_cem,
                      "grade": [CHUVA_V4T["horas"][0].isoformat(timespec="minutes"), CHUVA_V4T["horas"][-1].isoformat(timespec="minutes")]}
        print("chuva v4t:", resumo_v4t)
    if contrato.get("qc_chuva_postos"):
        chuva = qc_chuva_postos(chuva, [p for p in contrato["qc_chuva_postos"] if p in chuva])
    recuperadas_nivel = recuperar_niveis_reais_mucum(niveis, agora)
    niveis[ALVO] = qc_niveis(ALVO, niveis.get(ALVO, {}), limites)
    for cod in estacoes:
        if cod != ALVO:
            niveis[cod] = qc_niveis(cod, niveis.get(cod, {}), limites, niveis[ALVO])
    horas_alvo = sorted(niveis[ALVO])
    saida = {"gerado_em": agora.isoformat(timespec="seconds"), "aviso": "SOMBRA EXPERIMENTAL — não publicado no site; não é alerta oficial.",
             "contrato": os.path.relpath(CONTRATO, RAIZ), "alvo": ALVO, "ultima_hora_alvo": horas_alvo[-1].isoformat() if horas_alvo else None,
             "observacoes_recuperadas": recuperadas_nivel, "coleta": coleta,
             "estacoes_sem_dado": [c for c in estacoes if not niveis.get(c) and not rodada.get(c)], "chuva_v4t": resumo_v4t, "horizontes": {}}
    # as redes v4t foram treinadas com ANA + CEMADEN: sem metade dos postos de uma fonte a chuva sai subestimada. Conta a
    # chuva que entra no modelo (depois do QC e com a guardada da rodada anterior), não quem respondeu nesta rodada
    recente, no_contrato = (resumo_v4t["postos_com_chuva_recente"], resumo_v4t["postos_no_contrato"]) if resumo_v4t else ({}, {})
    chuva_incompleta = any(recente[f] < 0.5 * no_contrato[f] for f in no_contrato)
    saida["alerta_dados"] = ([f"chuva incompleta: ANA {recente['ANA']}/{no_contrato['ANA']}, CEMADEN {recente['CEMADEN']}/{no_contrato['CEMADEN']} "
                              f"postos com chuva nas últimas {CHUVA_RECENTE_H} h"
                              + (" (servidor CEMADEN fora do ar)" if cem_fora else "")] if chuva_incompleta else [])
    novos = []
    for chave, cfg in contrato["horizontes"].items():
        tem_base = horas_alvo or any(niveis.get(m.get("estacao_base")) for m in cfg["modelos"])
        escolhido, todos = prever_horizonte(cfg, niveis, chuva, horas_alvo, agora) if tem_base else (None, [])
        saida["horizontes"][chave] = {
            "horizonte_h": cfg["horizonte_h"],
            "nivel_usado": escolhido["nivel_hierarquia"] if escolhido else None,
            "modelo_usado": escolhido["modelo"] if escolhido else None,
            "previsao": escolhido,
            "motivo": None if escolhido else "nenhum nível da hierarquia com entradas completas e base atual",
            "niveis": todos,
        }
        for it in todos:
            if it.get("nivel_previsto_cm") is not None:
                novos.append({k: it.get(k) for k in ("modelo", "nome_exibicao", "papel", "nivel_hierarquia", "horizonte_h", "hora_modelo", "hora_alvo",
                                                      "nivel_base_cm", "nivel_previsto_cm", "antecedencia_efetiva_h", "status")}
                             | {"observado_cm": None, "erro_cm": None, "usado": bool(escolhido and it["modelo"] == escolhido["modelo"]),
                                "chuva_incompleta": chuva_incompleta})
    saida["historico_registros"] = atualizar_historico(novos, niveis.get(ALVO, {}))
    with open(SAIDA, "w", encoding="utf-8") as f:
        json.dump(saida, f, ensure_ascii=False, indent=1)
    for chave, h in saida["horizontes"].items():
        p = h["previsao"]
        print(chave, "nível", h["nivel_usado"], h["modelo_usado"], p and p["nivel_previsto_cm"], p and p["antecedencia_efetiva_h"])
    try:                                # só guarda dados neste PC; um erro aqui nunca atrapalha a previsão
        guardar_dados_locais(niveis, {c: chuva.get(c) or {} for c in estacoes}, agora)
    except Exception as e:      # noqa: BLE001
        print(f"[dados locais] não guardou, saídas normais preservadas: {e!r}")
    if "--acompanhar" in argv:          # opcional e por último: um erro aqui nunca atrapalha a previsão principal
        try:
            acompanhar(os.path.join(RAIZ, argv[argv.index("--acompanhar") + 1]), niveis, chuva, horas_alvo, agora, chuva_incompleta)
        except Exception as e:      # noqa: BLE001
            print(f"[acompanhar] falhou, saídas normais preservadas: {e!r}")


if __name__ == "__main__":
    sys.exit(main())
