"""Comparação pelas casas das manchas de gera_partes.js. Uso: python3 casas_partes.py PASTA [OUTRA_PASTA ...]
Com mais de uma pasta, compara as rodadas só nas partes que todas calcularam."""
import glob, json, os, sys
from shapely import STRtree
from shapely.geometry import Point, box, shape
from shapely.ops import unary_union
base = os.path.dirname(os.path.abspath(__file__))
PASTAS = sys.argv[1:] or ["partes"]
TOL = 0.00015
def casas_do(slug):
    nos, pts = {}, {}
    for f in glob.glob(os.path.join(base, "osm", slug + "_*.json")):
        d = json.load(open(f))
        for el in d.get("elements", []):
            if el["type"] == "node": nos[el["id"]] = (el["lon"], el["lat"])
        for el in d.get("elements", []):
            if el["type"] == "way" and "building" in el.get("tags", {}):
                c = [nos[i] for i in el.get("nodes", []) if i in nos]
                if len(c) >= 3: pts[el["id"]] = Point(sum(p[0] for p in c) / len(c), sum(p[1] for p in c) / len(c))
    return list(pts.values())
def metr(obs, prev):
    vp = sum(a and b for a, b in zip(obs, prev)); no, np_ = sum(obs), sum(prev)
    s = 100 * vp / no if no else 0; p = 100 * vp / np_ if np_ else 0
    return s, p, (2 * s * p / (s + p) if s + p else 0), np_
SLUGS = "mucum santa_tereza_mup encantado_mup roca_sales_mup lajeado_mup estrela_mup arroio_do_meio_mup cruzeiro_do_sul_mup colinas_mup".split()
melhores = {d: [] for d in PASTAS}
for slug in SLUGS:
    r = json.load(open(os.path.join(base, "prep", slug + "_ref.json")))
    zona, ref = shape(r["zona"]), shape(r["ref"]).buffer(TOL)
    todas = casas_do(slug)
    print(f"\n{slug}")
    por = {d: [] for d in PASTAS}
    for nivel in [12, 16, 20, 24]:
        gs = [json.load(open(os.path.join(base, d, f"{slug}_{nivel}.json"))) for d in PASTAS]
        comuns = [p for p in gs[0]["partes"] if all(p in g["partes"] for g in gs)]
        area = zona.intersection(unary_union([box(*p) for p in comuns]))
        casas = [p for p in todas if area.contains(p)]
        obs = [ref.contains(p) for p in casas]
        txt = []
        for d, g in zip(PASTAS, gs):
            t = STRtree([shape(f["geometry"]) for f in g["features"]])
            m = metr(obs, [len(t.query(p, predicate="intersects")) > 0 for p in casas])
            por[d].append((nivel, m, len(comuns), len(casas), sum(obs)))
            txt.append(f"{d}: pegou {m[0]:5.1f} acertou {m[1]:5.1f} nota {m[2]:5.1f}")
        print(f"  +{nivel} m ({len(comuns)}/4 partes, {len(casas)} casas, {sum(obs)} atingidas): " + " | ".join(txt))
    for d in PASTAS:
        melhores[d].append((slug, max(por[d], key=lambda x: x[1][2])))
print("\nMelhor nível de cada cidade:")
for d in PASTAS:
    print(f" {d}")
    for slug, (nivel, m, np_, nc, no) in melhores[d]:
        print(f"  {slug:22s} +{nivel} m  pegou {m[0]:4.0f}%  acertou {m[1]:4.0f}%  nota {m[2]:4.1f}  ({np_}/4 partes, {no} de {nc} casas atingidas)")
    print(f"  média da nota: {sum(x[1][1][2] for x in melhores[d]) / len(melhores[d]):.1f}")
