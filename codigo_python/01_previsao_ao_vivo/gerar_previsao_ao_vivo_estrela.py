"""Robô AO VIVO — Estrela (86879300), RNA 4 h (alternativa, variação N(t+4)-N(t)).

Mesma linha dos robôs de Santa Tereza e Muçum:
  1) baixa a telemetria ANA (leitura exata na hora cheia, sem interpolação)
     de Estrela, Encantado e Muçum;
  2) monta as entradas na ordem exata de assets/data/estrela_modelos_ao_vivo.json;
  3) roda a RNA MATLAB (.mat, logsig/logsig) pela hierarquia
        N1 Estrela + Encantado  ->  N2 Estrela + Muçum  ->  N3 só Estrela
     (cai para o nível seguinte só quando falta algum posto na hora-base);
  4) escreve previsao_ao_vivo_estrela.json e confere as previsões passadas
     com o observado em historico_previsoes_ao_vivo_estrela.json.

Fórmulas (conferidas linha a linha contra as 71 planilhas do pacote):
  nivel                   N(t-k)
  vel_nivel               N(t) - N(t-k)
  acel_segunda_diferenca  N(t) - 2 N(t-k) + N(t-2k)
  saída                   N(t+4) - N(t);  previsão = N(t) + saída

`--validar` confere o forward de cada .mat contra as linhas de referência
copiadas das planilhas (sem rede).
"""
import datetime as dt
import hashlib
import json
import os
import sys

import numpy as np

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import gerar_previsao_ao_vivo_mucum as base  # noqa: E402  (telemetria ANA e forward MATLAB)

RAIZ = os.path.abspath(os.path.join(AQUI, "..", ".."))
MODELOS_JSON = os.path.join(RAIZ, "assets", "data", "estrela_modelos_ao_vivo.json")
SAIDA = os.path.join(RAIZ, "previsao_ao_vivo_estrela.json")
HISTORICO_SAIDA = os.path.join(RAIZ, "historico_previsoes_ao_vivo_estrela.json")
ALVO = "86879300"
LOCAL = "Estrela"
HORIZONTE_H = 4
AVISO = "EXPERIMENTAL — não é alerta oficial. RNA de pesquisa do PREVINE para Estrela (régua ANA 86879300)."
BASE_MAX_ATRASO_H = 2.0        # base mais velha que isso não é publicada
HORAS_BUSCA = 3                # procura a hora-base nas últimas 3 horas cheias
DIAS_SERIE_PUBLICA = 7
# SGB/SACE, boletim do rio Taquari: Estrela atenção 15 m, alerta 17 m, inundação 19 m.
COTA_INUNDACAO_CM = 1900
MAX_HISTORICO = 1500


def agora():
    return base.agora_brt()


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for bloco in iter(lambda: f.read(1 << 20), b""):
            h.update(bloco)
    return h.hexdigest().upper()


def carregar_modelos():
    with open(MODELOS_JSON, encoding="utf-8") as f:
        cfg = json.load(f)
    modelos = []
    for m in cfg["modelos"]:
        mat = os.path.join(RAIZ, m["arquivo_mat"])
        if m.get("modelo_sha256") and os.path.exists(mat) and sha256(mat) != m["modelo_sha256"].upper():
            raise ValueError(f"SHA-256 do MAT diverge para {m['modelo_id']}")
        m = dict(m)
        m["mat_path"] = mat
        m["inputs"] = sorted(m["inputs"], key=lambda i: i["ordem"])
        m["estacoes"] = sorted({i["estacao"] for i in m["inputs"]})
        modelos.append(m)
    return cfg, modelos


def nivel(series, cod, t):
    """Leitura exata na hora cheia; nada de vizinho ou interpolação."""
    return base.nivel_exato(series.get(cod) or {}, t, cod)


