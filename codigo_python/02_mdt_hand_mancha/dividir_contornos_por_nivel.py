#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Divide os contornos de extravasamento em um arquivo por nível, para as páginas de previsão.

As páginas de previsão de Santa Tereza e Muçum desenham um nível por vez, mas baixavam o
FeatureCollection inteiro (40 MB e 13 MB). Com este divisor, elas baixam um índice leve, com as
propriedades de todos os níveis (inclusive a área), e a geometria de cada nível só quando ela
vai ser desenhada (ver assets/js/contornos_por_nivel.js). A geometria de cada arquivo é a mesma
do arquivo completo, sem simplificação.

Roda no deploy (deploy-pages.yml) sobre a cópia do site, então os arquivos gerados não são
versionados e sempre correspondem ao arquivo completo publicado. Saída, ao lado de cada fonte:

  <fonte sem .json>_niveis/indice.json     propriedades de cada nível + sha256 da fonte
  <fonte sem .json>_niveis/n0010.json      Feature do nível 0,1 m (nome = nível em cm, 4 dígitos)

Uso:
  python codigo_python/02_mdt_hand_mancha/dividir_contornos_por_nivel.py --site-dir _site
  # lendo do checkout (publish-pages.yml não copia arquivos > 20 MB para o _site):
  python codigo_python/02_mdt_hand_mancha/dividir_contornos_por_nivel.py --fonte-dir . --site-dir _site
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import shutil
import sys
import tempfile
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
from santa_tereza_hand_field_contract import validate_field_metadata, finite_number  # noqa: E402

SCHEMA = "previne_contornos_por_nivel_v2"
HASH_ENCODING = "sha256_bytes_utf8"
FIELD_KEYS = ("source_id", "cidade", "hand_zero_cm", "rio", "superficie_inundacao", "superficie_roteamento")

FONTES = (
    "assets/data/santa_tereza_inundacao/contornos_extravasamento.json",
    "assets/data/mucum_inundacao/contornos_extravasamento.json",
)


def pasta_niveis(fonte: Path) -> Path:
    return fonte.with_name(fonte.stem + "_niveis")


