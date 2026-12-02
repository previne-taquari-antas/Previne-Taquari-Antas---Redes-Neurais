# -*- coding: utf-8 -*-
"""Comparação da base viária da SEMA (BCRS25) com a rede do OSM dos painéis
(codigo_python/09_rota_fuga/comparar_vias.py).

  python tests/test_comparar_vias.py -v
"""
import hashlib
import json
import sys
import unittest
from pathlib import Path
from unittest import mock

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "codigo_python" / "09_rota_fuga"))
try:
    from shapely.geometry import LineString
    import comparar_vias as cv
    import pontos_encontro as pe
except ImportError:  # CI sem shapely
    cv = None


def perto(a, b, caminho=()):
    """Mesmo conteúdo, com folga nos números: o GEOS muda os últimos dígitos dos buffers entre versões.
    Nas listas de trechos (metros, lat, lon, distância), lat e lon têm folga de 1e-4° (~10 m)."""
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        if len(caminho) >= 3 and str(caminho[-3]).startswith("so_") and caminho[-1] in (1, 2):
            return abs(a - b) <= 1e-4 or caminho
        return abs(a - b) <= max(0.2, 0.005 * abs(b)) or caminho
    if isinstance(a, dict) and isinstance(b, dict):
        if a.keys() != b.keys():
            return caminho
        return next((r for k in a if (r := perto(a[k], b[k], caminho + (k,))) is not True), True)
    if isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            return caminho
        return next((r for i, (x, y) in enumerate(zip(a, b)) if (r := perto(x, y, caminho + (i,))) is not True), True)
    return a == b or caminho


@unittest.skipIf(cv is None, "sem shapely")
class CompararViasTest(unittest.TestCase):
    def test_trecho_deslocado_alem_da_tolerancia_entra_com_a_distancia(self):
        plano = pe.Plano([(-29.17, -51.73)])
        b = LineString([(0, 0), (500, 0)])
        longe = cv.faltando(LineString([(0, 30), (500, 30)]), b, plano)
        self.assertEqual(len(longe), 1)
        self.assertEqual((longe[0][0], longe[0][3]), (500, 30))
        self.assertEqual(cv.faltando(LineString([(0, 10), (500, 10)]), b, plano), [])   # dentro dos 20 m
        self.assertEqual(cv.faltando(LineString([(0, 30), (40, 30)]), b, plano), [])    # menos de 50 m
        with self.assertRaises(ValueError):                                              # base vazia não vira NaN
            cv.faltando(LineString([(0, 30), (500, 30)]), LineString(), plano)

    def test_coordenadas_dos_trechos_sao_conferidas(self):
        pub = {"so_na_sema": [[625, -29.19, -51.72, 107]]}
        self.assertIs(perto(pub, pub), True)
        self.assertIsNot(perto({"so_na_sema": [[625, -29.0, -51.72, 107]]}, pub), True)

    def test_mucum_publicado_bate_com_conta_e_stz_permanece_acervo(self):
        pub = Path(cv.SAIDA)
        if not pub.exists():
            self.skipTest("sem comparacao_vias_sema_osm.json")
        d = json.loads(pub.read_text(encoding="utf-8"))
        self.assertEqual((d["tolerancia_m"], d["trecho_min_m"], d["deslocado_m"]), (cv.TOLERANCIA_M, cv.TRECHO_MIN_M, cv.DESLOCADO_M))
        for cidade, r in d["cidades"].items():
            self.assertTrue(Path(cv.vias_sema(cidade)).exists(), cidade)
            if cidade == "santa_tereza":
                # Identidade do resultado histórico 9d177cf2, sem executar a cadeia STZ.
                digest = hashlib.sha256(json.dumps(r, ensure_ascii=False, sort_keys=True,
                                                   separators=(",", ":")).encode()).hexdigest()
                self.assertEqual(digest, "720dbabdd876b24bad165dc7ca2ca8f996e35fa1d5ac4c8c09cddd63d8cd1fa2")
                with mock.patch("builtins.open", side_effect=AssertionError("I/O indevido")):
                    with self.assertRaisesRegex(RuntimeError, "bloqueada"):
                        cv.compara(cidade)
                continue
            self.assertIs(perto(json.loads(json.dumps(cv.compara(cidade))), r), True, cidade)

    def test_acervo_comparacao_de_cobertura_sema_osm(self):
        """Relações numéricas do acervo, não validação de rota, moradia ou segurança."""
        pub = Path(cv.SAIDA)
        if not pub.exists():
            self.skipTest("sem comparacao_vias_sema_osm.json")
        for cidade, r in json.loads(pub.read_text(encoding="utf-8"))["cidades"].items():
            self.assertLess(r["casas_com_via_sema"], 0.6 * r["casas_com_via_osm"], cidade)
            self.assertGreater(r["sema_com_osm_pct"], 90, cidade)

    def test_comparacao_stz_rejeita_antes_da_primeira_leitura(self):
        with mock.patch("builtins.open", side_effect=AssertionError("I/O indevido")):
            with self.assertRaisesRegex(RuntimeError, "bloqueada"):
                cv.compara("santa_tereza")


if __name__ == "__main__":
    unittest.main()
