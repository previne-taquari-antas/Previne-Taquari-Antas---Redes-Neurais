"""Controle de qualidade da telemetria de nivel ANA usada pelos robos ao vivo.

Duas falhas reais de sensor ja chegaram as RNAs como se fossem leituras
validas, porque o unico filtro era a faixa global de nivel plausivel:

* salto impossivel: em 06/10/2026 a 86298000 saltou de 171 para 1475 e
  1892 cm em 2 h, sem chuva nem subida em nenhuma outra estacao, e ficou
  em ~1830 cm por horas. O 4h de Santa Tereza publicou +273 cm falsos;
* sensor travado: a 86306000 repetiu -332 cm de 21/09/2026 ate dezembro, e a
  86505500 repete 115 cm desde 22/07/2026 (ainda travada em 20/12/2026).

As regras sao as do controle de qualidade do treino:

* uma leitura que se afasta da ultima leitura aceita mais do que o limite da
  estacao (8 x o percentil 99,9 da variacao horaria no historico limpo
  2017-2026, minimo 150 cm) e descartada, e as seguintes tambem, ate o nivel
  voltar ao patamar. A referencia so e refeita apos interrupcao real da
  telemetria (> 3 h sem leitura), nunca durante um erro continuo. A primeira
  leitura da serie so vira referencia se estiver a ate 2x o limite da
  mediana da serie, para que uma janela que ja comeca no meio de um defeito nao
  transforme o valor errado em referencia;
* o mesmo valor repetido por >= 72 h vira dado ausente. Um rio parado por
  24 h continua valendo.

Nada e interpolado ou substituido: o que nao passa vira dado ausente, e o
modelo que depende dele cai na hierarquia ou fica sem previsao.

Modulo sem dependencias: usado pelo robo de Santa Tereza
(previne/robo/gerar_previsao_ao_vivo.py) e pelos de Muçum e Estrela
(codigo_python/01_previsao_ao_vivo/).
"""
from __future__ import annotations

import datetime as dt
import statistics

# 8 x p99,9 da variacao horaria (cm), historico limpo 2017-2026, minimo 150.
SALTO_MAX_CM_POR_ESTACAO = {
    "86472600": 808, "86472000": 938, "86125130": 150, "86306000": 2010,
    "86448000": 440, "86507000": 1442, "86125500": 368, "86298000": 581,
    "86430900": 597, "86447000": 1093, "86505500": 3114, "86510000": 730,
}
SALTO_MAX_PADRAO_CM = 600.0
SALTO_REANCORA_APOS = dt.timedelta(hours=3)
TRAVADO_MIN = dt.timedelta(hours=72)
# Um buraco longo na telemetria encerra a sequencia de valores repetidos:
# duas leituras iguais separadas por um dia sem dados nao provam sensor travado.
TRAVADO_LACUNA_MAX = dt.timedelta(hours=6)


def limite_salto_cm(cod):
    return float(SALTO_MAX_CM_POR_ESTACAO.get(str(cod), SALTO_MAX_PADRAO_CM))


def filtrar_saltos_impossiveis(cod, serie):
    """Retorna (serie_limpa, info_ou_None)."""
    limite = limite_salto_cm(cod)
    pontos = []
    for t in sorted(serie):
        try:
            pontos.append((t, float(serie[t])))
        except (TypeError, ValueError):
            continue
    if not pontos:
        return {}, None
    mediana = statistics.median(v for _, v in pontos)
    limpa, rejeitados = {}, []
    ancora, anterior = None, None
    for t, valor in pontos:
        interrompida = anterior is not None and (t - anterior) > SALTO_REANCORA_APOS
        anterior = t
        if ancora is None:
            # Folga de 2x: numa cheia que ocupa boa parte da janela a primeira
            # leitura (rio ainda baixo) fica longe da mediana sem estar errada.
            aceita = abs(valor - mediana) <= 2 * limite
        elif interrompida:
            aceita = True
        else:
            aceita = abs(valor - ancora) <= limite
        if not aceita:
            rejeitados.append((t, valor))
            continue
        limpa[t] = serie[t]
        ancora = valor
    if not rejeitados:
        return limpa, None
    info = {
        "limite_cm": limite,
        "n_descartadas": len(rejeitados),
        "primeira": rejeitados[0][0].isoformat(timespec="minutes"),
        "ultima": rejeitados[-1][0].isoformat(timespec="minutes"),
        "ultimo_valor_cm": rejeitados[-1][1],
    }
    return limpa, info


def filtrar_sensor_travado(cod, serie):
    """Retorna (serie_limpa, info_ou_None); info descreve a sequencia mais recente."""
    horas = sorted(serie)
    limpa = dict(serie)
    info = None
    i = 0
    while i < len(horas):
        j = i
        while (j + 1 < len(horas)
               and serie[horas[j + 1]] == serie[horas[i]]
               and horas[j + 1] - horas[j] <= TRAVADO_LACUNA_MAX):
            j += 1
        if horas[j] - horas[i] >= TRAVADO_MIN:
            for t in horas[i:j + 1]:
                limpa.pop(t, None)
            info = {
                "valor_cm": serie[horas[i]],
                "desde": horas[i].isoformat(timespec="minutes"),
                "ate": horas[j].isoformat(timespec="minutes"),
                "n_descartadas": j - i + 1,
            }
        i = j + 1
    return limpa, info


def aplicar_qc_nivel(cod, serie):
    """Aplica travado e depois salto. Retorna (serie_limpa, qc).

    qc = {"sensor_travado": info|None, "salto_impossivel": info|None}.
    O travado vem primeiro para que um patamar falso longo nao vire referencia
    do filtro de salto.
    """
    serie = dict(serie or {})
    serie, travado = filtrar_sensor_travado(cod, serie)
    serie, salto = filtrar_saltos_impossiveis(cod, serie)
    return serie, {"sensor_travado": travado, "salto_impossivel": salto}


def aplicar_qc_series(series, registro, prefixo="ANA QC"):
    """Aplica o QC em todas as series de nivel do dicionario (chaves sem '__').

    Atualiza ``series`` no lugar e grava em ``registro`` o QC das estacoes com
    alguma leitura descartada. Retorna ``registro``.
    """
    for cod in list(series):
        atual = series[cod]
        if str(cod).startswith("__") or not isinstance(atual, dict) or not atual:
            continue
        limpa, qc = aplicar_qc_nivel(cod, atual)
        series[cod] = limpa
        if qc["sensor_travado"] or qc["salto_impossivel"]:
            registro[str(cod)] = qc
            if qc["sensor_travado"]:
                q = qc["sensor_travado"]
                print(f"[{prefixo} {cod}] sensor travado em {q['valor_cm']} cm de {q['desde']} a {q['ate']}; "
                      f"{q['n_descartadas']} leituras descartadas")
            if qc["salto_impossivel"]:
                q = qc["salto_impossivel"]
                print(f"[{prefixo} {cod}] {q['n_descartadas']} leituras com salto impossivel "
                      f"(> {q['limite_cm']:.0f} cm) descartadas de {q['primeira']} a {q['ultima']}")
    return registro


def status_qc(qc):
    if not qc:
        return None
    if qc.get("sensor_travado"):
        return "SENSOR_TRAVADO"
    if qc.get("salto_impossivel"):
        return "ATENCAO_SALTO_IMPOSSIVEL"
    return None
