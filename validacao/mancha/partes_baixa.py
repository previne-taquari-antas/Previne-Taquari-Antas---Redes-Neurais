"""Validação sem navegador, passo 2: baixa (com cache) os quadros de relevo e os rios de cada parte e monta as
entradas do HAND em entradas/. Rios: servidor Overpass (OVERPASS=, padrão maps.mail.ru)."""
import hashlib, io, json, os, sys, time, urllib.parse, urllib.request
import numpy as np
from PIL import Image
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), "entradas")
OVERPASS = os.environ.get("OVERPASS", "https://maps.mail.ru/osm/tools/overpass/api/interpreter")
os.makedirs(os.path.join(D, "quadros"), exist_ok=True); os.makedirs(os.path.join(D, "rios"), exist_ok=True); os.makedirs(os.path.join(D, "partes"), exist_ok=True)
H = {"User-Agent": "previne-validacao/1.0"}
def get(url, data=None, tent=4):
    for k in range(tent):
        try:
            req = urllib.request.Request(url, data=data, headers=H)
            return urllib.request.urlopen(req, timeout=120).read()
        except Exception as e:
            print("   falhou", url[:60], e); time.sleep(5 * (k + 1))
    raise RuntimeError(url)
def quadro(z, x, y):
    f = os.path.join(D, "quadros", f"{z}_{x}_{y}.png")
    if not os.path.exists(f):
        open(f, "wb").write(get(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"))
    a = np.asarray(Image.open(f).convert("RGB")).astype(np.float64)
    return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
specs = json.load(open(os.path.join(D, "specs.json")))
for k, s in enumerate(specs):
    nome = f"{s['slug']}_{k % 4}"
    alvo = os.path.join(D, "partes", nome + ".json")
    if os.path.exists(alvo): continue
    g = s["grade"]; z, f = g["z"], g["f"]
    Q = {}
    for y in range(g["y0"], g["y1"] + 1):
        for x in range(g["x0"], g["x1"] + 1): Q[(x, y)] = quadro(z, x, y)
    # mosaico dos quadros e recorte da grade
    big = np.zeros(((g["y1"] - g["y0"] + 1) * 256, (g["x1"] - g["x0"] + 1) * 256))
    for (x, y), a in Q.items(): big[(y - g["y0"]) * 256:(y - g["y0"] + 1) * 256, (x - g["x0"]) * 256:(x - g["x0"] + 1) * 256] = a
    X0, Y0 = g["X0"] - g["x0"] * 256, g["Y0"] - g["y0"] * 256
    sub = big[Y0:Y0 + g["height"] * f, X0:X0 + g["width"] * f]
    vals = sub.reshape(g["height"], f, g["width"], f).mean(axis=(1, 3))
    # rios (cache pela consulta)
    hq = hashlib.sha1(s["consulta"].encode()).hexdigest()[:16]
    fr = os.path.join(D, "rios", hq + ".json")
    if not os.path.exists(fr):
        body = urllib.parse.urlencode({"data": s["consulta"]}).encode()
        raw = get(OVERPASS, body)
        json.loads(raw)  # confere que é JSON
        open(fr, "wb").write(raw); time.sleep(2)
    json.dump({"slug": s["slug"], "parte": s["parte"], "grade": g, "values": vals.ravel().tolist(), "rios": hq}, open(alvo, "w"))
    print(nome, g["width"], "x", g["height"], "f", f, "ok", flush=True)
