#!/usr/bin/env python3
"""Testes offline (sem rede e sem eccodes) do robo de previsoes antigas.

Roda com:  python -B scripts/historico_bacia/test_baixar_previsoes_antigas.py
"""
import datetime as dt
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import baixar_previsoes_antigas as P  # noqa: E402


def test_chuva_diaria_intervalos_de_3h():
    # 1 mm a cada 3 h: dia local = 8 intervalos = 8 mm
    msgs = [(a, a + 3, 1.0) for a in range(0, 171, 3)]
    d = P.chuva_diaria(msgs)
    assert d[1] == 8.0 and d[7] == 8.0, d


def test_chuva_diaria_padrao_gefs_6h():
    # GEFS operacional: alterna (0-3) e (0-6) dentro de cada janela de 6 h
    msgs = []
    for j in range(0, 174, 6):
        msgs += [(j, j + 3, 2.0), (j, j + 6, 5.0)]   # 2 mm na 1a metade, 3 mm na 2a
    d = P.chuva_diaria(msgs, dias=2)
    # dia 1 = 3 h a 27 h: 3 mm (3-6) + 5*3 (6-24) + 2 (24-27) = 20
    assert d[1] == 20.0, d


def test_dia_incompleto_fica_vazio():
    msgs = [(a, a + 3, 1.0) for a in range(0, 51, 3) if a != 12]   # falta 12-15 h
    d = P.chuva_diaria(msgs, dias=2)
    assert 1 not in d and d[2] == 8.0, d                   # lacuna no dia 1 nao apaga o dia 2


def test_lacuna_nao_apaga_dias_seguintes():
    # caso do revisor: 1 mm/3 h ate 171 h, so 30-33 h vazio -> dia 2 vazio, dias 1 e 3-7 = 8 mm
    msgs = [(a, a + 3, float("nan") if a == 30 else 1.0) for a in range(0, 171, 3)]
    d = P.chuva_diaria(msgs)
    assert d == {1: 8.0, 3: 8.0, 4: 8.0, 5: 8.0, 6: 8.0, 7: 8.0}, d
    msgs = [(a, a + 3, 1.0) for a in range(0, 27, 3)] + [(27, 30, float("nan"))]
    assert P.chuva_diaria(msgs, dias=2) == {1: 8.0}


def test_negativo_vira_zero():
    msgs = [(a, a + 3, -0.1 if a == 6 else 1.0) for a in range(0, 27, 3)]
    assert P.chuva_diaria(msgs, dias=1) == {1: 7.0}


def test_faixas_idx():
    idx = ("1:0:d=2024042900:HGT:500 mb:3 hour fcst:ENS=+1\n"
           "2:1000:d=2024042900:APCP:surface:0-3 hour acc fcst:ENS=+1\n"
           "3:2500:d=2024042900:TMP:2 m above ground:3 hour fcst:ENS=+1\n"
           "4:4000:d=2024042900:APCP:surface:0-180 hour acc fcst:ENS=+1\n")
    assert P.faixas_apcp(idx, 171) == [(1000, 2499)]
    assert P.faixas_apcp(idx, 200) == [(1000, 2499), (4000, None)]


def test_index_ecmwf():
    idx = ('{"param": "2t", "_offset": 0, "_length": 100}\n'
           '{"param": "tp", "_offset": 100, "_length": 50}\n'
           'lixo\n{"param": "msl", "_offset": 150, "_length": 70}\n')
    assert P.faixas_index_ecmwf(idx) == [(100, 149)]


def test_acumulado_desde_zero_ecmwf():
    # ECMWF: tp acumulado de 0 h ate o passo (0-3, 0-6, ...): 1 mm/3 h -> 8 mm/dia
    msgs = [(0, b, b / 3.0) for b in range(3, 172, 3)]
    assert P.chuva_diaria(msgs) == {k: 8.0 for k in range(1, 8)}


def test_passos_ecmwf():
    ps = P.passos_ecmwf()
    assert 144 in ps and 147 not in ps and 150 in ps and ps[-1] == 168, ps[-5:]
    # acumulado desde 0 h so nos passos publicados: dias 1-5 completos, 6-7 vazios
    msgs = [(0, b, b / 3.0) for b in ps]
    assert P.chuva_diaria(msgs) == {k: 8.0 for k in range(1, 6)}


def test_rodada_incompleta_e_refeita():
    """Rodada que volta com so parte dos dias nao fica marcada como feita."""
    import json
    import tempfile
    orig = {k: getattr(P, k) for k in ("SAIDA", "ARQ", "MANIFESTO", "MEMBROS", "INICIO_ECMWF",
                                         "rodadas_de_interesse", "descobrir", "baixar_reforecast", "anel_mascara")}
    chamadas = []

    def falso(d, m, anel, cache):
        chamadas.append(d)
        return {1: 5.0} if len(chamadas) == 1 else {k: 5.0 for k in range(1, 8)}

    with tempfile.TemporaryDirectory() as tmp:
        try:
            P.SAIDA = Path(tmp); P.ARQ = Path(tmp) / "x.csv.gz"; P.MANIFESTO = Path(tmp) / "m.json"
            P.MEMBROS = ["c00"]; P.INICIO_ECMWF = dt.date(2099, 1, 1)
            P.rodadas_de_interesse = lambda: [dt.date(2011, 7, 18)]
            P.descobrir = lambda: {}
            P.baixar_reforecast = falso
            P.anel_mascara = lambda: []
            P.main(["--orcamento-min", "5"])
            man = json.loads(P.MANIFESTO.read_text())
            assert "2011-07-18|c00" not in man["feitas"] and "2011-07-18|c00" in man["parciais"]
            P.main(["--orcamento-min", "5"])
            man = json.loads(P.MANIFESTO.read_text())
            assert len(chamadas) == 2 and man["feitas"]["2011-07-18|c00"] == 7 and not man["parciais"]
            P.main(["--orcamento-min", "5"])
            assert len(chamadas) == 2                                   # completa: nao baixa de novo
        finally:
            for k, v in orig.items():
                setattr(P, k, v)


