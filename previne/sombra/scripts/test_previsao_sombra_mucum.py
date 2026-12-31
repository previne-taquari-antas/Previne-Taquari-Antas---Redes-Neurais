#!/usr/bin/env python3
"""Testes do robô em sombra de Muçum (RNAs v2): contrato de chuva, QC ao vivo e hierarquia."""
from __future__ import annotations

import datetime as dt
import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "codigo_python" / "01_previsao_ao_vivo" / "gerar_previsao_sombra_mucum.py"
SPEC = importlib.util.spec_from_file_location("sombra_mucum", SCRIPT)
S = importlib.util.module_from_spec(SPEC)
assert SPEC.loader is not None
SPEC.loader.exec_module(S)

T0 = dt.datetime(2026, 9, 22, 10, 0)


def horas(n, inicio=T0):
    return [inicio - dt.timedelta(hours=i) for i in range(n)]


class SombraMucumTests(unittest.TestCase):
    def test_slow_source_does_not_block_completed_observations(self) -> None:
        import threading
        gate = threading.Event()
        started = []
        def collect(item):
            started.append(item)
            if item == "fast":
                return {T0: 3.0}
            gate.wait(2)
            return {T0: 99.0}
        try:
            dados, ausentes = S.coletar_limitado(
                ["fast", "slow"] + [f"queued{i}" for i in range(10)],
                collect, limite_s=0.05, workers=1)
            self.assertEqual(dados, {"fast": {T0: 3.0}})
            self.assertIn("slow", ausentes)
            self.assertEqual(len(ausentes), 11)
            self.assertEqual(started, ["fast", "slow"])
        finally:
            gate.set()

    def test_failed_source_is_missing_and_never_zero(self) -> None:
        def collect(item):
            if item == "broken":
                raise OSError("unavailable")
            return {T0: 0.0}  # Zero realmente observado continua valido.
        dados, ausentes = S.coletar_limitado(["observed", "broken"], collect, 1)
        self.assertEqual(dados, {"observed": {T0: 0.0}})
        self.assertEqual(ausentes, ["broken"])

    def test_rain_hour_label_is_past_only(self) -> None:
        xml = b"""<?xml version="1.0"?><root>
        <r><DataHora>2026-09-22 09:15:00</DataHora><Nivel>500</Nivel><Chuva>1</Chuva></r>
        <r><DataHora>2026-09-22 10:00:00</DataHora><Nivel>510</Nivel><Chuva>2</Chuva></r>
        <r><DataHora>2026-09-22 10:15:00</DataHora><Nivel>515</Nivel><Chuva>4</Chuva></r>
        <r><DataHora>2026-09-22 10:30:00</DataHora><Nivel>520</Nivel><Chuva>-1</Chuva></r>
        </root>"""
        niveis, chuva = S.series_da_resposta(xml)
        self.assertEqual(niveis, {T0: 510.0})                  # só hora cheia exata
        self.assertEqual(chuva[T0], 3.0)                      # (09:00, 10:00] = 09:15 + 10:00
        self.assertEqual(chuva[T0 + dt.timedelta(hours=1)], 4.0)  # 10:15 vai para 11:00; negativo ignorado

    def test_mean_of_station_accumulations(self) -> None:
        chuva = {"A": {h: 1.0 for h in horas(6)}, "B": {h: 2.0 for h in horas(5)}, "C": {}}
        inp = {"tipo": "chuva_acum", "janela_h": 6, "estacoes": ["A", "B", "C"], "nome": "c"}
        x, faltam = S.montar_entradas([inp], {}, chuva, T0)
        self.assertEqual(x, [6.0])          # B incompleto e C vazio ficam fora (COUNT/AVERAGE)
        x, faltam = S.montar_entradas([dict(inp, estacoes=["C"])], {}, chuva, T0)
        self.assertEqual(faltam, ["c"])     # nenhum posto com valor -> ausente, nunca zero

    def test_rain_difference_is_mean_of_station_differences(self) -> None:
        chuva = {"A": {h: (2.0 if i < 24 else 1.0) for i, h in enumerate(horas(48))}}
        inp = {"tipo": "chuva_diferenca", "janela_h": 24, "janela_anterior_h": 24, "estacoes": ["A"], "nome": "d"}
        x, _ = S.montar_entradas([inp], {}, chuva, T0)
        self.assertEqual(x, [24.0])

    def test_level_formulas_match_training(self) -> None:
        n = {"X": {h: float(100 + 10 * (20 - i) + (i % 3)) for i, h in enumerate(horas(21))}}
        inputs = [{"tipo": "nivel", "estacao": "X", "defasagem_h": 0, "nome": "n"},
                  {"tipo": "vel_nivel", "estacao": "X", "defasagem_h": 4, "nome": "d4"},
                  {"tipo": "acel_nivel", "estacao": "X", "defasagem_h": 12, "nome": "a12"}]
        x, faltam = S.montar_entradas(inputs, n, {}, T0)
        N = lambda k: n["X"][T0 - dt.timedelta(hours=k)]
        self.assertEqual(faltam, [])
        self.assertEqual(x, [N(0), N(0) - N(4), (N(0) - N(1)) - (N(12) - N(13))])

    def test_exp_idw_rain_filter(self) -> None:
        # 2 postos, 1 sub-bacia; B sem dado em uma hora -> só A entra (IDW renormaliza)
        hs = sorted(horas(60))
        chuva = {"A": {h: 0.0 for h in hs}, "B": {h: 0.0 for h in hs}}
        chuva["A"][T0 - dt.timedelta(hours=1)] = 4.0
        chuva["B"][T0 - dt.timedelta(hours=1)] = 2.0
        chuva["B"].pop(T0)
        chuva["A"][T0] = 3.0
        inp = {"tipo": "chuva_exp_idw", "tau_h": 12, "postos": ["A", "B"], "pesos_idw_sub_x_posto": [[1.0, 1.0]],
               "areas_km2": [10.0], "nome": "c"}
        x, faltam = S.montar_entradas([inp], {}, chuva, T0)
        a = 2.718281828459045 ** (-1 / 12)
        self.assertEqual(faltam, [])
        self.assertAlmostEqual(x[0], a * 3.0 + 3.0, places=9)
        # janela curta (sem aquecimento) -> ausente
        curto = {"A": {h: 1.0 for h in horas(10)}}
        x, faltam = S.montar_entradas([dict(inp, postos=["A"], pesos_idw_sub_x_posto=[[1.0]])], {}, curto, T0)
        self.assertEqual(faltam, ["c"])

    def test_mm3_level_is_mean_of_last_three_hourly_changes(self) -> None:
        n = {"X": {T0: 130.0, T0 - dt.timedelta(hours=1): 120.0, T0 - dt.timedelta(hours=2): 100.0, T0 - dt.timedelta(hours=3): 100.0}}
        inp = {"tipo": "mm3_nivel", "estacao": "X", "nome": "m"}
        x, _ = S.montar_entradas([inp], n, {}, T0)
        self.assertAlmostEqual(x[0], (10 + 20 + 0) / 3)
        n["X"].pop(T0 - dt.timedelta(hours=3))                    # 2 variações bastam (min_periods=2 do treino)
        self.assertAlmostEqual(S.montar_entradas([inp], n, {}, T0)[0][0], 15.0)
        n["X"].pop(T0 - dt.timedelta(hours=1))                    # só 0 variação completa -> ausente
        self.assertEqual(S.montar_entradas([inp], n, {}, T0)[1], ["m"])

    def test_area_rain_idw_windows(self) -> None:
        S.POSTOS_IDW[:] = ["A", "B"]
        S.REGIOES_CHUVA.clear()
        S.REGIOES_CHUVA["R"] = {"areas_km2": [1.0, 3.0], "pesos_idw_sub_x_posto": [[1.0, 0.0001], [0.0001, 1.0]]}
        S._CACHE_AREA.clear()
        hs = horas(60)
        chuva = {"A": {h: 1.0 for h in hs}, "B": {h: 2.0 for h in hs}}
        chuva["B"].pop(T0)                                        # só A na hora T0 -> as duas sub-bacias recebem A
        base = lambda k: {"tipo": "chuva_area", "regiao": "R", "nome": f"c{k}"}
        x, faltam = S.montar_entradas([base(1) | {"op": "acum", "janela_h": 2}, base(2) | {"op": "dif", "janela_h": 24}], {}, chuva, T0)
        p = (1.0 * (1 + 0.0001 * 2) / 1.0001 + 3.0 * (0.0001 * 1 + 2) / 1.0001) / 4   # média por área numa hora com A e B
        self.assertEqual(faltam, [])
        self.assertAlmostEqual(x[0], 1.0 + p, places=9)
        self.assertAlmostEqual(x[1], (1.0 + 23 * p) - 24 * p, places=9)
        vazio = {"A": {}, "B": {}}
        self.assertEqual(S.montar_entradas([base(3) | {"op": "acum", "janela_h": 2}], {}, vazio, T0)[1], ["c3"])   # nunca zero
        S._CACHE_AREA.clear()

    def test_mixture_uses_first_complete_ridge_and_trees(self) -> None:
        import json, tempfile
        from unittest import mock
        arv = {"colunas": ["a"], "modelos": [{"base_score": 10.0, "arvores": [[[0, 5.0, 1, 2, 2, 0.0], [-1, 0, -1, -1, -1, 1.0], [-1, 0, -1, -1, -1, -1.0]]]}]}
        self.assertEqual(S.avaliar_xgb(arv, [3.0]), 11.0)
        self.assertEqual(S.avaliar_xgb(arv, [None]), 9.0)          # faltante -> ramo padrão
        niveis = {S.ALVO: {h: 500.0 for h in horas(3)}}
        nivel = lambda est: {"tipo": "nivel", "estacao": est, "defasagem_h": 0, "nome": f"n{est}"}
        with tempfile.TemporaryDirectory() as d:
            arq = Path(d) / "x.json"
            arq.write_text(json.dumps(arv), encoding="utf-8")
            m = {"modelo_id": "mix", "tipo_modelo": "mistura", "nivel_hierarquia": 1, "peso_xgb": 0.5,
                 "xgb": {"arquivo": str(arq), "inputs": [nivel("86472000")]},
                 "lineares": [{"nome": "CTRL", "intercepto": 0.0, "coeficientes": [1.0], "inputs": [nivel("86472000")]},
                              {"nome": "MU9", "intercepto": 20.0, "coeficientes": [0.0], "inputs": [nivel(S.ALVO)]}]}
            with mock.patch.object(S.R, "antecedencia_efetiva", return_value=(3.5, True)):
                escolhido, _ = S.prever_horizonte({"horizonte_h": 4, "modelos": [m]}, niveis, {}, sorted(niveis[S.ALVO]), T0)
        self.assertEqual(escolhido["linear_usado"], "MU9")          # sem LJJ -> cai para o ridge só de Muçum
        self.assertEqual(escolhido["nivel_previsto_cm"], 500.0 + 0.5 * 9.0 + 0.5 * 20.0)

    def test_daily_rain_qc_drops_excess_day(self) -> None:
        d = dt.datetime(2026, 9, 21, 1, 0)
        hs = [d + dt.timedelta(hours=i) for i in range(23)]
        postos = ["A", "B", "C", "D", "E"]
        chuva = {p: {h: 1.0 for h in hs} for p in postos}
        chuva["C"] = {h: 10.0 for h in hs}          # 230 mm no dia contra 23 mm dos vizinhos
        chuva["A"][T0] = 150.0                        # hora > 100 mm
        limpa = S.qc_chuva_postos(chuva, postos)
        self.assertEqual(limpa["C"], {})
        self.assertNotIn(T0, limpa["A"])
        self.assertEqual(len(limpa["B"]), 23)

    def test_live_qc_drops_zero_bitflip_and_stuck_sensor(self) -> None:
        alvo = {h: 500.0 + 10 * i for i, h in enumerate(horas(10))}   # Muçum variando 90 cm
        serie = {h: 42500.0 for h in horas(8)}                         # barragem travada 8 h
        serie[T0 - dt.timedelta(hours=9)] = 0.0
        limpa = S.qc_niveis("86489000", serie, {"86489000": {"min": 40000, "max": 50000}}, alvo)
        self.assertEqual(limpa, {})
        regua = {T0: 16438.0, T0 - dt.timedelta(hours=1): 120.0}
        self.assertEqual(S.qc_niveis("86099000", regua, {}, alvo), {T0 - dt.timedelta(hours=1): 120.0})

    def test_live_qc_drops_impossible_jump_until_level_returns(self) -> None:
        # 86298000 em 06/10/2026: 171 -> 1475 -> 1892 cm em 2 h sem cheia; volta a 180
        t0 = dt.datetime(2026, 10, 6, 6, 0)
        valores = [172, 171, 254, 1475, 1870, 1802, 1860, 1892, 180]
        serie = {t0 + dt.timedelta(hours=i): float(v) for i, v in enumerate(valores)}
        limpa = S.qc_niveis(S.ALVO, serie, {S.ALVO: {"min": 1, "max": 3260, "salto_max_1h": 696}})
        self.assertEqual(sorted(limpa.values()), [171.0, 172.0, 180.0, 254.0])
        # interrupção real (> 3 h sem leitura) refaz a âncora
        serie2 = {t0: 200.0, t0 + dt.timedelta(hours=5): 1200.0, t0 + dt.timedelta(hours=6): 1210.0}
        self.assertEqual(len(S.qc_niveis(S.ALVO, serie2, {S.ALVO: {"salto_max_1h": 696}})), 3)

    def test_shadow_contracts_are_consistent(self) -> None:
        import json
        for nome in ("mucum_modelos_sombra.json", "santa_tereza_modelos_sombra.json", "linha_jose_julio_modelos_sombra.json",
                     "encantado_modelos_sombra.json"):
            caminho = ROOT / "assets" / "data" / nome
            if not caminho.exists():
                continue
            contrato = json.loads(caminho.read_text(encoding="utf-8"))
            self.assertIn(contrato["alvo"], contrato["limites_estacao_cm"])
            for chave, hz in contrato["horizontes"].items():
                niveis = [m["nivel_hierarquia"] for m in hz["modelos"] if m["nivel_hierarquia"] >= 1]   # nível 0 = só registro
                self.assertEqual(len(niveis), len(set(niveis)), f"{nome} {chave}: nível repetido")
                for m in hz["modelos"]:
                    if m.get("tipo_modelo") == "mistura" and m.get("ml"):
                        pistas = json.loads((ROOT / m["pistas"]).read_text(encoding="utf-8"))
                        nsub = len(pistas["sub_bacias"])
                        self.assertEqual(len(pistas["pesos_idw_sub_x_posto"]), nsub)
                        self.assertTrue(all(len(w) == len(pistas["postos"]) for w in pistas["pesos_idw_sub_x_posto"]))
                        self.assertTrue(all(p["fonte"] != "CEMADEN" or "idestacao" in p for p in pistas["postos"]))
                        if "nowcast" in pistas:
                            self.assertTrue((ROOT / pistas["nowcast"]["arquivo"]).exists())
                        for comp in m["ml"]:
                            arq = ROOT / comp["arquivo"]
                            self.assertTrue(arq.exists(), comp["arquivo"])
                            self.assertEqual(S._sha256(str(arq)), comp["sha256"].upper())
                            if comp["tipo"] == "gru":
                                g = json.loads(arq.read_text(encoding="utf-8"))
                                self.assertEqual(len(g["modelos"][0]["ms"]), len(comp["sinais"]))
                                self.assertEqual(len(g["modelos"][0]["mz"]), len(comp["estaticas"]))
                        ins = [i for comp in m["ml"] for k in ("inputs", "sinais", "estaticas") for i in comp.get(k, [])]
                        ins += [j for lin in m["lineares"] for j in lin["inputs"]]
                        for i in ins:
                            if i["tipo"] == "chuva_area":
                                self.assertEqual(i.get("fonte_chuva"), "v4t")
                                self.assertIn(i["regiao"], pistas["regioes"])
                        for lin in m["lineares"]:
                            if lin.get("tipo") == "ridge_imp":          # Santa Tereza: faltante -> média + indicador
                                n = len(lin["inputs"]) + (1 if lin.get("preencher") else 0)
                                self.assertEqual(len(lin["media_imputacao"]), n)
                                self.assertEqual(len({len(lin[k]) for k in ("manter", "mu", "sd", "coeficientes")}), 1)
                                self.assertLess(max(lin["manter"]), 2 * n)
                                self.assertTrue(lin["exige"] and set(lin["exige"]) <= {i["nome"] for i in lin["inputs"]})
                                continue
                            self.assertEqual(len(lin["coeficientes"]), len(lin["inputs"]))
                            self.assertEqual(lin["inputs"][0]["estacao"], contrato["alvo"])
                        for est in m["estacoes_nivel"] + m.get("exige_estacoes", []):
                            self.assertIn(est, contrato["limites_estacao_cm"])
                        continue
                    if m.get("tipo_modelo") == "mistura":
                        arq = ROOT / m["xgb"]["arquivo"]
                        self.assertTrue(arq.exists(), m["xgb"]["arquivo"])
                        self.assertEqual(S._sha256(str(arq)), m["xgb"]["sha256"].upper())
                        mod = json.loads(arq.read_text(encoding="utf-8"))
                        self.assertEqual(mod["colunas"], [i["nome"] for i in m["xgb"]["inputs"]])
                        for v in mod["verificacao"]:                 # árvores em Python puro = xgboost no treino
                            self.assertAlmostEqual(S.avaliar_xgb(mod, v["x"]), v["y"], places=6)
                        for lin in m["lineares"]:
                            self.assertEqual(len(lin["coeficientes"]), len(lin["inputs"]))
                            self.assertEqual(lin["inputs"][0]["estacao"], contrato["alvo"])
                        for i in m["xgb"]["inputs"] + [j for lin in m["lineares"] for j in lin["inputs"]]:
                            if i["tipo"] == "chuva_area":
                                rg = contrato["regioes_chuva"][i["regiao"]]
                                self.assertEqual(len(rg["pesos_idw_sub_x_posto"]), len(rg["areas_km2"]))
                                self.assertTrue(all(len(w) == len(contrato["postos_chuva_idw"]) for w in rg["pesos_idw_sub_x_posto"]))
                        self.assertTrue(set(contrato["postos_chuva_idw"]) <= set(contrato["qc_chuva_postos"]))
                        for est in m["estacoes_nivel"]:
                            self.assertIn(est, contrato["limites_estacao_cm"])
                        continue
                    if m.get("tipo_modelo") == "linear":
                        self.assertEqual(len(m["coeficientes"]), m["n_inputs"])
                        for i in m["inputs"]:
                            if i["tipo"] == "chuva_exp_idw":
                                self.assertEqual(len(i["pesos_idw_sub_x_posto"]), len(i["areas_km2"]))
                                self.assertTrue(all(len(w) == len(i["postos"]) for w in i["pesos_idw_sub_x_posto"]))
                                self.assertTrue(set(i["postos"]) <= set(contrato.get("qc_chuva_postos", [])))
                    else:
                        mat = ROOT / m["mat"]
                        self.assertTrue(mat.exists(), m["mat"])
                        self.assertEqual(S._sha256(str(mat)), m["mat_sha256"].upper(), m["mat"])
                    self.assertEqual(len(m["inputs"]), m["n_inputs"])
                    self.assertEqual(m["inputs"][0]["tipo"], "nivel")
                    self.assertEqual(m["inputs"][0]["estacao"], contrato["alvo"])   # âncora ALT
                    for est in m["estacoes_nivel"]:
                        self.assertIn(est, contrato["limites_estacao_cm"])

    def test_cemaden_da_rodada_so_vale_fresco_e_nunca_vira_zero(self) -> None:
        import tempfile
        h = T0 - dt.timedelta(hours=1)
        with tempfile.TemporaryDirectory() as d:
            arq = str(Path(d) / "c.json")
            self.assertEqual(S.ler_cemaden_rodada(["A"], T0, 99, arq), ({}, None))              # sem arquivo
            S.guardar_cemaden_rodada({"A": {h: 0.0, T0: 2.4}, "B": {}}, T0, 99, arq)
            series, quando = S.ler_cemaden_rodada(["A", "B", "C"], T0 + dt.timedelta(minutes=12), 99, arq)
            self.assertEqual(series, {"A": {h: 0.0, T0: 2.4}})                                  # B e C seguem ausentes
            self.assertEqual(quando, T0.isoformat(timespec="seconds"))
            self.assertEqual(S.ler_cemaden_rodada(["A"], T0 + dt.timedelta(minutes=31), 99, arq), ({}, None))   # velho
            self.assertEqual(S.ler_cemaden_rodada(["A"], T0 - dt.timedelta(minutes=1), 99, arq), ({}, None))    # do futuro
            self.assertEqual(S.ler_cemaden_rodada(["A"], T0, 720, arq), ({}, None))             # janela menor que a pedida
            S.guardar_cemaden_rodada({"A": {}}, T0 + dt.timedelta(minutes=5), 99, arq)           # coleta vazia não apaga a boa
            self.assertEqual(S.ler_cemaden_rodada(["A"], T0, 99, arq)[0]["A"][T0], 2.4)
            Path(arq).write_text("{", encoding="utf-8")
            self.assertEqual(S.ler_cemaden_rodada(["A"], T0, 99, arq), ({}, None))              # corrompido

    def test_cemaden_hour_is_utc_minus_3(self) -> None:
        d = {"datas": ["22/09/2026"], "horarios": ["12h", "13h", "14h"], "acumulados": [[0.4, None, 150.0]]}
        self.assertEqual(S.series_cemaden(d), {dt.datetime(2026, 9, 22, 9, 0): 0.4})   # None e > 100 mm descartados

    def _grade_v4t(self, S_):
        import numpy as np
        C = {"area_km2": [1.0, 3.0], "tt_h": [5.0, 20.0], "lat": [-29.0, -28.5], "lon": [-51.9, -51.0], "sub_bacias": ["a", "b"],
             "regioes": {"R": [0, 1], "B": [1]}, "up_niv": [], "ramos_up_niv": [], "ups": {"8": [], "12": []}, "ramos_ups": [],
             "janela_chuva_h": len(S_)}
        S.PISTAS = S.PV.Pistas(C)
        hs = [T0 - dt.timedelta(hours=len(S_) - 1 - i) for i in range(len(S_))]
        S.CHUVA_V4T = {"horas": hs, "idx": {h: i for i, h in enumerate(hs)}, "S": np.asarray(S_, float)}
        S._CACHE_V4T.clear()
        S._CACHE_PISTAS.clear()

    def test_v4t_area_rain_from_subbasin_grid(self) -> None:
        import numpy as np
        g = np.ones((60, 2)) * [1.0, 2.0]
        g[-1, 1] = np.nan                                  # sub-bacia b sem posto em T0: média só com a
        g[-30] = np.nan                                     # hora sem posto nenhum
        self._grade_v4t(g)
        inp = lambda **k: {"tipo": "chuva_area", "fonte_chuva": "v4t", "regiao": "R", "nome": "c"} | k
        x, falt = S.montar_entradas([inp(op="acum", janela_h=2), inp(op="acum", janela_h=40), inp(op="exp", tau_h=3)], {}, {}, T0)
        self.assertAlmostEqual(x[0], 1.0 + (1 * 1 + 3 * 2) / 4)
        self.assertIsNone(x[1])                                    # janela com hora sem posto -> faltante, nunca zero
        a = np.exp(-1 / 3)
        esp = 0.0
        for i in range(60):
            esp = a * esp + (0.0 if i == 30 else (1.0 if i == 59 else 1.75))
        self.assertAlmostEqual(x[2], esp)
        S.PISTAS, S.CHUVA_V4T = None, None

    def test_rain_state_roundtrip(self) -> None:
        import math, tempfile
        import numpy as np
        g = np.array([[0.0, 1.25], [np.nan, np.nan], [np.nan, 0.5]])
        self._grade_v4t(g)
        with tempfile.TemporaryDirectory() as d:
            arq = str(Path(d) / "e.csv")
            self.assertEqual(S.gravar_estado_chuva(S.CHUVA_V4T, ["a", "b"], arq), 2)    # hora sem dado não é gravada
            est = S.ler_estado_chuva(["a", "b"], arq)
            self.assertEqual(S.ler_estado_chuva(["a", "x"], arq), {})                    # sub-bacias diferentes: ignora
        self.assertEqual(est[T0 - dt.timedelta(hours=2)], [0.0, 1.25])
        self.assertTrue(math.isnan(est[T0][0]) and est[T0][1] == 0.5)
        S.PISTAS, S.CHUVA_V4T = None, None

    def test_fresh_rain_overrides_state(self) -> None:
        import numpy as np
        self._grade_v4t(np.zeros((3, 2)))
        S.PISTAS.C.update({"postos": [{"codigo": "P"}], "pesos_idw_sub_x_posto": [[1.0], [1.0]], "janela_chuva_h": 3})
        est = {T0 - dt.timedelta(hours=2): [9.0, 9.0], T0 - dt.timedelta(hours=1): [7.0, 7.0], T0: [5.0, 5.0]}
        G = S.montar_chuva_v4t({"P": {T0 - dt.timedelta(hours=1): 2.0, T0 - dt.timedelta(hours=2): 3.0}}, T0, T0 - dt.timedelta(hours=1), est)
        self.assertEqual(G["S"][:, 0].tolist(), [9.0, 2.0, 5.0])    # antiga = estado; fresca com posto = IDW; fresca sem posto = estado
        est.pop(T0 - dt.timedelta(hours=2))                          # estado sem a hora antiga (1ª rodada): usa o posto (CEMADEN 720 h)
        G = S.montar_chuva_v4t({"P": {T0 - dt.timedelta(hours=2): 3.0}}, T0, T0 - dt.timedelta(hours=1), est)
        self.assertEqual(G["S"][:, 0].tolist(), [3.0, 7.0, 5.0])
        S.PISTAS, S.CHUVA_V4T = None, None

    def test_station_rain_cache_keeps_stations_that_did_not_answer(self) -> None:
        import tempfile
        h1, h2, h3 = T0 - dt.timedelta(hours=2), T0 - dt.timedelta(hours=1), T0
        with tempfile.TemporaryDirectory() as d:
            arq = str(Path(d) / "c.local.json")
            # rodada completa: A e B responderam
            juntos, so = S.juntar_cache_chuva_postos({"A": {h1: 2.0, h2: 1.0}, "B": {h1: 4.0}}, h2, 48, arq)
            self.assertEqual(so, [])
            # rodada com a ANA lenta: só A respondeu, e mandou h3 e uma correção de h2
            juntos, so = S.juntar_cache_chuva_postos({"A": {h2: 1.5, h3: 0.0}, "B": {}}, h3, 48, arq)
            self.assertEqual(so, ["B"])
            self.assertEqual(juntos["B"], {h1: 4.0})                    # B entra com o que já tinha mandado
            self.assertEqual(juntos["A"], {h1: 2.0, h2: 1.5, h3: 0.0})  # o que chega agora substitui; nada é inventado
            self.assertNotIn(h2, juntos["B"])                           # ausência nunca vira zero
            # horas mais velhas que o guardado saem; gravar=False não mexe no arquivo
            juntos, _ = S.juntar_cache_chuva_postos({}, h3 + dt.timedelta(hours=48), 48, arq, gravar=False)
            self.assertEqual(juntos["A"], {h3: 0.0})
            juntos, _ = S.juntar_cache_chuva_postos({}, h3, 48, arq)
            self.assertEqual(juntos["B"], {h1: 4.0})
            Path(arq).write_text("lixo", encoding="utf-8")              # arquivo estragado: segue só com a rodada
            juntos, so = S.juntar_cache_chuva_postos({"A": {h3: 1.0}}, h3, 48, arq)
            self.assertEqual((juntos, so), ({"A": {h3: 1.0}}, []))

    def test_slow_round_does_not_rewrite_rain_with_few_stations(self) -> None:
        import tempfile
        import numpy as np
        self._grade_v4t(np.zeros((3, 1)))
        S.PISTAS.C.update({"postos": [{"codigo": c} for c in "ABCD"], "pesos_idw_sub_x_posto": [[1.0, 1.0, 1.0, 1.0]],
                           "janela_chuva_h": 3, "sub_bacias": ["s"]})
        h = T0 - dt.timedelta(hours=1)
        cheia = {"A": {h: 0.0}, "B": {h: 3.0}, "C": {h: 3.0}, "D": {h: 2.0}}
        with tempfile.TemporaryDirectory() as d:
            arq = str(Path(d) / "c.local.json")
            j, _ = S.juntar_cache_chuva_postos(cheia, T0, 48, arq)
            G1 = S.montar_chuva_v4t(j, T0, T0 - dt.timedelta(hours=2), {})
            lenta = {"A": {h: 0.0, T0: 0.0}}                             # só o posto seco respondeu
            G_antes = S.montar_chuva_v4t(lenta, T0, T0 - dt.timedelta(hours=2), {h: [2.0]})
            j, so = S.juntar_cache_chuva_postos(lenta, T0, 48, arq)
            G_depois = S.montar_chuva_v4t(j, T0, T0 - dt.timedelta(hours=2), {h: [2.0]})
        self.assertEqual(G1["S"][1, 0], 2.0)
        self.assertEqual(G_antes["S"][1, 0], 0.0)      # comportamento antigo: hora com chuva virava 0
        self.assertEqual(G_depois["S"][1, 0], 2.0)     # agora: mesma chuva da rodada completa
        self.assertEqual(so, ["B", "C", "D"])
        S.PISTAS, S.CHUVA_V4T = None, None

    def test_npz_trees_and_gru_numpy(self) -> None:
        import numpy as np
        T = {"feat": np.array([0, -1, -1, -1], np.int16), "thr": np.array([5, 0, 0, 0], np.float32), "esq": np.array([1, -1, -1, -1]),
             "dir": np.array([2, -1, -1, -1]), "falt": np.array([2, -1, -1, -1]), "folha": np.array([0, 1, -1, 4], np.float32),
             "raiz": np.array([0, 3]), "modelo": np.array([0, 1]), "base_score": np.array([10.0, 0.0])}
        self.assertEqual(S.PV.avaliar_arvores(T, [3.0], 0), 11.0)
        self.assertEqual(S.PV.avaliar_arvores(T, [None], 0), 9.0)
        self.assertEqual(S.PV.avaliar_arvores(T, [3.0]), (11.0 + 4.0) / 2)       # média das sementes
        z = lambda *s: np.zeros(s).tolist()
        m = {"ms": [0.0], "ss": [1.0], "mz": [2.0], "sz": [1.0], "ys": 10.0, "weight_ih": z(3, 1), "weight_hh": z(3, 1), "bias_ih": z(3),
             "bias_hh": z(3), "f0_w": [[0.0, 1.0]], "f0_b": [0.0], "f2_w": [1.0], "f2_b": 0.5}
        # h = 0.5*tanh(0)=0 ... estática 3 -> z=(3-2)/1=1 -> GELU(1)=0.8413 -> (0.8413+0.5)*10
        self.assertAlmostEqual(S.PV.gru_prever({"modelos": [m]}, np.zeros((4, 1)), [3.0]), (0.841344746 + 0.5) * 10, places=5)
        self.assertAlmostEqual(S.PV.gru_prever({"modelos": [m]}, np.zeros((4, 1)), [None]), 5.0, places=9)   # faltante -> média

    def test_final_mixture_averages_ml_components(self) -> None:
        import tempfile
        import numpy as np
        from unittest import mock
        niveis = {S.ALVO: {h: 500.0 for h in horas(3)}}
        nivel = {"tipo": "nivel", "estacao": S.ALVO, "defasagem_h": 0, "nome": "n"}
        with tempfile.TemporaryDirectory() as d:
            arqs = []
            for k, folha in enumerate((4.0, 8.0)):
                a = Path(d) / f"t{k}.npz"
                np.savez(a, feat=np.array([-1], np.int16), thr=np.zeros(1, np.float32), esq=np.array([-1]), dir=np.array([-1]),
                         falt=np.array([-1]), folha=np.array([folha], np.float32), raiz=np.array([0]), modelo=np.array([0]), base_score=np.array([0.0]))
                arqs.append(str(a))
            m = {"modelo_id": "final", "tipo_modelo": "mistura", "nivel_hierarquia": 1, "peso_ml": 0.75,
                 "ml": [{"tipo": "arvores_npz", "nome": "a", "arquivo": arqs[0], "inputs": [nivel]},
                        {"tipo": "arvores_npz", "nome": "b", "arquivo": arqs[1], "inputs": [nivel]}],
                 "lineares": [{"nome": "MU9", "intercepto": 20.0, "coeficientes": [0.0], "inputs": [nivel]}]}
            with mock.patch.object(S.R, "antecedencia_efetiva", return_value=(3.5, True)):
                escolhido, _ = S.prever_horizonte({"horizonte_h": 8, "modelos": [m]}, niveis, {}, sorted(niveis[S.ALVO]), T0)
        self.assertEqual(escolhido["nivel_previsto_cm"], 500.0 + 0.75 * 6.0 + 0.25 * 20.0)
        self.assertEqual(set(escolhido["componentes_ml"]), {"a", "b"})

    def test_hierarchy_skips_control_and_falls_back_when_inputs_missing(self) -> None:
        import tempfile
        from unittest import mock
        with tempfile.TemporaryDirectory() as d:
            mat = str(Path(d) / "m.mat")
            Path(mat).write_bytes(b"x")
            niveis = {S.ALVO: {h: 500.0 for h in horas(3)}}
            nivel = lambda est: [{"tipo": "nivel", "estacao": est, "defasagem_h": 0, "nome": f"n{est}"}]
            cfg = {"horizonte_h": 4, "modelos": [
                {"modelo_id": "ctrl", "nivel_hierarquia": 0, "mat": mat, "inputs": nivel(S.ALVO)},
                {"modelo_id": "n1", "nivel_hierarquia": 1, "mat": mat, "inputs": nivel("86472000")},
                {"modelo_id": "n2", "nivel_hierarquia": 2, "mat": mat, "inputs": nivel(S.ALVO),
                 "faixa_e95_cm": {"geral": 40.0}},
            ]}
            with mock.patch.object(S.R, "prever", return_value=12.0), \
                 mock.patch.object(S.R, "antecedencia_efetiva", return_value=(3.5, True)):
                escolhido, todos = S.prever_horizonte(cfg, niveis, {}, sorted(niveis[S.ALVO]), T0)
        self.assertEqual(escolhido["modelo"], "n2")              # n1 sem LJJ; controle nunca é escolhido
        self.assertEqual([t["status"] for t in todos], ["ok", "entradas incompletas (1)", "ok"])
        self.assertEqual(escolhido["nivel_previsto_cm"], 512.0)
        self.assertEqual(escolhido["faixa_incerteza"]["min_cm"], 472)


