#!/usr/bin/env python3
"""O divisor de contornos por nível preserva cada feição e o índice descreve todos os níveis."""
import importlib.util
import copy
import hashlib
import json
import tempfile
import unittest
import sys
from pathlib import Path
from unittest import mock

RAIZ = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location(
    "dividir_contornos_por_nivel", RAIZ / "codigo_python/02_mdt_hand_mancha/dividir_contornos_por_nivel.py")
divisor = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(divisor)


def feicao(nivel, area):
    return {"type": "Feature", "properties": {"nivel_m": nivel, "area_ha": area},
            "geometry": {"type": "MultiPolygon", "coordinates": [[[[-51.8, -29.1], [-51.7, -29.1], [-51.7, -29.2], [-51.8, -29.1]]]]}}


def stz_fixture(root):
    folder = root / "assets/data/santa_tereza_inundacao"
    folder.mkdir(parents=True, exist_ok=True)
    field = {"source_id": "santa_tereza_lidar_campo_rio_principal_zero160_v1", "cidade": "santa_tereza",
             "hand_zero_cm": 160, "rio": "somente rio principal",
             "superficie_inundacao": "CLIP_MOSAICO_LIDAR_RS.tif (LiDAR bruto)",
             "superficie_roteamento": "FILL_CLIP_MOSAICO_LIDAR_RS.tif"}
    canonical = {"type": "FeatureCollection", "metadata": field,
                 "features": [feicao(round(i / 10, 1), i) for i in range(251)]}
    (folder / "contornos_mancha.json").write_bytes(divisor.compacto(canonical).encode("utf-8"))
    canonical_hash = hashlib.sha256(json.dumps(canonical, ensure_ascii=False, sort_keys=True,
                                              separators=(",", ":")).encode()).hexdigest()
    metadata = {"cidade": "santa_tereza", "hand_zero_cm": 160, "rio": "somente rio principal",
                "nivel_base_hand_m": 0, "hand_source": {"source_id": field["source_id"],
                "scope": field["rio"], "hand_zero_cm": 160, "max_hand_m": 25,
                "hash_encoding": "json_utf8_sorted_keys_compact", "contours_sha256": canonical_hash}}
    fc = {"type": "FeatureCollection", "metadata": metadata,
          "features": [feicao(round(i / 10, 1), i) for i in range(1, 251)]}
    path = folder / "contornos_extravasamento.json"
    path.write_bytes(divisor.compacto(fc).encode("utf-8"))
    return path, fc


