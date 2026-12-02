"""Computational regressions for auxiliary terrain consumers, without production I/O.

Uses real functions and tiny in-memory geometry/arrays. This is not hydraulic
validation, an observed flood reconstruction, route safety or model promotion.
Run: python -B scripts/test_stz_terrain_aux_contract.py -v
"""
from __future__ import annotations

import base64
from contextlib import redirect_stdout
import io
import json
import math
from pathlib import Path
import sys
import tempfile
import unittest
from unittest import mock

import numpy as np
from PIL import Image
from shapely.geometry import MultiPolygon, Polygon, box, mapping
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "codigo_python/09_rota_fuga"))
import locais_altos as la
import gerar_painel as gp
import mancha_hand as mh
import pontos_encontro as pe


def contours():
    return {"features": [{"type": "Feature", "properties": {"nivel_m": n},
                           "geometry": mapping(box(0, 0, 1, 1))}
                          for n in (0.0, 0.1, 25.0)]}


def uri(rgba):
    stream = io.BytesIO()
    Image.fromarray(np.array(rgba, dtype=np.uint8)).save(stream, format="PNG")
    return "data:image/png;base64," + base64.b64encode(stream.getvalue()).decode()


def mucum_doc():
    # A planar walking/selection fixture, not an admissible Santa Tereza source.
    return {"meta": {"municipio": "Muçum", "casas_campos":
                     ["lat", "lon", "no", "proj_lat", "proj_lon", "pessoas"]},
            "nos": [[0, 0], [0, .005], [0, .01]],
            "edges": [[0, 1, None, None, None], [1, 2, None, None, None]],
            "casas": [[0, 0, 0, 0, 0, 1] for _ in range(8)]}


class ThresholdAndPathsTests(unittest.TestCase):
    def test_unknown_is_not_an_infinite_threshold(self):
        for value in (None, True, np.bool_(False), "2", math.nan, math.inf,
                      -math.inf, -0.1, 25.01, 250, 255, 65535):
            with self.subTest(value=value):
                self.assertIsNone(la._cota(value))
        for value in (0, .05, 24.9, 25, np.float32(2)):
            self.assertEqual(la._cota(value), float(value))

    def test_graph_omits_unknown_edges_and_nodes(self):
        doc = {"nos": [[0, 0], [0, .001]], "cota_no": [.1, .1],
               "edges": [[0, 1, None, None, None]]}
        self.assertEqual(la.grafo(doc, [10, 11]), [[], []])
        doc["edges"][0][4] = .1
        doc["cota_no"][1] = None
        self.assertEqual(la.grafo(doc, [10, 11]), [[], []])
        doc["cota_no"][1] = .1
        self.assertEqual(len(la.grafo(doc, [10, 11])[0]), 1)

    def test_unknown_node_edge_origin_or_limit_never_produces_path(self):
        adj = [[(1, 10., 10., .1)], [(0, 10., 10., .1)]]
        for unknown in (None, math.nan, math.inf, True, 25.01):
            with self.subTest(value=unknown):
                self.assertFalse(la.caminhos(adj, [.1, unknown], 0, 0., 0., .05, {1})[0])
                self.assertFalse(la.caminhos(adj, [unknown, .1], 0, 0., 0., .05, {0, 1})[0])
                self.assertFalse(la.caminhos([[(1, 10., 10., unknown)], []],
                                            [.1, .1], 0, 0., 0., .05, {1})[0])
                self.assertFalse(la.caminhos(adj, [.1, .1], 0, 0., 0., unknown, {1})[0])

    def test_zero_and_finite_thresholds_remain_usable(self):
        for threshold in (0., .05, 25.):
            adj = [[(1, 10., 7., threshold)], []]
            found, distance, previous = la.caminhos(adj, [threshold, threshold],
                                                   0, 0., 0., threshold, {1})
            self.assertEqual(found, {1: 10.})
            self.assertEqual(distance[1], 7.)
            self.assertEqual(previous[1], 0)

    def test_bottleneck_does_not_seed_unknown_target_as_infinite(self):
        adj = [[(1, 10., 7., .1)], [(0, 10., 7., .1)]]
        self.assertEqual(la.gargalo(adj, [.1, .1], {1}), [.1, .1])
        self.assertEqual(la.gargalo(adj, [.1, None], {1}), [-math.inf, -math.inf])
        self.assertEqual(la.gargalo([[(1, 10., 7., None)], []], [.1, .1], {1})[0], -math.inf)

    def test_cut_requires_complete_known_path(self):
        adj = [[(1, 10., 7., .1)], []]
        self.assertEqual(la._corte(adj, [.1, .1], [0, 1]), .1)
        self.assertIsNone(la._corte(adj, [.1, None], [0, 1]))
        self.assertIsNone(la._corte([[], []], [.1, .1], [0, 1]))
        self.assertIsNone(la._corte([[(1, 10., 7., math.inf)], []], [.1, .1], [0, 1]))
        self.assertIsNone(la._corte(adj, [.1, .1], []))


