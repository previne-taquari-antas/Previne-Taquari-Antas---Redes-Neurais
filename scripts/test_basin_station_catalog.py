import json
import tempfile
import unittest
from pathlib import Path

from scripts import basin_station_catalog as catalog


class BasinStationCatalogTests(unittest.TestCase):
    def test_polygon_mask_accepts_inside_and_rejects_outside(self):
        polygon = [[[-52.0, -29.0], [-51.0, -29.0], [-51.0, -28.0], [-52.0, -28.0], [-52.0, -29.0]]]
        self.assertTrue(catalog._point_in_polygon_coordinates(-51.5, -28.5, polygon))
        self.assertFalse(catalog._point_in_polygon_coordinates(-50.5, -28.5, polygon))

    def test_sub_basin_name_is_resolved_from_g040_polygon(self):
        features = [
            {
                "type": "Feature",
                "geometry": {
                    "type": "Polygon",
                    "coordinates": [[[-52.0, -29.0], [-51.0, -29.0], [-51.0, -28.0], [-52.0, -28.0], [-52.0, -29.0]]],
                },
                "properties": {"sub_bacia": "Médio Taquari-Antas"},
            }
        ]
        self.assertEqual(
            catalog._g040_sub_basin(-51.5, -28.5, features),
            "Médio Taquari-Antas",
        )
        self.assertIsNone(catalog._g040_sub_basin(-50.5, -28.5, features))

    def test_cemaden_jsonp_is_unwrapped(self):
        payload = catalog._jsonp_payload(
            'estacoes([{"atualizado":"2026-09-21 17:00:00 UTC","estacao":[]}])'
        )
        self.assertEqual(payload["atualizado"], "2026-09-21 17:00:00 UTC")
        self.assertEqual(payload["estacao"], [])

    def test_sgb_panel_parser_keeps_report_link_and_coordinates(self):
        html = '''
        <iframe src="relatorio.php?apenas_grafico=sim&bacia=taquari&pm=32&s=54&sr=55"></iframe>
        const station = L.circleMarker([-29.10000, -51.70000], {}).bindTooltip("86472600 - Santa Tereza");
        '''
        stations = catalog._parse_sgb_stations(html)
        self.assertEqual(len(stations), 1)
        self.assertEqual(stations[0]["code"], "86472600")
        self.assertEqual(stations[0]["latitude"], -29.1)
        self.assertIn("relatorio.php", stations[0]["report_url"])

    def test_external_sources_merge_roles_without_duplicate_physical_station(self):
        with tempfile.TemporaryDirectory() as directory:
            geometry_path = Path(directory) / "ugs.geojson"
            geometry_path.write_text(
                json.dumps(
                    {
                        "type": "FeatureCollection",
                        "features": [
                            {
                                "type": "Feature",
                                "geometry": {
                                    "type": "Polygon",
                                    "coordinates": [[[-52, -29], [-51, -29], [-51, -28], [-52, -28], [-52, -29]]],
                                },
                                "properties": {"sub_bacia": "Teste"},
                            }
                        ],
                    }
                ),
                encoding="utf-8",
            )
            rain = 'estacoes([{"atualizado":"2026-09-21 17:00:00 UTC","estacao":[{"codestacao":"432000001A","nomeestacao":"Centro","latitude":-28.5,"longitude":-51.5,"status":0,"acumulado":2.5}]}])'
            hydro = 'estacoes([{"estacao":[{"codestacao":"432000001H","nomeestacao":"Rio","latitude":-28.6,"longitude":-51.6,"status":0,"nivel":3.2}]}])'
            sgb = '''
            <iframe src="relatorio.php?apenas_grafico=sim&bacia=taquari&pm=32&s=54&sr=55"></iframe>
            const station = L.circleMarker([-29.10000, -51.70000], {}).bindTooltip("86472600 - Santa Tereza");
            '''
            responses = {
                catalog.CEMADEN_RAIN_URL: rain,
                catalog.CEMADEN_HYDRO_URL: hydro,
                catalog.SGB_TAQUARI_URL: sgb,
            }
            stations = [
                {
                    "id": "ANA:86472600",
                    "code": "86472600",
                    "name": "SANTA TEREZA",
                    "network": "ANA",
                    "latitude": -29.1,
                    "longitude": -51.7,
                    "types": ["fluviometrica"],
                    "type_label": "fluviometrica",
                    "upgs": [],
                    "upg_label": "UPG",
                    "catalog_sources": ["base.json"],
                }
            ]
            result, metadata = catalog.augment_station_catalog(
                stations,
                geometry_path=geometry_path,
                fetcher=lambda url: responses[url],
            )

        self.assertEqual(len(result), 3)
        ana = next(item for item in result if item["code"] == "86472600")
        self.assertIn("SGB/SACE", ana["source_networks"])
        self.assertEqual(metadata["sources"]["cemaden_rain"]["added_station_count"], 1)
        self.assertEqual(metadata["sources"]["cemaden_hydro"]["added_station_count"], 1)
        self.assertEqual(metadata["sources"]["cemaden_rain"]["assigned_sub_basin_count"], 1)
        self.assertEqual(metadata["sources"]["cemaden_hydro"]["assigned_sub_basin_count"], 1)
        cemaden = [item for item in result if item["network"] == "CEMADEN"]
        self.assertTrue(cemaden)
        self.assertTrue(all(item["upg_label"] == "Teste" for item in cemaden))
        self.assertTrue(metadata["complete"])


    def test_defesa_civil_rs_graphql_adds_rain_and_river_observations(self):
        from datetime import datetime, timezone

        with tempfile.TemporaryDirectory() as directory:
            geometry_path = Path(directory) / "ugs.geojson"
            geometry_path.write_text(
                json.dumps(
                    {
                        "type": "FeatureCollection",
                        "features": [
                            {
                                "type": "Feature",
                                "geometry": {
                                    "type": "Polygon",
                                    "coordinates": [[[-52, -29], [-51, -29], [-51, -28], [-52, -28], [-52, -29]]],
                                },
                                "properties": {"sub_bacia": "Teste"},
                            }
                        ],
                    }
                ),
                encoding="utf-8",
            )

            def station(code, lat, lon, timestamp, h024, nivel=None, maintenance=False):
                return {
                    "codigo": code,
                    "name": {"general": "Posto " + code},
                    "show": "true",
                    "timestamp": timestamp,
                    "position": {"latitude": lat, "longitude": lon},
                    "data": {
                        "chuva": {"acumulado": {"h001": {"value": 0.4}, "h024": {"value": h024}}, "homologacao": {"relacao": {"valido": {"value": True}}}},
                        "rio": {
                            "rio_nivel": {"value": nivel},
                            "rio_nivel_tendencia": {"value": 0.1 if nivel is not None else None},
                            "rio_alarmes": {"inundacao": {"ativo": {"value": nivel is not None}, "status": {"value": 1}}},
                            "rio_nome": {"value": "Rio Teste" if nivel is not None else None},
                        },
                    },
                    "filter": {"relacao": {"tem_chuva_acumulada": True, "tem_nivel_do_rio": nivel is not None}},
                    "resource": {"estacao": {"estado": {"manutencao": {"value": maintenance}}}},
                }

            payload = {
                "tags_data": {
                    "qualle_meteorologia": [
                        station("A1", -28.5, -51.5, "2026-11-30T09:00:00.000", 12.5, nivel=2.3),
                        station("A2", -28.4, -51.4, "2026-11-29T20:00:00.000", 3.0),  # leitura velha
                        station("FORA", -30.5, -51.5, "2026-11-30T09:00:00.000", 1.0),  # fora da bacia
                    ]
                }
            }
            calls = []

            def poster(url, query, operation):
                calls.append((url, operation, "tags_data" in query))
                return payload

            stations, metadata = catalog.augment_station_catalog(
                [],
                geometry_path=geometry_path,
                fetcher=lambda url: (_ for _ in ()).throw(RuntimeError("offline")),
                strict=False,
                graphql_poster=poster,
                now=datetime(2026, 11, 30, 12, 30, tzinfo=timezone.utc),
            )

        self.assertEqual(calls, [(catalog.DEFESA_CIVIL_RS_URL, "Tags_data", True)])
        status = metadata["sources"]["defesa_civil_rs"]
        self.assertEqual(status["state"], "available")
        self.assertEqual(status["inside_basin_count"], 2)
        self.assertEqual(status["river_station_count"], 1)
        by_id = {item["id"]: item for item in stations}
        self.assertEqual(set(by_id), {"DCRS:A1", "DCRS:A2"})
        a1 = {obs["metric"]: obs for obs in by_id["DCRS:A1"]["source_observations"]}
        self.assertEqual(a1["chuva_acumulada_24h_mm"]["value"], 12.5)
        self.assertEqual(a1["chuva_acumulada_24h_mm"]["source_status"], 0)
        # 09:00 em Brasília = 12:00 UTC
        self.assertEqual(a1["chuva_acumulada_24h_mm"]["updated_at_utc"], "2026-11-30 12:00:00 UTC")
        self.assertEqual(a1["nivel_rio_m"]["value"], 2.3)
        self.assertEqual(a1["situacao_rio_defesa_civil"]["value"], 1)
        self.assertEqual(by_id["DCRS:A1"]["upg_label"], "Teste")
        self.assertEqual(by_id["DCRS:A1"]["network"], "Defesa Civil RS")
        a2 = {obs["metric"]: obs for obs in by_id["DCRS:A2"]["source_observations"]}
        self.assertEqual(a2["chuva_acumulada_24h_mm"]["source_status"], 1)

    def test_defesa_civil_rs_failure_is_optional(self):
        with tempfile.TemporaryDirectory() as directory:
            geometry_path = Path(directory) / "ugs.geojson"
            geometry_path.write_text(json.dumps({"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[[-52, -29], [-51, -29], [-51, -28], [-52, -28], [-52, -29]]]}, "properties": {}}]}), encoding="utf-8")
            responses = {
                catalog.CEMADEN_RAIN_URL: 'estacoes([{"estacao":[]}])',
                catalog.CEMADEN_HYDRO_URL: 'estacoes([{"estacao":[]}])',
                catalog.SGB_TAQUARI_URL: '<iframe src="relatorio.php?apenas_grafico=sim&bacia=taquari&pm=1&s=2&sr=3"></iframe> L.circleMarker([-28.5, -51.5], {}).bindTooltip("86000000 - X");',
            }

            def broken(url, query, operation):
                raise OSError("certificado vencido")

            _, metadata = catalog.augment_station_catalog(
                [], geometry_path=geometry_path, fetcher=lambda url: responses[url], graphql_poster=broken
            )
        self.assertEqual(metadata["sources"]["defesa_civil_rs"]["state"], "unavailable")
        self.assertTrue(metadata["complete"])


if __name__ == "__main__":
    unittest.main()