class TestSantaTerezaV4t(unittest.TestCase):
    """08/12/2026: ridge com imputação + indicador, chuva efetiva e nível que exige estações."""

    RIDGE = {"tipo": "ridge_imp", "media_imputacao": [5.0, 4.0, 0.5],       # colunas: alvo, LJJ, indicador "LJJ preenchida"
             "manter": [0, 1, 2, 3], "mu": [0.0, 0.0, 0.0, 0.0], "sd": [1.0, 1.0, 1.0, 1.0],
             "intercepto": 1.0, "coeficientes": [1.0, 2.0, 100.0, 1000.0],
             "preencher": {"outras": [0], "media_outras": [5.0], "colunas": [
                 {"coluna": 1, "manter": [0], "mu": [0.0], "sd": [1.0], "intercepto": 3.0, "coeficientes": [0.5]}]}}

    def test_ridge_imp_fills_ljj_then_imputes_with_indicator(self) -> None:
        self.assertEqual(S._ridge_imp(self.RIDGE, [2.0, 5.0]), 1 + 2 + 2 * 5)                      # nada falta
        self.assertEqual(S._ridge_imp(self.RIDGE, [2.0, None]), 1 + 2 + 2 * (3 + 0.5 * 2) + 100)   # LJJ por ridge + marca
        self.assertEqual(S._ridge_imp(self.RIDGE, [None, None]), 1 + 5 + 2 * 5.5 + 100 + 1000)     # alvo -> média + indicador
        r = dict(self.RIDGE, preencher=None, media_imputacao=[10.0, 4.0], manter=[0, 1], mu=[0.0, 0.0], sd=[1.0, 0.1],
                 coeficientes=[1.0, 1.0])
        self.assertEqual(S._ridge_imp(r, [0.0, 50.0]), 1 + 8)                                      # padronização cortada em ±8
        self.assertTrue(S._linear_pronto({"tipo": "ridge_imp", "exige": ["n"]}, ["outra"]))
        self.assertFalse(S._linear_pronto({"tipo": "ridge_imp", "exige": ["n"]}, ["n"]))

    def test_effective_rain_is_accumulation_times_api(self) -> None:
        import numpy as np
        SombraMucumTests._grade_v4t(self, np.ones((200, 2)))
        x, _ = S.montar_entradas([{"tipo": "chuva_area", "fonte_chuva": "v4t", "regiao": "R", "op": "ef", "janela_h": 6, "api_h": 168,
                                   "norma": 42.0, "nome": "ef"}], {}, {}, T0)
        self.assertAlmostEqual(x[0], 6.0 * 168.0 / 42.0)
        S.PISTAS, S.CHUVA_V4T = None, None

    def test_mixture_level_requiring_stations_falls_back(self) -> None:
        import tempfile
        import numpy as np
        from unittest import mock
        niveis = {S.ALVO: {h: 500.0 for h in horas(3)}, "86125130": {h: 80.0 for h in horas(3)[1:]}}   # Ituim sem a hora t
        nivel = {"tipo": "nivel", "estacao": S.ALVO, "defasagem_h": 0, "nome": "n"}
        lin = {"nome": "R", "tipo": "ridge_imp", "exige": ["n"], "media_imputacao": [0.0], "manter": [0], "mu": [0.0], "sd": [1e9],
               "intercepto": 7.0, "coeficientes": [0.0], "inputs": [nivel]}
        with tempfile.TemporaryDirectory() as d:
            a = Path(d) / "t.npz"
            np.savez(a, feat=np.array([-1], np.int16), thr=np.zeros(1, np.float32), esq=np.array([-1]), dir=np.array([-1]),
                     falt=np.array([-1]), folha=np.array([99.0], np.float32), raiz=np.array([0]), modelo=np.array([0]), base_score=np.array([0.0]))
            base = {"tipo_modelo": "mistura", "peso_ml": 0.0, "lineares": [lin],
                    "ml": [{"tipo": "arvores_npz", "nome": "x", "arquivo": str(a), "inputs": [nivel]}]}
            cfg = {"horizonte_h": 4, "modelos": [base | {"modelo_id": "nat", "nivel_hierarquia": 1, "exige_estacoes": ["86125130"]},
                                                 base | {"modelo_id": "viv", "nivel_hierarquia": 2}]}
            with mock.patch.object(S.R, "antecedencia_efetiva", return_value=(3.5, True)):
                escolhido, todos = S.prever_horizonte(cfg, niveis, {}, sorted(niveis[S.ALVO]), T0)
        self.assertEqual(escolhido["modelo"], "viv")
        self.assertIn("86125130", todos[0]["status"])
        self.assertEqual(escolhido["nivel_previsto_cm"], 507.0)