def montar_inputs(modelo, series, t):
    x = []
    for inp in modelo["inputs"]:
        cod, k, tipo = inp["estacao"], int(inp["defasagem_h"]), inp["tipo"]
        h = dt.timedelta(hours=1)
        if tipo == "nivel":
            x.append(nivel(series, cod, t - k * h))
        elif tipo == "vel_nivel":
            a, b = nivel(series, cod, t), nivel(series, cod, t - k * h)
            x.append(None if None in (a, b) else a - b)
        elif tipo == "acel_segunda_diferenca":
            a, b, c = nivel(series, cod, t), nivel(series, cod, t - k * h), nivel(series, cod, t - 2 * k * h)
            x.append(None if None in (a, b, c) else a - 2 * b + c)
        else:
            raise ValueError(f"tipo de entrada não suportado: {tipo}")
    return x


def faltantes(modelo, x):
    return [
        {"ordem": i["ordem"], "input": i["nome"], "estacao": i["estacao"], "tipo": i["tipo"], "defasagem_h": i["defasagem_h"]}
        for i, v in zip(modelo["inputs"], x) if v is None
    ]


def fora_da_faixa(modelo, x):
    fora = []
    for i, v in zip(modelo["inputs"], x):
        lo, hi = i["faixa_treino"]
        if v < lo or v > hi:
            fora.append({"input": i["nome"], "valor": round(float(v), 1), "faixa_treino": [lo, hi]})
    return fora


def escolher(modelos, series, horas_base):
    """Primeira hora-base (mais recente primeiro) em que algum nível da hierarquia fecha todas as entradas."""
    tentativas = []
    for t in horas_base:
        for m in modelos:
            x = montar_inputs(m, series, t)
            falt = faltantes(m, x)
            tentativas.append({"hora_base": t.isoformat(timespec="minutes"), "nivel": m["nivel"],
                               "modelo": m["modelo_id"], "inputs_faltantes_n": len(falt), "inputs_faltantes": falt})
            if not falt:
                return t, m, x, tentativas
    return None, None, None, tentativas


# ---------- histórico prospectivo ----------
def ler_json(path, padrao):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return padrao


def atualizar_historico(previsao, series):
    hist = ler_json(HISTORICO_SAIDA, {}).get("registros", [])
    if previsao:
        chave = f"{LOCAL}|{HORIZONTE_H}h|{previsao['modelo']}|{previsao['hora_modelo']}"
        novo = {k: previsao[k] for k in ("modelo", "nivel_hierarquia", "hora_modelo", "hora_alvo",
                                         "nivel_modelo_cm", "nivel_previsto_cm", "fora_faixa_treino")}
        novo.update({"id": chave, "horizonte": f"{HORIZONTE_H}h", "horizonte_h": HORIZONTE_H,
                     "estacao": ALVO, "local": LOCAL, "status_auditoria": "aguardando",
                     "criado_em": previsao["consultado_em"]})
        antigos = {r.get("id"): r for r in hist}
        if chave in antigos:
            for k in ("observado_cm", "erro_cm", "erro_abs_cm", "status_auditoria"):
                if k in antigos[chave]:
                    novo[k] = antigos[chave][k]
            hist = [novo if r.get("id") == chave else r for r in hist]
        else:
            hist.append(novo)
    serie_alvo = series.get(ALVO) or {}
    ultima = max(serie_alvo) if serie_alvo else None
    for r in hist:
        if r.get("status_auditoria") == "conferido":
            continue
        alvo = base._parse_hora(r.get("hora_alvo"))
        if alvo is None:
            continue
        obs = nivel(series, ALVO, alvo)
        if obs is not None:
            erro = float(r["nivel_previsto_cm"]) - obs
            r.update({"observado_cm": round(obs), "erro_cm": round(erro, 1), "erro_abs_cm": round(abs(erro), 1),
                      "status_auditoria": "conferido"})
        elif ultima is not None and ultima >= alvo + dt.timedelta(minutes=30):
            r["status_auditoria"] = "sem_dado_ana"
    hist = sorted(hist, key=lambda r: r.get("hora_modelo") or "")[-MAX_HISTORICO:]
    with open(HISTORICO_SAIDA, "w", encoding="utf-8") as f:
        json.dump({"local": LOCAL, "estacao": ALVO, "atualizado_em": agora().isoformat(timespec="seconds"),
                   "registros": hist}, f, ensure_ascii=False, indent=1)
    return hist


