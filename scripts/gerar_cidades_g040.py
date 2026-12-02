"""Gera as sedes urbanas aproximadas dos municípios da bacia G040 para o WebGIS.

Não há coordenada oficial da sede no acervo. A posição é o centro, ponderado pela
população, dos setores censitários (IBGE 2022) mais densos de cada município —
isto é, onde mora a maior parte das pessoas, normalmente a área urbana da sede.

Saída: assets/data/estudo_bacia_taquari_antas/cidades_g040.json
Uso:   python -B scripts/gerar_cidades_g040.py
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SETORES = ROOT / "assets/data/vulnerabilidade/downloads/setores_municipios_intersectantes_combinados.geojson"
MUNICIPIOS = ROOT / "assets/data/vulnerabilidade/municipios.geojson"
G040 = ROOT / "assets/data/estudo_bacia_taquari_antas/ugs_g040.geojson"
SAIDA = ROOT / "assets/data/estudo_bacia_taquari_antas/cidades_g040.json"
# Setor entra no cálculo da sede quando a densidade é >= esta fração da maior do município.
FRACAO_DENSIDADE = 0.25


def _rings(geometry: dict) -> list[list[list[float]]]:
    """Anéis externos de Polygon/MultiPolygon."""
    if geometry["type"] == "Polygon":
        return [geometry["coordinates"][0]]
    if geometry["type"] == "MultiPolygon":
        return [poly[0] for poly in geometry["coordinates"]]
    return []


def _area_centroid(ring: list[list[float]]) -> tuple[float, float, float]:
    a = cx = cy = 0.0
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        cross = x1 * y2 - x2 * y1
        a += cross
        cx += (x1 + x2) * cross
        cy += (y1 + y2) * cross
    a /= 2.0
    if abs(a) < 1e-14:
        xs = [p[0] for p in ring]
        ys = [p[1] for p in ring]
        return 0.0, sum(xs) / len(xs), sum(ys) / len(ys)
    return abs(a), cx / (6 * a), cy / (6 * a)


def _inside(lon: float, lat: float, ring: list[list[float]]) -> bool:
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if (yi > lat) != (yj > lat) and lon < (xj - xi) * (lat - yi) / ((yj - yi) or 1e-30) + xi:
            inside = not inside
        j = i
    return inside


def main() -> int:
    municipios = json.loads(MUNICIPIOS.read_text(encoding="utf-8"))["features"]
    g040_rings = [r for f in json.loads(G040.read_text(encoding="utf-8"))["features"] for r in _rings(f["geometry"])]
    setores = json.loads(SETORES.read_text(encoding="utf-8"))["features"]

    por_mun: dict[str, list[tuple[float, float, float, float]]] = {}
    for feature in setores:
        props = feature.get("properties") or {}
        pop = props.get("pop")
        codigo = str(props.get("setor") or "")
        if not isinstance(pop, (int, float)) or pop <= 0 or len(codigo) < 7:
            continue
        area = sx = sy = 0.0
        for ring in _rings(feature["geometry"]):
            a, x, y = _area_centroid(ring)
            area += a
            sx += a * x
            sy += a * y
        if area <= 0:
            continue
        por_mun.setdefault(codigo[:7], []).append((float(pop), pop / area, sx / area, sy / area))

    cidades = []
    for feature in municipios:
        props = feature["properties"]
        cod = str(props["cod_mun"])
        rings = _rings(feature["geometry"])
        setores_mun = por_mun.get(cod)
        if setores_mun:
            limite = max(s[1] for s in setores_mun) * FRACAO_DENSIDADE
            densos = [s for s in setores_mun if s[1] >= limite]
            peso = sum(s[0] for s in densos)
            lon = sum(s[0] * s[2] for s in densos) / peso
            lat = sum(s[0] * s[3] for s in densos) / peso
            metodo = "centro populacional dos setores mais densos (IBGE 2022)"
        else:
            _, lon, lat = max((_area_centroid(r) for r in rings), key=lambda t: t[0])
            metodo = "centroide do polígono municipal"
        if not any(_inside(lon, lat, r) for r in g040_rings):
            continue  # sede fora da bacia: não rotula
        cidades.append(
            {
                "cod_ibge": cod,
                "nome": props["nome"],
                "pop": props.get("pop_mun") or props.get("pop"),
                "lat": round(lat, 5),
                "lon": round(lon, 5),
                "metodo": metodo,
            }
        )
    cidades.sort(key=lambda c: -(c["pop"] or 0))
    SAIDA.write_text(
        json.dumps(
            {
                "fonte": "IBGE Censo 2022 (setores e municípios do acervo de vulnerabilidade)",
                "nota": "Posição aproximada da sede urbana; usada só para rotular o mapa.",
                "cidades": cidades,
            },
            ensure_ascii=False,
            indent=1,
        )
        + "\n",
        encoding="utf-8",
    )
    print(f"{len(cidades)} cidades -> {SAIDA.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