class TestGate(unittest.TestCase):
    """21/12/2026: mistura GATE de Muçum: pesos conforme a ridge da cascata disponível."""

    def test_pesos_por_grupo_e_ml_do_historico(self) -> None:
        import tempfile
        import numpy as np
        from unittest import mock
        niveis = {S.ALVO: {h: 500.0 for h in horas(3)}}
        nivel = {"tipo": "nivel", "estacao": S.ALVO, "defasagem_h": 0, "nome": "n"}
        with tempfile.TemporaryDirectory() as d:
            arv, gru = Path(d) / "t.npz", Path(d) / "g.json"
            np.savez(arv, feat=np.array([-1], np.int16), thr=np.zeros(1, np.float32), esq=np.array([-1]), dir=np.array([-1]),
                     falt=np.array([-1]), folha=np.array([100.0], np.float32), raiz=np.array([0]), modelo=np.array([0]), base_score=np.array([0.0]))
            gru.write_text("{}", encoding="utf-8")
            for grupo, w, a in (("CHEG", 1.0, 0.25), ("outro", 0.8, 0.5)):
                lin = {"nome": "CHEG" if grupo == "CHEG" else "ROB", "intercepto": 20.0, "coeficientes": [0.0], "inputs": [nivel]}
                m = {"modelo_id": "gate", "tipo_modelo": "mistura", "nivel_hierarquia": 1, "peso_ml": 0.5,
                     "gate": {"CHEG": [1.0, 0.25], "outro": [0.8, 0.5]}, "lineares": [lin],
                     "ml": [{"tipo": "arvores_npz", "nome": "X", "arquivo": str(arv), "inputs": [nivel]},
                            {"tipo": "gru", "nome": "G1", "arquivo": str(gru)}, {"tipo": "gru_xm", "nome": "G2", "arquivo": str(gru)}]}
                with mock.patch.object(S.R, "antecedencia_efetiva", return_value=(7.5, True)), \
                        mock.patch.object(S, "prever_gru", return_value=(10.0, [])), mock.patch.object(S, "prever_gru_xm", return_value=(30.0, [])):
                    escolhido, todos = S.prever_horizonte({"horizonte_h": 8, "modelos": [m]}, niveis, {}, sorted(niveis[S.ALVO]), T0)
                ml = a * 20.0 + (1 - a) * 100.0                                     # redes: média 20; árvores: 100
                self.assertEqual(escolhido["gate_grupo"], grupo)
                self.assertAlmostEqual(escolhido["nivel_previsto_cm"], 500.0 + w * ml + (1 - w) * 20.0)
                self.assertAlmostEqual(next(r for r in todos if r["modelo"] == "gate::ML")["nivel_previsto_cm"], 500.0 + ml)