class QuantitativeGeometryTests(unittest.TestCase):
    def test_upper_level_zero_point05_25_and_no_clamp(self):
        with mock.patch.object(gp, "_contornos", return_value=contours()):
            for requested, expected in ((0, 0), (.05, .1), (.1, .1), (25, 25)):
                self.assertEqual(gp.contorno_hand("mucum", requested)[1], expected)
            for requested in (25.01, 26):
                with self.assertRaises(ValueError):
                    gp.contorno_hand("mucum", requested)

    def test_invalid_requested_levels_fail_before_source_io(self):
        with mock.patch.object(gp, "_contornos", side_effect=AssertionError("source read")):
            for value in (None, True, math.nan, math.inf, -1):
                with self.subTest(value=value), self.assertRaises(ValueError):
                    gp.contorno_hand("mucum", value)

    def test_invalid_source_levels_cannot_disappear_during_sort_or_deduplication(self):
        for value in (None, True, math.nan, math.inf, -1):
            data = contours()
            data["features"][0]["properties"]["nivel_m"] = value
            with self.subTest(value=value), mock.patch.object(gp, "_contornos", return_value=data):
                with self.assertRaises(ValueError):
                    gp.contorno_hand("mucum", .05)

    def test_quantitative_holes_islands_and_coordinates_are_not_filtered(self):
        hole = [(0.00010011, 0.00010012), (0.00014011, 0.00010012),
                (0.00014011, 0.00014012), (0.00010011, 0.00014012)]
        large = Polygon([(0, 0), (.001, 0), (.001, .001), (0, .001)], [hole])
        island = box(.00200011, .00200012, .00202011, .00202012)
        geometry = MultiPolygon([large, island])
        with mock.patch.object(gp, "contorno_hand", return_value=(geometry, .1)), \
                mock.patch.object(la, "recorte", return_value=(-1, -1, 1, 1)):
            result = gp.mancha_cheia("mucum", .05, [[0, 0]])
        parts = [Polygon([(lo, lat) for lat, lo in rings[0]],
                         [[(lo, lat) for lat, lo in ring] for ring in rings[1:]])
                 for rings in result["poligonos"]]
        self.assertEqual(len(parts), 2)
        self.assertEqual(sum(len(p.interiors) for p in parts), 1)
        self.assertEqual(unary_union(parts).symmetric_difference(geometry).area, 0)

    def test_mdt_alone_does_not_replace_missing_terrain_coverage(self):
        cells = [{"casas": [], "poly": [[0, 0], [0, .001], [.001, .001], [.001, 0]]}]
        result = gp.celulas_altas(cells, box(5, 5, 6, 6), lambda *p: 1000,
                                 78.47, lambda *p: None)
        self.assertEqual(result, [False])


class TerrainEncodingTests(unittest.TestCase):
    def test_all_five_classes_roundtrip_with_explicit_alpha(self):
        terrain = la.Terreno.__new__(la.Terreno)
        terrain.cl = np.arange(len(la.Terreno.CLASSES), dtype=np.uint8).reshape(1, -1)
        encoded = terrain.png()
        np.testing.assert_array_equal(la.classes_do_png(encoded), terrain.cl)
        with Image.open(io.BytesIO(base64.b64decode(encoded.split(",", 1)[1]))) as im:
            alpha = np.asarray(im)[0, :, 3]
        self.assertEqual(alpha[-1], 0)
        self.assertGreater(alpha[0], 0)

    def test_transparent_or_unrecognized_pixel_is_unknown_not_inside(self):
        classes = la.classes_do_png(uri([[[0, 0, 0, 0], [255, 255, 255, 255]]]))
        self.assertEqual(classes.tolist(), [[4, 4]])

    def test_sampler_does_not_truncate_outside_coordinate_into_coverage(self):
        terrain = la.Terreno.__new__(la.Terreno)
        terrain.cl = np.array([[1]], dtype=np.uint8)
        sample = la.amostrador({"png": terrain.png(), "limites": [[0, 0], [1, 1]]})
        self.assertEqual(sample(.5, .5), "alto")
        for point in ((.5, -.001), (1.001, .5), (math.nan, .5), (True, .5)):
            self.assertIsNone(sample(*point))

    def test_mdt_nodata_and_outside_remain_unknown_absolute_altitude_not_hand(self):
        lidar = la.Lidar.__new__(la.Lidar)
        lidar.m = {"W": 0, "E": 1, "S": 0, "N": 1, "cols": 1, "rows": 1}
        lidar.z, lidar.ok = np.array([[76.47]]), np.array([[True]])
        self.assertEqual(lidar(.5, .5), 76.5)
        self.assertIsNone(lidar(.5, -.001))
        self.assertIsNone(lidar(1.001, .5))
        lidar.ok[:] = False
        self.assertIsNone(lidar(.5, .5))

    def test_three_by_three_requires_full_coverage(self):
        terrain = la.Terreno.__new__(la.Terreno)
        terrain.z = np.full((3, 3), 80.)
        terrain.ok = np.ones((3, 3), dtype=bool)
        terrain.agua = np.full((3, 3), 76.)
        terrain._px = lambda *p: (1., 1.)
        self.assertEqual(terrain.acima_min3(0, 0), (4., 80.))
        terrain.ok[0, 0] = False
        self.assertEqual(terrain.acima_min3(0, 0), (None, None))