def resumo_auditoria(hist):
    conf = [r for r in hist if r.get("status_auditoria") == "conferido"]
    lim = agora() - dt.timedelta(hours=24)
    ult24 = [r for r in conf if (base._parse_hora(r.get("hora_alvo")) or lim) > lim]
    mae = lambda rs: round(sum(r["erro_abs_cm"] for r in rs) / len(rs), 1) if rs else None
    return {"n_conferidas": len(conf), "mae_24h_cm": mae(ult24), "mae_ultimas_12_cm": mae(conf[-12:]),
            "maior_erro_abs_24h_cm": max((r["erro_abs_cm"] for r in ult24), default=None),
            "ultimas_conferidas": conf[-12:]}


def serie_publica(series):
    anterior = ler_json(SAIDA, {})
    serie = {}
    for item in anterior.get("serie_observada_ana", []):
        h = base._parse_hora(item.get("hora"))
        if h is not None and base.nivel_plausivel(item.get("nivel_cm"), ALVO):
            serie[h] = float(item["nivel_cm"])
    serie.update(series.get(ALVO) or {})
    inicio = agora() - dt.timedelta(days=DIAS_SERIE_PUBLICA)
    return [{"hora": h.isoformat(timespec="minutes"), "nivel_cm": round(v, 1)}
            for h, v in sorted(serie.items()) if h >= inicio]


def main():
    cfg, modelos = carregar_modelos()
    estacoes = [ALVO] + sorted({e for m in modelos for e in m["estacoes"]} - {ALVO})
    series = base.buscar_series_paralelo(estacoes, base.buscar_ana, max_workers=1)
    consultado = agora()
    raw = base.ULTIMA_RAW.get(ALVO)
    pacote = {
        "local": LOCAL, "estacao": ALVO, "horizonte_h": HORIZONTE_H, "versao": cfg.get("versao"),
        "aviso": AVISO, "consultado_em": consultado.isoformat(timespec="seconds"),
        "consultado_em_utc": base.iso_utc(consultado),
        "telemetria_ultima_em": raw[0].isoformat() if raw else None,
        "nivel_atual_cm": round(raw[1]) if raw else None,
        "postos_status": {e: {"leituras": len(series.get(e) or {}),
                              "ultima": (max(series[e]).isoformat() if series.get(e) else None)} for e in estacoes},
        "hierarquia": [{"nivel": m["nivel"], "modelo": m["modelo_id"], "rotulo": m["rotulo"],
                        "postos": m["estacoes"], "metricas": {k: v for k, v in m["metricas_recalculadas"].items() if k != "eventos"}}
                       for m in modelos],
        "ressalvas": cfg.get("ressalvas", []),
    }
    previsao = None
    if not raw:
        pacote.update(status="sem telemetria recente de Estrela (ANA)", disponivel=False, nivel_previsto_cm=None)
    else:
        h0 = raw[0].replace(minute=0, second=0, microsecond=0)
        horas = [h0 - dt.timedelta(hours=k) for k in range(HORAS_BUSCA)]
        t, m, x, tentativas = escolher(modelos, series, horas)
        pacote["tentativas"] = tentativas[:9]
        if m is None:
            pacote.update(status="entradas incompletas nas últimas horas cheias; sem previsão neste ciclo",
                          disponivel=False, nivel_previsto_cm=None)
        else:
            atraso = (consultado - t).total_seconds() / 3600
            variacao = base.prever(m["mat_path"], x)
            n0 = nivel(series, ALVO, t)
            prev = n0 + variacao
            fora = fora_da_faixa(m, x)
            previsao = {
                "modelo": m["modelo_id"], "nivel_hierarquia": m["nivel"], "papel": m["papel"], "rotulo": m["rotulo"],
                "hora_modelo": t.isoformat(), "hora_alvo": (t + dt.timedelta(hours=HORIZONTE_H)).isoformat(),
                "nivel_modelo_cm": round(n0), "variacao_prevista_cm": round(variacao, 1),
                "nivel_previsto_cm": round(prev), "input_labels": [i["nome"] for i in m["inputs"]],
                "input_values": [round(float(v), 3) for v in x],
                "fora_faixa_treino": bool(fora), "entradas_fora_faixa": fora,
                "idade_base_h": round(atraso, 2), "consultado_em": pacote["consultado_em"],
                "metricas_recalculadas": m["metricas_recalculadas"],
            }
            if atraso > BASE_MAX_ATRASO_H + 1:
                pacote.update(status=f"base {t:%d/%m %H:%M} velha demais ({atraso:.1f} h); previsão não publicada",
                              disponivel=False, nivel_previsto_cm=None, previsao_candidata=previsao)
                previsao = None
            elif not base.nivel_plausivel(prev, ALVO):
                pacote.update(status=f"previsão rejeitada ({prev:.0f} cm fora da faixa plausível)",
                              disponivel=False, nivel_previsto_cm=None, previsao_candidata=previsao)
                previsao = None
            else:
                status = "ok"
                if m["nivel"] != "N1":
                    status += f" - usando reserva {m['nivel']} ({m['rotulo']})"
                if fora:
                    status += " - atenção: entradas fora da faixa das cheias de treino (rio baixo); previsão pouco confiável"
                pacote.update(previsao)
                pacote.update(status=status, disponivel=True)
    compativel_painel(pacote, previsao)
    if not raw:
        # A ANA não devolveu leitura: guarda a rodada anterior e registra só a tentativa que falhou.
        anterior = ler_json(SAIDA, {})
        if anterior.get("nivel_atual_cm") is not None:
            anterior.update(ultima_tentativa_em=pacote["consultado_em"], ultima_tentativa_status="falha",
                            ultima_tentativa_motivo=pacote["status"])
            with open(SAIDA, "w", encoding="utf-8") as f:
                json.dump(anterior, f, ensure_ascii=False, indent=1)
            print("sem telemetria; rodada anterior mantida em", SAIDA)
            return
    hist = atualizar_historico(previsao, series)
    pacote["auditoria"] = resumo_auditoria(hist)
    pacote["serie_observada_ana"] = serie_publica(series)
    with open(SAIDA, "w", encoding="utf-8") as f:
        json.dump(pacote, f, ensure_ascii=False, indent=1)
    print("escrito", SAIDA, "|", pacote.get("status"), "|", pacote.get("nivel_atual_cm"), "->", pacote.get("nivel_previsto_cm"))