class TestLinhaJoseJulioV1(unittest.TestCase):
    """21/12/2026: magnitude da onda (Mag72/Desce72) e mistura com pesos por componente (STACK NNLS de LJJ)."""

    def test_wave_magnitude_matches_rolling_min_max(self) -> None:
        import numpy as np
        hs = horas(80)
        vals = {h: 300.0 + 5.0 * np.sin(i / 7.0) + (40.0 if i == 30 else 0.0) + (90.0 if i == 75 else 0.0) for i, h in enumerate(hs)}
        del vals[hs[10]]                                                           # buraco: a janela só conta leituras
        niveis = {"x": vals}
        inp = lambda t: [{"tipo": t, "estacao": "x", "janela_h": 72, "minimo_h": 48, "nome": t}]
        jan = [vals[h] for h in hs[:72] if h in vals]                             # = rolling(72, min_periods=48) do treino em t
        mag, desce = vals[T0] - min(jan), max(jan) - vals[T0]
        self.assertEqual(max(jan), vals[hs[30]])                                  # pico em t-30 h entra; o de t-75 h fica fora
        self.assertAlmostEqual(S.montar_entradas(inp("mag_nivel"), niveis, {}, T0)[0][0], mag)
        self.assertAlmostEqual(S.montar_entradas(inp("desce_nivel"), niveis, {}, T0)[0][0], desce)
        poucas = {"x": {h: 1.0 for h in hs[:40]}}                                  # < 48 leituras na janela -> falta
        self.assertEqual(S.montar_entradas(inp("mag_nivel"), poucas, {}, T0)[1], ["mag_nivel"])

    def test_stack_weights_per_component(self) -> None:
        import tempfile
        import numpy as np
        from unittest import mock
        niveis = {S.ALVO: {h: 500.0 for h in horas(3)}}
        nivel = {"tipo": "nivel", "estacao": S.ALVO, "defasagem_h": 0, "nome": "n"}
        with tempfile.TemporaryDirectory() as d:
            arqs = []
            for k, folha in enumerate((4.0, 8.0)):
                a = Path(d) / f"t{k}.npz"
                np.savez(a, feat=np.array([-1], np.int16), thr=np.zeros(1, np.float32), esq=np.array([-1]), dir=np.array([-1]),
                         falt=np.array([-1]), folha=np.array([folha], np.float32), raiz=np.array([0]), modelo=np.array([0]), base_score=np.array([0.0]))
                arqs.append(str(a))
            m = {"modelo_id": "stack", "tipo_modelo": "mistura", "nivel_hierarquia": 1, "peso_ml": 0.9,
                 "pesos_componentes": {"a": 0.3, "b": 0.5, "RIDGE": 0.25},
                 "ml": [{"tipo": "arvores_npz", "nome": "a", "arquivo": arqs[0], "inputs": [nivel]},
                        {"tipo": "arvores_npz", "nome": "b", "arquivo": arqs[1], "inputs": [nivel]}],
                 "lineares": [{"nome": "R", "intercepto": 20.0, "coeficientes": [0.0], "inputs": [nivel]}]}
            with mock.patch.object(S.R, "antecedencia_efetiva", return_value=(5.5, True)):
                escolhido, _ = S.prever_horizonte({"horizonte_h": 6, "modelos": [m]}, niveis, {}, sorted(niveis[S.ALVO]), T0)
        self.assertAlmostEqual(escolhido["nivel_previsto_cm"], 500.0 + 0.3 * 4.0 + 0.5 * 8.0 + 0.25 * 20.0)

    def test_ljj_contract_files_and_inputs(self) -> None:
        import json
        c = json.loads((ROOT / "assets" / "data" / "linha_jose_julio_modelos_sombra.json").read_text(encoding="utf-8"))
        self.assertEqual(c["alvo"], "86472000")
        self.assertFalse(c["gravar_estado_chuva"])                                # lê o estado do Muçum, nunca regrava
        self.assertEqual(sorted(c["horizontes"]), ["12h", "6h", "8h"])
        regs = json.loads((ROOT / "assets" / "data" / "ljj_v1" / "pistas_ljj_v1.json").read_text(encoding="utf-8"))["regioes"]
        for hz in c["horizontes"].values():
            m = hz["modelos"][0]
            self.assertEqual(set(m["pesos_componentes"]), {"XQ70", "GRU", "RIDGE"})
            for comp in m["ml"]:
                self.assertTrue((ROOT / comp["arquivo"]).exists())
                self.assertEqual(S._sha256(ROOT / comp["arquivo"]), comp["sha256"].upper())
            for i in m["ml"][0]["inputs"] + m["ml"][1]["sinais"] + m["ml"][1]["estaticas"]:
                if i["tipo"] == "chuva_area":
                    self.assertIn(i["regiao"], regs)
                self.assertNotIn(i.get("estacao"), ("86125130", "86470800"))          # cenário ao vivo: sem Ituim e 86470800