def test_mascara():
    anel = P.anel_mascara()
    assert P.dentro(-51.75, -29.15, anel)        # Muçum/Santa Tereza: dentro
    assert not P.dentro(-51.2, -30.03, anel)     # Porto Alegre: fora
    assert not P.dentro(-49.0, -28.5, anel)


def test_rodadas():
    datas = P.rodadas_de_interesse()
    assert datas and all(P.INICIO_REFC <= d <= P.FIM_REFC or d >= P.INICIO_OPER for d in datas)
    assert min(datas) >= dt.date(2000, 1, 1), min(datas)     # nada antes do reprocessamento
    assert dt.date(2024, 4, 29) in datas and dt.date(2023, 9, 2) in datas, "cheias 2023-24 fora"
    assert not any(dt.date(2020, 1, 1) <= d < P.INICIO_OPER for d in datas)
    print(f"   {len(datas)} rodadas x {len(P.MEMBROS)} membros")


def test_ler_grib_sintetico():
    """GRIB2 sintetico em grade global 0,5 grau: 1 mm/3 h em toda a bacia."""
    try:
        import eccodes
        import numpy as np
    except ImportError:
        print("   (eccodes ausente: teste pulado)")
        return
    import tempfile
    with tempfile.NamedTemporaryFile(suffix=".grib2", delete=False) as out:
        for a in range(0, 51, 3):
            gid = eccodes.codes_grib_new_from_samples("regular_ll_sfc_grib2")
            for k, v in [("Ni", 720), ("Nj", 361), ("iScansNegatively", 0), ("jScansPositively", 0),
                         ("latitudeOfFirstGridPointInDegrees", 90.0), ("longitudeOfFirstGridPointInDegrees", 0.0),
                         ("latitudeOfLastGridPointInDegrees", -90.0), ("longitudeOfLastGridPointInDegrees", 359.5),
                         ("iDirectionIncrementInDegrees", 0.5), ("jDirectionIncrementInDegrees", 0.5),
                         ("discipline", 0), ("parameterCategory", 1), ("parameterNumber", 8),
                         ("productDefinitionTemplateNumber", 8), ("stepType", "accum"),
                         ("startStep", a), ("endStep", a + 3)]:
                eccodes.codes_set(gid, k, v)
            eccodes.codes_set_values(gid, np.full(361 * 720, 9.0))
            lats = eccodes.codes_get_array(gid, "latitudes")
            lons = eccodes.codes_get_array(gid, "longitudes")
            vals = np.where((lats < -27.5) & (lats > -30.5) & (lons > 306.5) & (lons < 311), 1.0, 9.0)
            eccodes.codes_set_values(gid, vals)
            eccodes.codes_write(gid, out)
            eccodes.codes_release(gid)
        nome = out.name
    msgs = P.ler_grib(nome, P.anel_mascara(), {})
    assert len(msgs) == 17 and all(abs(m[2] - 1.0) < 1e-9 for m in msgs), msgs[:3]
    assert P.chuva_diaria(msgs, dias=2) == {1: 8.0, 2: 8.0}

    # ECMWF: grade de -180 a 179,5 grau e tp em metros (0,001 m = 1 mm)
    with tempfile.NamedTemporaryFile(suffix=".grib2", delete=False) as out:
        for b in (3, 6):
            gid = eccodes.codes_grib_new_from_samples("regular_ll_sfc_grib2")
            for k, v in [("Ni", 720), ("Nj", 361), ("iScansNegatively", 0), ("jScansPositively", 0),
                         ("latitudeOfFirstGridPointInDegrees", 90.0), ("longitudeOfFirstGridPointInDegrees", -180.0),
                         ("latitudeOfLastGridPointInDegrees", -90.0), ("longitudeOfLastGridPointInDegrees", 179.5),
                         ("iDirectionIncrementInDegrees", 0.5), ("jDirectionIncrementInDegrees", 0.5),
                         ("productDefinitionTemplateNumber", 8), ("paramId", 228), ("stepType", "accum"),
                         ("startStep", 0), ("endStep", b)]:
                eccodes.codes_set(gid, k, v)
            eccodes.codes_set_values(gid, np.full(361 * 720, 0.001 * b / 3))
            eccodes.codes_write(gid, out)
            eccodes.codes_release(gid)
        nome = out.name
    msgs = P.ler_grib(nome, P.anel_mascara(), {})
    assert [(a, b) for a, b, _ in msgs] == [(0, 3), (0, 6)] and abs(msgs[1][2] - 2.0) < 1e-4, msgs


if __name__ == "__main__":
    for nome, f in list(globals().items()):
        if nome.startswith("test_"):
            f()
            print("ok", nome)
