import json
import tempfile
import unittest
from pathlib import Path

from scripts import robo_sombra as R


def linha(modelo, hora, prev=100.0, obs=None):
    return {"modelo": modelo, "hora_modelo": hora, "nivel_previsto_cm": prev, "observado_cm": obs}


class RoboSombraTest(unittest.TestCase):
    def setUp(self):
        pasta = tempfile.TemporaryDirectory()
        self.addCleanup(pasta.cleanup)
        self.d = Path(pasta.name)

    def grava(self, nome, *linhas):
        (self.d / nome).write_text("".join(json.dumps(x) + "\n" for x in linhas), encoding="utf-8")
        return self.d / nome

    def test_so_previsoes_e_historicos_podem_sair(self):
        R.conferir(dict.fromkeys([
            "previsao_sombra_mucum.json", "previsao_sombra_encantado_recente.json",
            "historico_previsao_sombra_linha_jose_julio.jsonl", "previsao_sombra_stz_usuario.json",
            "assets/data/stz_shadow_history/v11/2026-12-30.json",
            "assets/data/stz_shadow_archive/2026-12-30/n5_20261230T000512_123-1.json.gz",
            "assets/data/stz_shadow_archive/2026-12-30/index.json"], b""))
        for privado in ("assets/data/mucum_modelos_sombra.json", "assets/data/mucum_v4t/gru_8h.json",
                        "assets/mat/x.mat", R.GERADOR, "estado_chuva_subbacias_mucum.csv",
                        "sombra16h_mucum.json", "previsao_sombra_mucum.json/../x.json",
                        "assets/models/stz_user_shadow/h2_ridge.joblib"):
            with self.assertRaises(ValueError, msg=privado):
                R.conferir({privado: b""})

    def test_uniao_nao_perde_emissao_e_prefere_a_conferida(self):
        a = self.grava("a.jsonl", linha("m", "2026-12-29T08:00"), linha("m", "2026-12-29T09:00", obs=101.0))
        b = self.grava("b.jsonl", linha("m", "2026-12-29T08:00", obs=99.0), linha("m", "2026-12-29T10:00"))
        self.assertEqual(R.unir_historico(a, a, b), 3)
        junto = R.ler_jsonl(a)
        self.assertEqual(junto[("m", "2026-12-29T08:00")]["observado_cm"], 99.0)
        self.assertEqual(junto[("m", "2026-12-29T09:00")]["observado_cm"], 101.0)

    def test_estado_de_chuva_mais_novo_vence(self):
        estado, ciencia = self.d / "estado", self.d / "ciencia"
        estado.mkdir(), ciencia.mkdir()
        nome = "estado_chuva_subbacias_mucum.csv"
        (estado / nome).write_text("hora;SB\n2026-12-29T06:00;1\n", encoding="utf-8")
        (ciencia / nome).write_text("hora;SB\n2026-12-29T09:00;2\n", encoding="utf-8")
        R.restaurar_estado(ciencia, estado)
        self.assertEqual(R.ultima_hora(ciencia / nome), "2026-12-29T09:00")
        (estado / nome).write_text("hora;SB\n2026-12-29T12:00;3\n", encoding="utf-8")
        R.restaurar_estado(ciencia, estado)
        self.assertEqual(R.ultima_hora(ciencia / nome), "2026-12-29T12:00")


if __name__ == "__main__":
    unittest.main()