class TestEncantadoV1(unittest.TestCase):
    """23/12/2026: reserva que parte de Muçum quando a régua de Encantado para, e chuva que chega por região."""

    def _cfg(self):
        nivel = lambda c: {"tipo": "nivel", "estacao": c, "defasagem_h": 0, "nome": f"n_{c}"}
        lin = lambda c, k: {"modelo_id": f"m{k}", "tipo_modelo": "linear", "nivel_hierarquia": k, "intercepto": 10.0 * k,
                            "coeficientes": [0.0], "inputs": [nivel(c)]}
        return {"horizonte_h": 8, "modelos": [lin("alvo", 1), dict(lin("rio_acima", 2), estacao_base="rio_acima")]}

    def _prever(self, niveis):
        from unittest import mock
        with mock.patch.object(S, "ALVO", "alvo"), mock.patch.object(S.R, "antecedencia_efetiva", return_value=(7.5, True)):
            return S.prever_horizonte(self._cfg(), niveis, {}, sorted(niveis["alvo"]), T0)

    def test_principal_quando_ha_regua(self) -> None:
        e, todos = self._prever({"alvo": {h: 400.0 for h in horas(3)}, "rio_acima": {h: 900.0 for h in horas(3)}})
        self.assertEqual((e["modelo"], e["nivel_previsto_cm"]), ("m1", 410.0))
        self.assertEqual(todos[1]["nivel_previsto_cm"], 920.0)                      # a reserva fica registrada também

    def test_reserva_sem_regua_do_alvo(self) -> None:
        e, _ = self._prever({"alvo": {}, "rio_acima": {h: 900.0 for h in horas(3)}})
        self.assertEqual((e["modelo"], e["estacao_base"], e["nivel_base_cm"], e["nivel_previsto_cm"]), ("m2", "rio_acima", 900.0, 920.0))

    def test_sem_nenhuma_regua_nao_preve(self) -> None:
        self.assertIsNone(self._prever({"alvo": {}, "rio_acima": {}})[0])

    def test_chuva_que_chega_por_regiao(self) -> None:
        import numpy as np
        p = S.PV.Pistas({"area_km2": [1.0, 3.0, 5.0], "tt_h": [4.0, 6.0, 9.0], "lat": [0, 1, 2], "lon": [0, 1, 2], "regioes": {"R": [0, 1]}})
        chuva = np.random.default_rng(0).gamma(0.3, 3.0, (300, 3))
        for lag in (0, 4):
            ref = 0.0
            for j, a in ((0, 0.25), (1, 0.75)):
                k = S.PV._tri([4.0, 6.0][j], 20)
                ref += a * sum(chuva[299 - m + lag, j] * k[m] for m in range(lag, 20))
            self.assertAlmostEqual(p.cheg_regiao(chuva, 299, "R", lag, "cru"), ref)

    def test_contrato(self) -> None:
        import json
        c = json.loads((ROOT / "assets" / "data" / "encantado_modelos_sombra.json").read_text(encoding="utf-8"))
        p = json.loads((ROOT / "assets" / "data" / "encantado_v1" / "pistas_encantado_v1.json").read_text(encoding="utf-8"))
        self.assertEqual((c["alvo"], sorted(c["horizontes"])), ("86720000", ["12h", "4h", "8h"]))
        self.assertNotEqual(c["estado_chuva_csv"], "estado_chuva_subbacias_mucum.csv")   # grade diferente: nunca sobrescreve o do Muçum
        for hz in c["horizontes"].values():
            principal, reserva = hz["modelos"]
            self.assertEqual(reserva["estacao_base"], "86510000")
            for m in (principal, reserva):
                comp = m["ml"][0]
                self.assertEqual(S._sha256(ROOT / comp["arquivo"]), comp["sha256"].upper())
                self.assertTrue(all(i["regiao"] in p["regioes"] for i in comp["inputs"] if i["tipo"] == "chuva_area"))
            self.assertNotIn("86720000", {i.get("estacao") for i in reserva["ml"][0]["inputs"]})