def compacto(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def polygon_json(geometry) -> bool:
    """Estrutura numérica GeoJSON, não validação topológica/hidráulica."""
    if not isinstance(geometry, dict) or geometry.get("type") not in ("Polygon", "MultiPolygon"):
        return False
    coordinates = geometry.get("coordinates")
    polygons = [coordinates] if geometry["type"] == "Polygon" else coordinates
    if not isinstance(polygons, list) or not polygons:
        return False
    for polygon in polygons:
        if not isinstance(polygon, list) or not polygon:
            return False
        for ring in polygon:
            if not isinstance(ring, list) or len(ring) < 4:
                return False
            if any(not isinstance(p, list) or len(p) < 2 or not all(finite_number(x) for x in p) for p in ring):
                return False
            if ring[0] != ring[-1]:
                return False
    return True


def preparar(fonte: Path) -> tuple[dict, dict[str, bytes]]:
    """Preflight integral, sem I/O de saída. Extravasamento STZ tem 250, não 251 níveis."""
    bruto = fonte.read_bytes()
    fc = json.loads(bruto)
    if fc.get("type") != "FeatureCollection" or not isinstance(fc.get("features"), list) or not fc["features"]:
        raise ValueError(f"{fonte}: esperado FeatureCollection com feições")
    metadata = fc.get("metadata") or {}
    stz = "santa_tereza_inundacao" in fonte.parts or metadata.get("cidade") == "santa_tereza"
    field_metadata = None
    if stz:
        canonical = json.loads(fonte.with_name("contornos_mancha.json").read_bytes())
        validate_field_metadata(canonical.get("metadata"))
        field_metadata = {key: canonical["metadata"][key] for key in FIELD_KEYS}
        canonical_hash = sha256(json.dumps(canonical, ensure_ascii=False, sort_keys=True,
                                           separators=(",", ":"), allow_nan=False).encode("utf-8"))
        provenance = metadata.get("hand_source") or {}
        expected = {"source_id": field_metadata["source_id"], "scope": field_metadata["rio"],
                    "hand_zero_cm": 160, "max_hand_m": 25.0,
                    "hash_encoding": "json_utf8_sorted_keys_compact", "contours_sha256": canonical_hash}
        if (metadata.get("cidade") != "santa_tereza" or metadata.get("hand_zero_cm") != 160
                or metadata.get("rio") != field_metadata["rio"] or not finite_number(metadata.get("nivel_base_hand_m"))
                or metadata.get("nivel_base_hand_m") != 0
                or metadata.get("preview_only") is True
                or any(provenance.get(key) != value for key, value in expected.items())):
            raise ValueError("extravasamento STZ sem vínculo canônico, datum 160, rio principal e base HAND 0")
        canonical_levels = [f.get("properties", {}).get("nivel_m") for f in canonical.get("features", [])]
        if not all(finite_number(n) for n in canonical_levels) or sorted(canonical_levels) != [round(i / 10, 1) for i in range(251)]:
            raise ValueError("fonte canônica STZ sem os 251 níveis totais")
    source_hash = sha256(bruto)
    contract = {"schema_version": SCHEMA, "fonte_sha256": source_hash,
                "metadata": metadata, "field_metadata": field_metadata}
    entries, files, seen, levels = [], {}, set(), []
    for feature in fc["features"]:
        level = feature.get("properties", {}).get("nivel_m")
        if isinstance(level, bool) or not isinstance(level, (int, float)) or not math.isfinite(level):
            raise ValueError("nível deve ser número finito não booleano")
        cm = round(level * 100)
        if cm in seen:
            raise ValueError(f"{fonte}: nível {level} m repetido")
        if stz and (not 0 < level <= 25 or abs(level * 10 - round(level * 10)) > 1e-8):
            raise ValueError("nível STZ fora da grade de 0,1 m ou do intervalo")
        if feature.get("type") != "Feature" or not isinstance(feature.get("geometry"), dict):
            raise ValueError("feição sem geometria")
        if stz and not polygon_json(feature["geometry"]):
            raise ValueError("extravasamento STZ sem estrutura poligonal numérica fechada")
        seen.add(cm)
        levels.append(level)
        name = f"n{cm:04d}.json"
        document = {**feature, "_contornos_contract": contract}
        body = compacto(document).encode("utf-8")
        files[name] = body
        entries.append({"arquivo": name, "properties": feature["properties"], "sha256": sha256(body)})
    if stz and levels != [round(i / 10, 1) for i in range(1, 251)]:
        raise ValueError("extravasamento STZ deve conter os 250 níveis ordenados de 0,1 a 25 m")
    index = {**contract, "fonte": fonte.name, "hash_encoding": HASH_ENCODING, "niveis": entries}
    files["indice.json"] = compacto(index).encode("utf-8")
    return index, files


def dividir(fonte: Path, destino: Path | None = None) -> dict:
    """Prepara tudo antes de substituir o diretório; falha de staging preserva a versão anterior."""
    fonte = fonte.resolve()
    requested = destino or pasta_niveis(fonte)
    if requested.is_symlink():
        raise ValueError("destino derivado não pode ser link simbólico")
    destino = requested.resolve()
    if not destino.name.endswith("_niveis") or fonte.is_relative_to(destino):
        raise ValueError("destino deve ser diretório derivado _niveis, separado da fonte")
    index, files = preparar(fonte)
    destino.parent.mkdir(parents=True, exist_ok=True)
    staging = Path(tempfile.mkdtemp(prefix=destino.name + ".tmp-", dir=destino.parent))
    backup = destino.with_name(destino.name + ".backup-" + uuid.uuid4().hex)
    try:
        for name, body in files.items():
            (staging / name).write_bytes(body)  # bytes exatos: sem conversão LF/CRLF
        if destino.exists():
            destino.rename(backup)
        try:
            staging.rename(destino)
        except OSError:
            if backup.exists():
                backup.rename(destino)
            raise
        if backup.exists():
            shutil.rmtree(backup)
    finally:
        if staging.exists():
            shutil.rmtree(staging)
    return {"fonte": str(fonte), "niveis": len(index["niveis"]), "indice_bytes": len(files["indice.json"]),
            "maior_nivel_bytes": max(len(files[n["arquivo"]]) for n in index["niveis"]),
            "fonte_bytes": fonte.stat().st_size}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--site-dir", default=".", help="raiz do site (cópia do deploy ou o próprio repositório)")
    ap.add_argument("--fonte-dir", default=None, help="onde ler os arquivos completos (padrão: --site-dir)")
    args = ap.parse_args()
    raiz = Path(args.site_dir)
    origem = Path(args.fonte_dir) if args.fonte_dir else raiz
    for rel in FONTES:
        fonte = origem / rel
        if not fonte.exists():
            if "santa_tereza" in rel:
                raise FileNotFoundError(fonte)
            print(f"sem {rel}; nada a dividir")
            continue
        print(json.dumps(dividir(fonte, pasta_niveis(raiz / rel)), ensure_ascii=False))


if __name__ == "__main__":
    main()
