#!/usr/bin/env python3
"""Regression tests for the Muçum live-feed contract."""
from __future__ import annotations

import copy
import datetime as dt
import importlib.util
import json
import unittest
from pathlib import Path
from unittest import mock

try:
    from .validar_previsao_ao_vivo_mucum import validate_data
except ImportError:
    from validar_previsao_ao_vivo_mucum import validate_data


ROOT = Path(__file__).resolve().parents[1]
LIVE_SCRIPT = ROOT / "codigo_python" / "01_previsao_ao_vivo" / "gerar_previsao_ao_vivo_mucum.py"
LIVE_SPEC = importlib.util.spec_from_file_location("mucum_live_generator", LIVE_SCRIPT)
LIVE = importlib.util.module_from_spec(LIVE_SPEC)
assert LIVE_SPEC.loader is not None
LIVE_SPEC.loader.exec_module(LIVE)


class MucumFeedContractTests(unittest.TestCase):
    def test_history_is_not_rewritten_when_only_stamps_change(self) -> None:
        import tempfile
        live = LIVE
        reg = {"id": "a", "hora_alvo": "2026-10-21T10:00:00-03:00", "nivel_previsto_cm": 300,
               "status_auditoria": "sem_dado_ana", "criado_em": "2026-10-21T08:05:00-03:00",
               "auditado_em": "2026-10-21T10:30:00-03:00"}
        with tempfile.TemporaryDirectory() as d, mock.patch.object(live, "HISTORICO_SAIDA", str(Path(d) / "h.json")):
            self.assertTrue(live.salvar_historico([dict(reg)]))
            antes = Path(live.HISTORICO_SAIDA).read_bytes()
            # novo ciclo: mesmo conteúdo, carimbos novos -> arquivo intacto
            self.assertFalse(live.salvar_historico([dict(reg, criado_em="x", auditado_em="y")]))
            self.assertEqual(Path(live.HISTORICO_SAIDA).read_bytes(), antes)
            # conferência real: grava, com o novo carimbo
            conferido = dict(reg, status_auditoria="conferido", observado_cm=310, auditado_em="z")
            self.assertTrue(live.salvar_historico([conferido]))
            salvo = json.loads(Path(live.HISTORICO_SAIDA).read_text(encoding="utf-8"))["registros"]
            self.assertEqual(salvo, [dict(conferido, criado_em=reg["criado_em"])])
            # registro novo também grava
            self.assertTrue(live.salvar_historico([conferido, dict(reg, id="b")]))

    def setUp(self) -> None:
        self.data = {
            "telemetria_ultima_em": "2026-08-28T18:15:00",
            "serie_observada_ana": [
                {"hora": "2026-08-28T18:00", "nivel_cm": 100.0},
                {"hora": "2026-08-28T18:15", "nivel_cm": 101.0},
            ],
            "serie_observada_ana_n": 2,
            "horizontes": {
                key: self._item(key, hours, inputs, role, rank)
                for key, hours, inputs, role, rank in (
                    ("2h", 2, 14, "principal", None),
                    ("4h", 4, 15, "principal", 1),
                    ("8h", 8, 26, "principal", 1),
                    ("8h_versao_b", 8, 28, "comparativo", 2),
                )
            }
        }

    @staticmethod
    def _item(key, hours, inputs, role, rank):
        item = {
            "horizonte": key,
            "horizonte_h": hours,
            "modelo": ("015_alt_MUC_H04_V15_LJJ_AUDITADO_SEM32_R07_T8-21_V11-18-31" if key == "4h" else "fixture_" + key),
            "tipo": "ALT",
            "status": "ok",
            "modelo_papel": role,
            "selection_rank": rank,
            "disponivel": True,
            "hora_modelo": "2026-08-28T18:00:00",
            "input_grade": "hourly_exact",
            "input_contract_version": "hourly_exact_v1",
            "input_labels": [f"x{i}" for i in range(inputs)],
            "input_values_cm": [0.0] * inputs,
            "nivel_previsto_cm": 100.0,
            "auditoria_inputs": {
                "status": "NORMAL",
                "n_inputs_nao_exatos": 0,
                "usa_interpolacao_nivel": False,
                "usa_vizinho_nivel": False,
                "usa_interpolacao_chuva": False,
                "usa_preenchimento_chuva": False,
            },
        }
        return item

    def test_current_feed_schema(self) -> None:
        validate_data(self.data)

    def test_single_4h_model_is_version_b(self) -> None:
        modelos = LIVE.carregar_modelos()
        quatro = [m for m in modelos if m["horizonte_h"] == 4]
        self.assertEqual(len(quatro), 1)
        self.assertEqual(quatro[0]["modelo"], "015_alt_MUC_H04_V15_LJJ_AUDITADO_SEM32_R07_T8-21_V11-18-31")
        self.assertEqual(quatro[0]["horizonte"], "4h")
        self.assertEqual(quatro[0]["papel"], "principal")

    def test_old_primary_is_rejected(self) -> None:
        data = copy.deepcopy(self.data)
        data["horizontes"]["4h"]["modelo"] = "006_MUC_H04_STZ_RECORTE_CONTROLE_15INPUTS_NH32_S06"
        with self.assertRaises(SystemExit):
            validate_data(data)

    def test_version_b_history_is_preserved_under_4h(self) -> None:
        model = "015_alt_MUC_H04_V15_LJJ_AUDITADO_SEM32_R07_T8-21_V11-18-31"
        records = [
            {"local": "Muçum", "horizonte": "4h_versao_b", "modelo": model,
             "hora_modelo": "2026-10-10T04:00:00", "status_auditoria": "conferido",
             "erro_abs_cm": 3.0, "id": "legacy-b"},
            {"local": "Muçum", "horizonte": "4h", "modelo": "006_MUC_H04_STZ_RECORTE_CONTROLE_15INPUTS_NH32_S06",
             "hora_modelo": "2026-10-10T04:00:00", "status_auditoria": "conferido",
             "erro_abs_cm": 44.0, "id": "legacy-old"},
        ]
        active = [m for m in LIVE.carregar_modelos() if m["horizonte"] == "4h"]
        kept = LIVE.filtrar_historico_modelos(records, active)
        self.assertEqual(len(kept), 1)
        self.assertEqual(kept[0]["horizonte"], "4h")
        self.assertEqual(kept[0]["modelo"], model)
        self.assertEqual(kept[0]["erro_abs_cm"], 3.0)

    def test_explicit_missing_prediction_is_valid(self) -> None:
        data = copy.deepcopy(self.data)
        data["horizontes"]["8h_versao_b"]["nivel_previsto_cm"] = None
        data["horizontes"]["8h_versao_b"]["disponivel"] = False
        data["horizontes"]["8h_versao_b"]["status"] = "inputs incompletos — sem previsão nesta hora"
        validate_data(data)

    def test_legacy_cascata_is_rejected(self) -> None:
        data = copy.deepcopy(self.data)
        data["horizontes"]["4h"]["modelo"] = "4h_cascata_legado"
        with self.assertRaises(SystemExit):
            validate_data(data)

    def test_stale_guard_uses_nested_horizon_when_2h_is_missing(self) -> None:
        data = copy.deepcopy(self.data)
        data["horizontes"]["2h"]["nivel_previsto_cm"] = None
        data["horizontes"]["2h"]["disponivel"] = False
        data["horizontes"]["2h"]["status"] = "inputs incompletos — sem previsão nesta hora"
        self.assertEqual(
            LIVE._hora_previsao_mais_recente(data),
            dt.datetime(2026, 8, 28, 18, 0),
        )

    def test_live_quality_guard_marks_recent_high_error(self) -> None:
        item = self._item("4h", 4, 15, "principal", 1)
        data = {"4h": item}
        audit = {
            "n_total": 10,
            "n_conferidas": 10,
            "n_aguardando": 0,
            "mae_ultimas_6_cm": 40.0,
            "mae_24h_cm": 45.2,
            "maior_erro_abs_24h_cm": 79.0,
            "ultima_conferida": None,
            "ultimas_conferidas": [],
        }
        with mock.patch.object(LIVE, "resumo_auditoria", return_value=audit):
            LIVE.aplicar_guardrail_qualidade_horizontes(data, [])
        out = data["4h"]
        self.assertEqual(out["qualidade_ao_vivo"]["status"], "ATENCAO")
        self.assertIn("erro recente do modelo ativo acima do guardrail", out["status"])
        self.assertEqual(out["bloqueio_publicacao"], "erro_recente_acima_guardrail")
        self.assertFalse(out["disponivel"])
        self.assertIsNone(out["nivel_previsto_cm"])
        self.assertEqual(out["previsao_reprovada_qualidade_cm"], 100.0)

    def test_normal_error_does_not_block_version_b(self) -> None:
        item = self._item("4h", 4, 15, "principal", 1)
        audit = {
            "n_conferidas": 10,
            "mae_24h_cm": 8.0,
            "maior_erro_abs_24h_cm": 19.0,
        }
        with mock.patch.object(LIVE, "resumo_auditoria", return_value=audit):
            LIVE.aplicar_guardrail_qualidade_horizontes({"4h": item}, [])
        self.assertTrue(item["disponivel"])
        self.assertEqual(item["nivel_previsto_cm"], 100.0)
        self.assertNotIn("bloqueio_publicacao", item)

    def test_live_freshness_guard_hides_two_hour_old_base(self) -> None:
        item = self._item("8h", 8, 26, "principal", 1)
        item["hora_modelo"] = "2026-08-28T16:00:00"
        item["passos"] = [["2026-08-28T16:00:00", 100, 101, 120]]
        data = {"8h": item}
        with mock.patch.object(LIVE, "agora_brt", return_value=dt.datetime(2026, 8, 28, 18, 15)):
            LIVE.aplicar_guardrail_frescor_horizontes(
                data,
                dt.datetime(2026, 8, 28, 18, 15),
            )
        out = data["8h"]
        self.assertFalse(out["disponivel"])
        self.assertIsNone(out["nivel_previsto_cm"])
        self.assertEqual(out["previsao_stale_candidata_cm"], 100.0)
        self.assertEqual(out["qualidade_ao_vivo"]["status"], "BASE_DESATUALIZADA")
        self.assertEqual(out["auditoria_inputs"]["status"], "ATENCAO")

    def test_live_freshness_guard_warns_between_one_and_two_hours(self) -> None:
        item = self._item("4h", 4, 15, "principal", 1)
        item["hora_modelo"] = "2026-08-28T17:00:00"
        data = {"4h": item}
        with mock.patch.object(LIVE, "agora_brt", return_value=dt.datetime(2026, 8, 28, 18, 15)):
            LIVE.aplicar_guardrail_frescor_horizontes(
                data,
                dt.datetime(2026, 8, 28, 18, 15),
            )
        out = data["4h"]
        self.assertTrue(out["disponivel"])
        self.assertIsNotNone(out["nivel_previsto_cm"])
        self.assertIn("atencao: base da RNA 1.2h", out["status"])

    def test_implausible_observed_level_is_rejected(self) -> None:
        data = copy.deepcopy(self.data)
        data["serie_observada_ana"][-1]["nivel_cm"] = 99999
        data["telemetria_ultima_nivel_cm"] = 99999
        with self.assertRaises(SystemExit):
            validate_data(data)

    def test_implausible_prediction_is_rejected(self) -> None:
        data = copy.deepcopy(self.data)
        data["horizontes"]["2h"]["nivel_previsto_cm"] = 99999
        with self.assertRaises(SystemExit):
            validate_data(data)

    def test_station_specific_plausibility_keeps_absolute_stage_inputs(self) -> None:
        self.assertTrue(LIVE.nivel_plausivel(25000, "86125500"))
        self.assertFalse(LIVE.nivel_plausivel(25000, LIVE.ALVO))

    def test_failure_preservation_does_not_advance_success_timestamp(self) -> None:
        source = LIVE_SCRIPT.read_text(encoding="utf-8")
        start = source.index("def escrever(top, horizontes, max_stale_h=6):")
        end = source.index("def escrever_pacote", start)
        block = source[start:end]
        self.assertNotIn('ant["consultado_em"] =', block)
        self.assertIn('ant["ultima_tentativa_em"] = tentativa', block)

    def test_nivel_entrada_cobre_buraco_curto(self) -> None:
        # 30/11/2026: buraco isolado de 1 h -> média dos vizinhos; leitura a ±15 min; 30 min não; só Muçum; auditoria exata.
        t = dt.datetime(2026, 11, 26, 12); A = LIVE.ALVO; h = dt.timedelta(hours=1); m = dt.timedelta(minutes=15)
        self.assertEqual(LIVE.nivel_entrada({t - h: 700.0, t + h: 680.0}, t, A), 690.0)
        self.assertEqual(LIVE.nivel_entrada({t + m: 690.0}, t, A), 690.0)
        self.assertIsNone(LIVE.nivel_entrada({t + 2 * m: 690.0}, t, A))
        self.assertIsNone(LIVE.nivel_entrada({t + m: 500.0}, t, "86472000"))
        self.assertIsNone(LIVE.nivel_exato({t + m: 690.0}, t, A))

    def test_stale_base_is_not_publishable(self) -> None:
        # 29/09/2026: ANA devolveu Muçum só até 28/09 23h; consulta às 05:38.
        agora = dt.datetime(2026, 9, 29, 5, 38)
        base = dt.datetime(2026, 9, 28, 22, 0)
        horas, ok = LIVE.antecedencia_efetiva({"horizonte_h": 4}, base, agora)
        self.assertLess(horas, 0)
        self.assertFalse(ok)
        horas, ok = LIVE.antecedencia_efetiva({"horizonte_h": 4}, dt.datetime(2026, 9, 29, 4, 0), agora)
        self.assertTrue(ok)  # alvo 08:00, 2,4 h à frente
        horas, ok = LIVE.antecedencia_efetiva({"horizonte_h": 8}, dt.datetime(2026, 9, 29, 0, 0), agora)
        self.assertTrue(ok)  # 26/11: só exige alvo no futuro (o mínimo de 5 h derrubava o 8 h com a ANA atrasada)
        horas, ok = LIVE.antecedencia_efetiva({"horizonte_h": 2}, dt.datetime(2026, 9, 29, 4, 0), agora)
        self.assertTrue(ok)  # 2 h só exige alvo no futuro

    def test_preserved_predictions_expire_after_target_time(self) -> None:
        data = copy.deepcopy(self.data)
        for item in data["horizontes"].values():
            item["hora_alvo"] = "2026-08-28T22:00:00"
        data["horizontes"]["8h"]["hora_alvo"] = "2026-08-29T02:00:00"
        LIVE.expirar_previsoes_vencidas(data, agora=dt.datetime(2026, 8, 28, 23, 0))
        self.assertIsNone(data["horizontes"]["4h"]["nivel_previsto_cm"])
        self.assertFalse(data["horizontes"]["4h"]["disponivel"])
        self.assertNotEqual(data["horizontes"]["4h"]["status"], "ok")
        self.assertEqual(data["horizontes"]["8h"]["nivel_previsto_cm"], 100.0)
        validate_data(data)

    def test_level_and_rain_reuse_one_ana_xml_response(self) -> None:
        xml = b"""<?xml version=\"1.0\"?>
        <root><row><DataHora>2026-09-20 08:00:00</DataHora>
        <Nivel>100</Nivel><Chuva>1</Chuva></row></root>"""
        calls = []

        class FakeResponse:
            def read(self):
                return xml

        def fake_urlopen(request, timeout):
            calls.append((request.full_url, timeout))
            return FakeResponse()

        LIVE.ANA_XML_CACHE.clear()
        LIVE.ULTIMA_RAW.clear()
        with mock.patch.object(LIVE.urllib.request, "urlopen", side_effect=fake_urlopen):
            levels = LIVE.buscar_ana("86472000", dias=6, tentativas_rede=1)
            rain = LIVE.buscar_ana_chuva("86472000", dias=6, tentativas_rede=1)

        self.assertEqual(len(calls), 1)
        self.assertTrue(levels)
        self.assertTrue(rain)


    def test_missing_current_ana_allows_historical_levels_but_not_forecast(self) -> None:
        data = copy.deepcopy(self.data)
        data["telemetria_ultima_em"] = None
        for item in data["horizontes"].values():
            item["nivel_previsto_cm"] = None
            item["disponivel"] = False
            item["status"] = "sem dado recente em Muçum"
        validate_data(data)
        data["horizontes"]["2h"]["nivel_previsto_cm"] = 640
        data["horizontes"]["2h"]["disponivel"] = True
        with self.assertRaises(SystemExit):
            validate_data(data)

    def test_ana_query_uses_three_days_for_target_and_rain(self) -> None:
        with mock.patch.object(LIVE, "_obter_xml_ana", return_value=None) as request:
            LIVE.buscar_ana(LIVE.ALVO)
            self.assertEqual(request.call_args.args[1], 3)
            LIVE.buscar_ana_chuva(LIVE.ALVO)
            self.assertEqual(request.call_args.args[1], 3)

    def test_wall_clock_blocks_prediction_when_ana_telemetry_is_old(self) -> None:
        base = dt.datetime(2026, 11, 4, 22)
        item = self._item("2h", 2, 14, "principal", None)
        item["hora_modelo"] = base.isoformat()
        item["status"] = "ok"
        with mock.patch.object(LIVE, "agora_brt", return_value=base + dt.timedelta(hours=8)):
            LIVE.aplicar_guardrail_frescor_horizontes({"2h": item}, base)
        self.assertIsNone(item["nivel_previsto_cm"])
        self.assertFalse(item["disponivel"])
        self.assertGreaterEqual(item["idade_base_relogio_h"], 8)

    def test_previous_observed_ana_levels_are_retained_only_as_history(self) -> None:
        import tempfile
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "mucum.json"
            path.write_text(json.dumps({"serie_observada_ana": [
                {"hora": "2026-11-05T06:00", "nivel_cm": 575},
                {"hora": "2026-11-05T07:00", "nivel_cm": 579},
            ]}), encoding="utf-8")
            with mock.patch.object(LIVE, "SAIDA", str(path)), mock.patch.object(
                LIVE, "agora_brt", return_value=dt.datetime(2026, 11, 5, 9)
            ):
                vals = LIVE.serie_observada_ana_publica({
                    LIVE.ALVO: {dt.datetime(2026, 11, 5, 7): 581,
                                dt.datetime(2026, 11, 5, 8): 590}
                })
        self.assertEqual(
            vals,
            [{"hora": "2026-11-05T06:00", "nivel_cm": 575.0},
             {"hora": "2026-11-05T07:00", "nivel_cm": 581.0},
             {"hora": "2026-11-05T08:00", "nivel_cm": 590.0}],
        )


if __name__ == "__main__":
    unittest.main()