class TestChuvaIncompleta(unittest.TestCase):
    def test_conta_a_chuva_que_entra_no_modelo(self):
        fim = dt.datetime(2026, 12, 27, 18)
        h = lambda k: fim - dt.timedelta(hours=k)
        postos = [{"codigo": c, "fonte": "ANA"} for c in ("A1", "A2", "A3", "A4")] + [{"codigo": "C1", "fonte": "CEMADEN"}]
        chuva = {"A1": {h(0): 0.0},            # zero medido conta
                 "A2": {h(3): 1.2},            # atraso normal da ANA, ou guardada da rodada anterior
                 "A3": {h(4): 5.0},            # leitura velha não conta
                 "A4": {}}                     # QC anulou o dia
        self.assertEqual(S.postos_com_chuva_recente(chuva, postos, fim), {"ANA": 2, "CEMADEN": 0})


class TestMontanteAtrasado(unittest.TestCase):
    def test_estende_hora_t_so_a_montante(self):
        t = dt.datetime(2026, 11, 28, 18)
        h = lambda k: t - dt.timedelta(hours=k)
        niveis = {S.ALVO: {h(2): 300.0, h(1): 310.0},                 # alvo nunca é preenchido
                  "86472000": {h(2): 100.0, h(1): 130.0},             # falta t: estende a tendência
                  "86099000": {h(1): 50.0},                           # sem t-2: não mexe
                  "86100600": {h(2): 10.0, h(1): 12.0, t: 99.0}}      # já tem t: não mexe
        out, preench = S.completar_montante(niveis, t)
        self.assertEqual(preench, ["86472000"])
        self.assertEqual(out["86472000"][t], 160.0)
        self.assertNotIn(t, out[S.ALVO])
        self.assertNotIn(t, out["86099000"])
        self.assertEqual(out["86100600"][t], 99.0)
        self.assertNotIn(t, niveis["86472000"])                        # original intocado

    def test_estende_ate_2h_e_nao_3h(self):
        t = dt.datetime(2026, 12, 23, 9)
        h = lambda k: t - dt.timedelta(hours=k)
        niveis = {S.ALVO: {h(1): 300.0},
                  "86472000": {h(3): 100.0, h(2): 110.0},             # 2 h atrasado: estende t-1 e t
                  "86497400": {h(4): 50.0, h(3): 55.0}}               # 3 h atrasado: não mexe (cai na cascata)
        out, preench = S.completar_montante(niveis, t)
        self.assertEqual(preench, ["86472000"])
        self.assertEqual((out["86472000"][h(1)], out["86472000"][t]), (120.0, 130.0))
        self.assertNotIn(t, out["86497400"])


