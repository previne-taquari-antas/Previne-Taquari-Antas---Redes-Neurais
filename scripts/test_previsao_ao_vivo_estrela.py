"""Testes do robô ao vivo de Estrela (RNA 4 h, hierarquia N1 -> N2 -> N3).

Sem rede: usam os .mat do repositório e séries sintéticas.
"""
import datetime as dt
import os
import sys
import unittest

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.join(RAIZ, "codigo_python", "01_previsao_ao_vivo"))
import gerar_previsao_ao_vivo_estrela as est  # noqa: E402

EST, MUC, ENC = "86879300", "86510000", "86720000"
T0 = dt.datetime(2026, 12, 8, 10, 0)
H = dt.timedelta(hours=1)


def serie(base_cm, passo_cm, horas=60):  # A23 de Encantado precisa de t-46 h
    """Série horária exata com subida linear (mais um ruído de 15 min que não deve ser usado)."""
    s = {}
    for k in range(horas):
        t = T0 - k * H
        s[t] = base_cm - passo_cm * k
        s[t + dt.timedelta(minutes=15)] = -999.0  # leitura fora da hora cheia: nunca entra
    return s


class TestEstrela(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cfg, cls.modelos = est.carregar_modelos()  # confere SHA-256 dos .mat

    def test_hierarquia_e_contrato(self):
        self.assertEqual([m["nivel"] for m in self.modelos], ["N1", "N2", "N3"])
        self.assertEqual(self.modelos[0]["estacoes"], sorted([EST, ENC]))
        self.assertEqual(self.modelos[1]["estacoes"], sorted([EST, MUC]))
        self.assertEqual(self.modelos[2]["estacoes"], [EST])
        self.assertEqual(self.cfg["horizonte_h"], 4)
        for m in self.modelos:
            self.assertEqual([i["ordem"] for i in m["inputs"]], list(range(1, len(m["inputs"]) + 1)))
            for i in m["inputs"]:
                lo, hi = i["faixa_treino"]
                self.assertLess(lo, hi)

    def test_forward_reproduz_planilha(self):
        for m in self.modelos:
            self.assertTrue(m["referencia_planilha"], m["modelo_id"])
            for ref in m["referencia_planilha"]:
                self.assertAlmostEqual(est.base.prever(m["mat_path"], ref["x"]), ref["variacao_cm"], places=6)

    def test_formulas_das_entradas(self):
        series = {EST: serie(2000, 10), ENC: serie(1500, 7), MUC: serie(1800, 5)}
        for m in self.modelos:
            x = est.montar_inputs(m, series, T0)
            for inp, v in zip(m["inputs"], x):
                p = series[inp["estacao"]]
                k = inp["defasagem_h"]
                if inp["tipo"] == "nivel":
                    esperado = p[T0 - k * H]
                elif inp["tipo"] == "vel_nivel":
                    esperado = p[T0] - p[T0 - k * H]
                else:
                    esperado = p[T0] - 2 * p[T0 - k * H] + p[T0 - 2 * k * H]
                self.assertEqual(v, esperado, inp["nome"])

    def test_cai_para_reserva_quando_falta_posto(self):
        completo = {EST: serie(2000, 10), ENC: serie(1500, 7), MUC: serie(1800, 5)}
        t, m, _, _ = est.escolher(self.modelos, completo, [T0])
        self.assertEqual((t, m["nivel"]), (T0, "N1"))
        sem_enc = dict(completo, **{ENC: {}})
        self.assertEqual(est.escolher(self.modelos, sem_enc, [T0])[1]["nivel"], "N2")
        so_est = {EST: completo[EST]}
        self.assertEqual(est.escolher(self.modelos, so_est, [T0])[1]["nivel"], "N3")
        self.assertIsNone(est.escolher(self.modelos, {}, [T0])[1])

    def test_lacuna_nao_e_interpolada(self):
        s = serie(2000, 10)
        del s[T0 - 2 * H]
        self.assertIsNone(est.nivel({EST: s}, EST, T0 - 2 * H))

    def test_marca_fora_da_faixa(self):
        m = self.modelos[2]
        x = [i["faixa_treino"][0] - 1 for i in m["inputs"]]
        self.assertEqual(len(est.fora_da_faixa(m, x)), len(x))
        x = [(i["faixa_treino"][0] + i["faixa_treino"][1]) / 2 for i in m["inputs"]]
        self.assertEqual(est.fora_da_faixa(m, x), [])


if __name__ == "__main__":
    unittest.main()
