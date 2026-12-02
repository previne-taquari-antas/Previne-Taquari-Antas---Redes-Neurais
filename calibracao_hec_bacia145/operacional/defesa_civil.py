"""Rede Hidrometeorológica da Defesa Civil RS (01/12/2026, Claude): chuva horária pela consulta `historic` da API
GraphQL pública (https://redehidrometeorologica.defesacivil.rs.gov.br/graphql; documentação em
https://sistemas.defesacivil.rs.gov.br/api-redehidrometeorologica). Só os últimos 3 meses; a consulta historic aceita
15 requisições a cada 60 s por IP; o texto da consulta é fixo (a API rejeita qualquer outro).

  estações: dados/defesa_civil_bacia.json (as 25 com chuva na bacia + 10 km em 01/12/2026)
  hora: interval HOUR_1, horário de Brasília; o rótulo `ts` é o fim da hora, igual à convenção H = (H − 1 h, H]
        (conferido contra os 3 vizinhos ANA no X78/X79: as 25 em fase com deslocamento 0)
  `chuva_mm` nulo = sem dado. Fonte opcional: falha ou estouro do tempo vira aviso, o ciclo segue.
"""
import json
import time
import urllib.request
from datetime import datetime, timedelta

import geo

URL = "https://redehidrometeorologica.defesacivil.rs.gov.br/graphql"
UA = {"Content-Type": "application/json", "User-Agent": "previne-pesquisa/1.0"}
CONSULTA = """query Historic($stationCode: String!, $startDate: String!, $endDate: String!, $interval: QueryInterval) {
  historic(
    system: Qualle_Hidrometeorologia
    client: "casa-militar-defesa-civil-rs"
    stationCode: $stationCode
    startDate: $startDate
    endDate: $endDate
    interval: $interval
    opts: { ordenacao: ASC }
  )
}"""
INTERVALO_S = 4.2          # 15 consultas / 60 s
ORCAMENTO_S = 900          # tempo máximo da fonte por ciclo


def estacoes_bacia():
    """{'DCRS_00012': {'codigo': 'DCRS-00012', 'nome', 'lat', 'lon'}}"""
    d = json.loads((geo.DADOS / "defesa_civil_bacia.json").read_text(encoding="utf-8"))
    return {"DCRS_" + e["codigo"].split("-")[1]: e for e in d["estacoes"]}


def _historic(codigo, ini, ate, timeout=120):
    body = {"query": CONSULTA, "operationName": "Historic",
            "variables": {"stationCode": codigo, "startDate": f"{ini:%Y-%m-%d %H:%M:%S}",
                          "endDate": f"{ate:%Y-%m-%d %H:%M:%S}", "interval": "HOUR_1"}}
    r = urllib.request.Request(URL, data=json.dumps(body).encode(), headers=UA)
    d = json.load(urllib.request.urlopen(r, timeout=timeout))
    if d.get("errors"):
        raise RuntimeError(json.dumps(d["errors"], ensure_ascii=False)[:200])
    return d["data"]["historic"].get("items", [])


def horarias(items):
    """{hora BRT (fim da hora): mm} dos itens da consulta historic."""
    out = {}
    for it in items:
        v = it.get("chuva_mm")
        if v is None:
            continue
        out[datetime.fromisoformat(it["ts"][:19])] = float(v)
    return out


def baixar(estacoes, ini, ate, orcamento_s=ORCAMENTO_S):
    """{cod: {h: mm}}, {cod: erro}. ini/ate em BRT (horas cheias). Respeita o limite de 15/60 s e o orçamento."""
    t0 = time.time()
    series, falhas = {}, {}
    for cod, e in estacoes.items():
        if time.time() - t0 > orcamento_s:
            falhas[cod] = "orçamento de tempo esgotado"
            continue
        for k in range(2):
            try:
                series[cod] = horarias(_historic(e["codigo"], ini - timedelta(hours=1), ate))
                break
            except Exception as exc:  # noqa: BLE001 — fonte opcional
                falhas[cod] = repr(exc)[:200]
                time.sleep(35 if "Limite" in str(exc) else 5)
        else:
            continue
        falhas.pop(cod, None)
        time.sleep(INTERVALO_S)
    return series, falhas