class TestAcompanhar16h(unittest.TestCase):
    """+16 h em sombra (27/12/2026): contrato extra, opcional, em arquivos próprios"""
    PARES = (("mucum_v4t/contrato_16h.json", "mucum_modelos_sombra.json"), ("stz_v4t/contrato_16h.json", "santa_tereza_modelos_sombra.json"))

    def test_contratos(self):
        import json
        D = ROOT / "assets" / "data"
        for extra, ref in self.PARES:
            x, c = (json.loads((D / n).read_text(encoding="utf-8")) for n in (extra, ref))
            self.assertEqual(x["alvo"], c["alvo"])
            self.assertNotIn("16h", c["horizontes"])                       # a página lê o contrato normal: +16 h não entra nele
            for k in ("saida_json", "historico_jsonl"):                    # fora dos nomes que a publicação do site recolhe sozinha
                self.assertTrue(x[k].startswith("sombra16h_"))
                self.assertNotEqual(x[k], c.get(k))
            baixa = {e for h in c["horizontes"].values() for m in h["modelos"] for k in ("estacoes_nivel", "estacoes_chuva") for e in m.get(k, [])} | {c["alvo"]}
            m = x["horizontes"]["16h"]["modelos"][0]
            self.assertLessEqual(set(m["estacoes_nivel"]) | set(m.get("estacoes_chuva", [])), baixa)       # nada novo a baixar
            for comp in m["ml"]:
                self.assertEqual(S._sha256(str(ROOT / comp["arquivo"])), comp["sha256"].upper())
            if m.get("pesos_componentes"):
                self.assertAlmostEqual(sum(m["pesos_componentes"].values()), 1.0)
                self.assertEqual(set(m["pesos_componentes"]), {q["nome"] for q in m["ml"]} | {"RIDGE"})

    def test_grava_so_os_proprios_arquivos(self):
        import json, tempfile
        from unittest import mock
        t = dt.datetime(2026, 12, 27, 9)
        res = {"modelo": "M16", "nome_exibicao": "m", "papel": "principal", "nivel_hierarquia": 1, "horizonte_h": 16, "hora_modelo": "2026-12-27T09:00",
               "hora_alvo": "2026-12-28T01:00", "nivel_base_cm": 200.0, "nivel_previsto_cm": 210.0, "antecedencia_efetiva_h": 15.5, "status": "ok"}
        with tempfile.TemporaryDirectory() as d:
            c = {"alvo": S.ALVO, "saida_json": "sombra16h_x.json", "historico_jsonl": "sombra16h_x_historico.jsonl", "horizontes": {"16h": {"horizonte_h": 16, "modelos": []}}}
            (Path(d) / "c.json").write_text(json.dumps(c), encoding="utf-8")
            with mock.patch.object(S, "RAIZ", d), mock.patch.object(S, "prever_horizonte", return_value=(res, [res])):
                antes = S.HISTORICO
                S.acompanhar(str(Path(d) / "c.json"), {S.ALVO: {t: 200.0}}, {}, [t], t)
                S.acompanhar(str(Path(d) / "c.json"), {S.ALVO: {t: 200.0, dt.datetime(2026, 12, 28, 1): 205.0}}, {}, [t], t)
                self.assertEqual(S.HISTORICO, antes)
            self.assertEqual(sorted(q.name for q in Path(d).iterdir()), ["c.json", "sombra16h_x.json", "sombra16h_x_historico.jsonl"])
            h = [json.loads(q) for q in (Path(d) / "sombra16h_x_historico.jsonl").read_text(encoding="utf-8").splitlines()]
            self.assertEqual((len(h), h[0]["observado_cm"], h[0]["erro_cm"]), (1, 205.0, 5.0))
            c["alvo"] = "00000000"
            (Path(d) / "c.json").write_text(json.dumps(c), encoding="utf-8")
            with self.assertRaises(ValueError):
                S.acompanhar(str(Path(d) / "c.json"), {}, {}, [t], t)