def compativel_painel(pacote, previsao):
    """Campos no mesmo formato do feed de Muçum, para a página usar o mesmo painel (previsao_panorama.js)."""
    pacote["modo"] = "ao_vivo"
    pacote["horizonte"] = f"{HORIZONTE_H}h"
    pacote["cota_inundacao_cm"] = COTA_INUNDACAO_CM
    pacote["gerado_em"] = pacote.get("hora_modelo") or pacote["consultado_em"]
    pacote["nivel_rio_agora_cm"] = pacote.get("nivel_atual_cm")
    pacote["nivel_rio_agora_em"] = pacote.get("telemetria_ultima_em")
    pacote["telemetria_ultima_nivel_cm"] = pacote.get("nivel_atual_cm")
    pacote["horizontes"] = {}
    if previsao:
        pacote["modelo_papel"] = "principal"
        pacote["horizontes"][f"{HORIZONTE_H}h"] = dict(
            previsao, modo="ao_vivo", horizonte=f"{HORIZONTE_H}h", horizonte_h=HORIZONTE_H, estacao=ALVO,
            local=LOCAL, modelo_papel="principal", disponivel=True, status=pacote.get("status"),
            gerado_em=previsao["hora_modelo"], telemetria_ultima_em=pacote.get("telemetria_ultima_em"),
            nivel_rio_agora_cm=pacote.get("nivel_atual_cm"))


def validar():
    _, modelos = carregar_modelos()
    pior = 0.0
    for m in modelos:
        for ref in m["referencia_planilha"]:
            pior = max(pior, abs(base.prever(m["mat_path"], ref["x"]) - ref["variacao_cm"]))
        print(m["nivel"], m["modelo_id"], "OK")
    print(f"maior diferença forward x planilha: {pior:.2e} cm")
    if pior > 1e-6:
        raise SystemExit("forward diverge da planilha")


if __name__ == "__main__":
    validar() if "--validar" in sys.argv else main()