class DividirContornosTests(unittest.TestCase):
    def test_indice_e_niveis_reproduzem_a_fonte(self):
        fc = {"type": "FeatureCollection", "metadata": {"cidade": "teste"},
              "features": [feicao(0.1, 3.4), feicao(0.2, 5.0), feicao(25.0, 900.1)]}
        with tempfile.TemporaryDirectory() as tmp:
            fonte = Path(tmp) / "contornos_extravasamento.json"
            fonte.write_text(json.dumps(fc), encoding="utf-8")
            resumo = divisor.dividir(fonte)
            pasta = Path(tmp) / "contornos_extravasamento_niveis"
            indice = json.loads((pasta / "indice.json").read_text(encoding="utf-8"))
            self.assertEqual(resumo["niveis"], 3)
            self.assertEqual(indice["metadata"], fc["metadata"])
            self.assertEqual([n["arquivo"] for n in indice["niveis"]], ["n0010.json", "n0020.json", "n2500.json"])
            for n, original in zip(indice["niveis"], fc["features"]):
                self.assertEqual(n["properties"], original["properties"])
                body = (pasta / n["arquivo"]).read_bytes()
                self.assertEqual(hashlib.sha256(body).hexdigest(), n["sha256"])
                document = json.loads(body)
                self.assertEqual({k: v for k, v in document.items() if k != "_contornos_contract"}, original)
                self.assertEqual(document["_contornos_contract"]["metadata"], fc["metadata"])
            # rodar de novo substitui a pasta sem deixar níveis antigos
            fc["features"] = fc["features"][:1]
            fonte.write_text(json.dumps(fc), encoding="utf-8")
            divisor.dividir(fonte)
            self.assertEqual(sorted(p.name for p in pasta.iterdir()), ["indice.json", "n0010.json"])

    def test_destino_separado_da_fonte(self):
        # publish-pages.yml: a fonte fica no checkout e os níveis vão para o _site
        fc = {"type": "FeatureCollection", "features": [feicao(0.1, 3.4)]}
        with tempfile.TemporaryDirectory() as tmp:
            fonte = Path(tmp) / "checkout" / "contornos_extravasamento.json"
            fonte.parent.mkdir()
            fonte.write_text(json.dumps(fc), encoding="utf-8")
            destino = Path(tmp) / "_site" / "contornos_extravasamento_niveis"
            divisor.dividir(fonte, destino)
            self.assertTrue((destino / "indice.json").exists())
            self.assertFalse((fonte.parent / "contornos_extravasamento_niveis").exists())

    def test_nivel_repetido_falha(self):
        fc = {"type": "FeatureCollection", "features": [feicao(1.0, 1), feicao(1.0, 2)]}
        with tempfile.TemporaryDirectory() as tmp:
            fonte = Path(tmp) / "c.json"
            fonte.write_text(json.dumps(fc), encoding="utf-8")
            with self.assertRaises(ValueError):
                divisor.dividir(fonte)

    def test_stz_actual_250_level_contract_and_exact_byte_digests(self):
        with tempfile.TemporaryDirectory() as tmp:
            source, fc = stz_fixture(Path(tmp))
            before = source.read_bytes()
            result = divisor.dividir(source)
            self.assertEqual(result["niveis"], 250)
            index, files = divisor.preparar(source)
            self.assertEqual(index["schema_version"], divisor.SCHEMA)
            self.assertEqual(index["metadata"], fc["metadata"])
            for name, body in files.items():
                self.assertEqual((divisor.pasta_niveis(source) / name).read_bytes(), body)
            self.assertEqual(source.read_bytes(), before)

    def test_invalid_stz_metadata_levels_and_canonical_binding_preserve_previous_output(self):
        with tempfile.TemporaryDirectory() as tmp:
            source, valid = stz_fixture(Path(tmp))
            divisor.dividir(source)
            dest = divisor.pasta_niveis(source)
            before = {p.name: p.read_bytes() for p in dest.iterdir()}
            cases = []
            for key, value in (("cidade", "mucum"), ("hand_zero_cm", 400), ("rio", "all rivers"),
                               ("nivel_base_hand_m", 4), ("preview_only", True)):
                doc = copy.deepcopy(valid); doc["metadata"][key] = value; cases.append(doc)
            doc = copy.deepcopy(valid); doc["metadata"]["hand_source"]["contours_sha256"] = "0" * 64; cases.append(doc)
            for level in (True, float("inf"), -1, 25.1, .14):
                doc = copy.deepcopy(valid); doc["features"][-1]["properties"]["nivel_m"] = level; cases.append(doc)
            doc = copy.deepcopy(valid); doc["features"][-1] = doc["features"][0]; cases.append(doc)
            doc = copy.deepcopy(valid); doc["features"].pop(); cases.append(doc)
            doc = copy.deepcopy(valid); doc["features"][-1]["geometry"] = {"type": "Polygon", "coordinates": []}; cases.append(doc)
            for number, doc in enumerate(cases):
                with self.subTest(case=number):
                    source.write_text(json.dumps(doc), encoding="utf-8")
                    with self.assertRaises((ValueError, RuntimeError)):
                        divisor.dividir(source)
                    self.assertEqual({p.name: p.read_bytes() for p in dest.iterdir()}, before)

    def test_staging_io_failure_does_not_destroy_previous_directory_or_source(self):
        with tempfile.TemporaryDirectory() as tmp:
            source, _ = stz_fixture(Path(tmp)); divisor.dividir(source)
            dest = divisor.pasta_niveis(source)
            before = {p.name: p.read_bytes() for p in dest.iterdir()}
            original = source.read_bytes()
            write = Path.write_bytes

            def failing(path, body):
                if ".tmp-" in str(path) and path.name == "n0020.json":
                    raise OSError("synthetic disk error")
                return write(path, body)

            with mock.patch.object(Path, "write_bytes", failing), self.assertRaises(OSError):
                divisor.dividir(source)
            self.assertEqual(source.read_bytes(), original)
            self.assertEqual({p.name: p.read_bytes() for p in dest.iterdir()}, before)
            self.assertFalse(list(dest.parent.glob("*.tmp-*")))

    def test_rejects_destination_containing_the_source(self):
        with tempfile.TemporaryDirectory() as tmp:
            source, _ = stz_fixture(Path(tmp))
            with self.assertRaises(ValueError):
                divisor.dividir(source, source.parent)

    def test_missing_stz_source_is_not_a_successful_empty_build(self):
        with tempfile.TemporaryDirectory() as tmp:
            with mock.patch.object(sys, "argv", ["split", "--site-dir", tmp]), self.assertRaises(FileNotFoundError):
                divisor.main()

    def test_promotion_failure_restores_previous_directory(self):
        with tempfile.TemporaryDirectory() as tmp:
            source, _ = stz_fixture(Path(tmp)); divisor.dividir(source)
            dest = divisor.pasta_niveis(source)
            before = {p.name: p.read_bytes() for p in dest.iterdir()}
            rename = Path.rename

            def failing(path, target):
                if ".tmp-" in path.name:
                    raise OSError("synthetic promotion error")
                return rename(path, target)

            with mock.patch.object(Path, "rename", failing), self.assertRaises(OSError):
                divisor.dividir(source)
            self.assertEqual({p.name: p.read_bytes() for p in dest.iterdir()}, before)
            self.assertFalse(list(dest.parent.glob("*.backup-*")))

    def test_canonical_raw_surface_is_required_before_any_output(self):
        with tempfile.TemporaryDirectory() as tmp:
            source, _ = stz_fixture(Path(tmp))
            canonical = source.with_name("contornos_mancha.json")
            doc = json.loads(canonical.read_bytes()); doc["metadata"]["superficie_inundacao"] = "FILL"
            canonical.write_text(json.dumps(doc), encoding="utf-8")
            with self.assertRaises(RuntimeError):
                divisor.dividir(source)
            self.assertFalse(divisor.pasta_niveis(source).exists())


if __name__ == "__main__":
    unittest.main()