class TestDadosLocais(unittest.TestCase):
    def test_junta_substitui_e_corta(self):
        import json, tempfile
        h1, h2, h3 = T0 - dt.timedelta(days=31), T0 - dt.timedelta(hours=1), T0
        with tempfile.TemporaryDirectory() as d:
            arq = str(Path(d) / "x.local.json")
            S.guardar_dados_locais({"A": {h1: 100.0, h2: 110.0}, "B": {}}, {"A": {h2: 0.2}}, h2, 40, arq)
            niveis = {"A": {h2: 111.0, h3: 120.0}, "B": {}}
            S.guardar_dados_locais(niveis, {"A": {h3: 0.0}}, h3, 30, arq)
            r = json.loads(Path(arq).read_text(encoding="utf-8"))
            self.assertEqual(r["niveis"], {"A": {"2026-09-22T09:00": 111.0, "2026-09-22T10:00": 120.0}})
            self.assertEqual(r["chuva"], {"A": {"2026-09-22T09:00": 0.2, "2026-09-22T10:00": 0.0}})
            self.assertEqual(niveis, {"A": {h2: 111.0, h3: 120.0}, "B": {}})
            self.assertEqual([q.name for q in Path(d).iterdir()], ["x.local.json"])
            Path(arq).write_text("{quebrado", encoding="utf-8")
            S.guardar_dados_locais({"A": {h3: 1.0}}, {}, h3, 30, arq)
            self.assertEqual(json.loads(Path(arq).read_text(encoding="utf-8"))["niveis"], {"A": {"2026-09-22T10:00": 1.0}})


if __name__ == "__main__":
    unittest.main()