class EntryPointGuardTests(unittest.TestCase):
    def test_stz_entry_points_reject_before_any_io(self):
        calls = [lambda: la.payload("santa_tereza_painel_casas.html"),
                 lambda: la.calcula({}, {}), lambda: la.pagina_rotas_altas({}), lambda: la.main(),
                 lambda: gp.contorno_hand("santa_tereza", .05),
                 lambda: gp.mancha_cheia("santa_tereza", .05, []),
                 lambda: gp.cota_acesso("santa_tereza", {}),
                 lambda: gp.payload_publicado("santa_tereza_painel_casas.html"),
                 lambda: gp.escreve({"meta": {"municipio": "Santa Tereza"}}, "unused.html"),
                 lambda: gp.escreve({"meta": {}}, "santa_tereza_painel_casas.html"),
                 lambda: pe.calcula({}, None, None, "santa_tereza"),
                 lambda: pe.documento("santa_tereza", versao="hand"),
                 lambda: pe.documento("santa_tereza", versao="mup"),
                 lambda: mh.main(), lambda: mh.main(["mucum", "santa_tereza"])]
        with mock.patch("builtins.open", side_effect=AssertionError("unexpected file I/O")), \
                mock.patch.object(la, "_json", side_effect=AssertionError("unexpected data read")):
            for index, call in enumerate(calls):
                with self.subTest(entry=index), self.assertRaisesRegex(RuntimeError, "bloqueada"):
                    call()

    def test_cli_stz_preflight_cannot_be_bypassed_by_replacing_document_function(self):
        with mock.patch.object(sys, "argv", ["pontos_encontro.py", "santa_tereza", "--gravar"]), \
                mock.patch.object(pe, "documento", side_effect=AssertionError("downstream invoked")):
            with self.assertRaisesRegex(RuntimeError, "bloqueada"):
                pe.main()

    def test_batch_validates_unknown_city_before_writing_mucum(self):
        with mock.patch.object(gp, "contorno_hand", side_effect=AssertionError("source read")):
            with self.assertRaises(ValueError):
                mh.main(["mucum", "unknown"])

    def test_mucum_calculation_and_document_continue_with_finite_walking_fixture(self):
        doc = mucum_doc()
        plane = pe.Plano(doc["nos"])
        x, y = plane.xy(*doc["nos"][0])
        flood = box(x - 10, y - 10, x + 10, y + 10)
        result = pe.calcula(doc, flood, plane, "mucum", criterios="v1")
        self.assertEqual(result["no_seguro"], [False, True, True])
        self.assertTrue(result["pontos"])
        self.assertTrue(all(c[4] is not None for c in result["casas"]))
        with mock.patch.object(la, "payload", return_value=doc), \
                mock.patch.object(pe, "le_mancha", return_value=flood), \
                mock.patch.object(pe, "_sha256", return_value="synthetic-digest"):
            document = pe.documento("mucum", "synthetic.geojson", criterios="v1")
        self.assertEqual(document["municipio"], "Muçum")
        self.assertEqual(document["casas"], result["casas"])
        self.assertEqual(document["pontos"], result["pontos"])

    def test_explicit_mucum_contour_request_preserves_generation_without_production_inputs(self):
        # Exercise both writing and the producer's size read in an isolated
        # destination. A mocked open hid an accidental dependency on an
        # existing production file in a complete local checkout.
        with tempfile.TemporaryDirectory(prefix="mucum-hand-fixture-") as folder, \
                mock.patch.object(pe, "DADOS", folder), \
                mock.patch.object(gp, "contorno_hand", return_value=(box(0, 0, 1, 1), 20.6)) as contour, \
                mock.patch.object(mh.preparar_mancha, "recorta", side_effect=lambda gs, c: gs[0]), \
                redirect_stdout(io.StringIO()):
            mh.main(["mucum"])
            output = Path(folder) / "hand_maior_cheia_mucum.geojson"
            result = json.loads(output.read_text(encoding="utf-8"))
        contour.assert_called_once_with("mucum", 20.51)
        self.assertEqual(result["features"][0]["properties"]["zero_regua_m"], 5.)


if __name__ == "__main__":
    unittest.main()
