"""Gate do artefato Pages depois de divisão, branding e otimização; sem inferência.

Valida bytes/proveniência e equivalência dos scripts/payloads, não hidráulica.
Biblioteca padrão + contrato leve do divisor; Node executa apenas o consumidor
de pontos de encontro com transporte gravador. Nenhum raster é gerado.
"""
from __future__ import annotations

import argparse
from collections import Counter
import hashlib
from html.parser import HTMLParser
import importlib.util
import json
from pathlib import Path
import re
import shutil
import subprocess
from urllib.parse import parse_qs, unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location(
    "stz_artifact_divisor", ROOT / "codigo_python/02_mdt_hand_mancha/dividir_contornos_por_nivel.py")
divisor = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(divisor)
ACTIVE = {"", "text/javascript", "application/javascript", "module"}
BRANDING_SCRIPT = "assets/js/site_accessibility.js"
QUARANTINE_PAGES = ("santa_tereza_painel_casas.html", "santa_tereza_rotas_altas_set2023.html")
REQUIRED_PAGES = ("santa_tereza_previsao_inundacao.html", "santa_tereza_inundacao.html",
                  "santa_tereza_previsao_inundacao_usuario.html", "santa_tereza_painel_evacuacao.html",
                  "pesquisas/santa-tereza-painel-evacuacao.html", "santa_tereza_painel_casas.html")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def is_archived_html(relative):
    """Exact directory names excluded by brand_page; no URL/name heuristics."""
    return any(part in ("raw", "rascunhos") for part in Path(relative).parts[:-1])


class Page(HTMLParser):
    def __init__(self, text):
        super().__init__(convert_charrefs=False)
        self.scripts, self.styles, self.ids = [], [], []
        self.current, self.body = None, {}
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.append(attrs["id"])
        if tag == "body":
            self.body = attrs
        if tag == "script":
            self.current = [attrs, ""]
        if tag == "link" and "stylesheet" in (attrs.get("rel") or "").split():
            self.styles.append(attrs.get("href", ""))

    def handle_data(self, data):
        if self.current is not None:
            self.current[1] += data

    def handle_endtag(self, tag):
        if tag == "script" and self.current is not None:
            self.scripts.append(self.current)
            self.current = None


def local_file(root, page, url, verify_version=True):
    parsed = urlsplit(url)
    if parsed.scheme or parsed.netloc or not parsed.path:
        return None
    target = (page.parent / unquote(parsed.path)).resolve()
    require(target.is_relative_to(root), f"referência sai do artefato: {url}")
    require(target.is_file(), f"referência local ausente: {page}: {url}")
    version = parse_qs(parsed.query).get("v", [""])[0]
    if verify_version and target.suffix in (".js", ".css") and re.fullmatch(r"[a-f0-9]{16}", version):
        require(hashlib.sha256(target.read_bytes()).hexdigest()[:16] == version,
                f"versão de cache difere dos bytes: {page}: {url}")
    return target


def validate_meeting_hand_guard(scripts):
    """Executa o script publicado real com DOM/fetch gravadores, nunca com rede."""
    candidates = [code for attrs, kind, code in scripts if kind == "inline" and "STZ_HAND_BLOCKED" in code]
    require(len(candidates) == 1, "pontos_encontro sem uma guarda STZ/HAND identificável")
    program = r"""
const vm=require('node:vm'),source=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
(async()=>{
 const rows=[];
 for(const [city,version] of [['santa_tereza','hand'],['santa_tereza','mup'],['mucum','hand'],['mucum','mup']]){
  for(const mode of ['algoritmo','plano','plano+algoritmo']){
  const elements={},requests=[];
  const element=id=>elements[id]||(elements[id]={innerHTML:'',textContent:'',hidden:false,className:'',classList:{toggle(){return false;}}});
  const ctx={URLSearchParams,URL,history:{replaceState(){}},location:{href:'https://fixture.invalid/pontos_encontro.html',search:'?cidade='+city+'&mancha='+version+'&modo='+encodeURIComponent(mode)},window:{},console:{warn(){}},
   document:{body:{dataset:{}},getElementById:element,querySelector:element},
   fetch:async url=>{requests.push(url);return {ok:false,status:503};}};
  vm.createContext(ctx);vm.runInContext(source,ctx,{timeout:2000});await new Promise(setImmediate);
  const state=vm.runInContext('({blocked:STZ_HAND_BLOCKED,selected:VER,data:D,map})',ctx);
  if(state.blocked&&typeof ctx.mostra==='function')ctx.mostra(0,0,null);
  rows.push({city,version,mode,requests,state,dataset:ctx.document.body.dataset,
    text:element('resultado').textContent,hidden:element('metricas').hidden});
  }
 }
 console.log(JSON.stringify(rows));
})().catch(error=>{console.error(error);process.exitCode=1;});
"""
    node = shutil.which("node")
    require(node is not None, "gate de pontos_encontro requer Node (mesmo runtime dos testes frontend)")
    result = subprocess.run([node, "-e", program], input=json.dumps(candidates[0]), capture_output=True,
                            text=True, encoding="utf-8", timeout=15)
    require(result.returncode == 0, "callback publicado de pontos_encontro falhou: " + result.stderr)
    rows = json.loads(result.stdout)
    require(len(rows) == 12, "matriz incompleta de fontes/modos dos pontos de encontro")
    for blocked in (row for row in rows if row["city"] == "santa_tereza"):
        require(blocked["requests"] == [] and blocked["state"] == {"blocked": True, "selected": "hand", "data": None, "map": None}
                and blocked["dataset"].get("stzStreetContract") == "blocked_unvalidated" and blocked["hidden"]
                and "Ausência de mancha não significa segurança" in blocked["text"]
                and "Não é alerta oficial" in blocked["text"],
                "pontos_encontro STZ/HAND efetivo deve bloquear antes de fetch/mapa/rota, inclusive link MUP/plano")
    for row in (row for row in rows if row["city"] == "mucum"):
        expected = "assets/data/rota_fuga/" + row["city"] + "_pontos_encontro_" + row["version"] + ".json"
        require(not row["state"]["blocked"] and row["requests"] == [expected],
                "guarda STZ/HAND alterou outro município/fonte")


def validate_page(source, site, relative):
    original_path, built_path = source / relative, site / relative
    require(original_path.is_file(), f"HTML sem fonte correspondente: {relative}")
    if is_archived_html(relative):
        # Archived third-party HTML may have foreign root-relative references
        # or a non-UTF-8 encoding. It is an opaque evidence copy, never a Pages
        # dependency graph or a script to execute. Even one byte must match.
        require(built_path.is_file() and built_path.read_bytes() == original_path.read_bytes(),
                f"HTML arquivado ausente/divergente da fonte: {relative}")
        return
    original = Page(original_path.read_text(encoding="utf-8"))
    built = Page(built_path.read_text(encoding="utf-8"))
    require(not [key for key, count in Counter(built.ids).items() if count > 1], f"IDs repetidos: {relative}")
    for href in built.styles:
        local_file(site, built_path, href)

    def tokens(page, path, root, transformed):
        active, inert, payloads, restored = [], [], {}, set()
        for attributes, body in page.scripts:
            attrs = dict(attributes)
            kind = attrs.get("type", "").lower()
            if kind == "application/json":
                identifier = attrs.get("id")
                require(identifier and identifier not in payloads, f"JSON sem ID único: {relative}")
                payloads[identifier] = body
                continue
            if kind not in ACTIVE:
                if attrs.get("src") and not urlsplit(attrs["src"]).scheme:
                    attrs["src"] = urlsplit(attrs["src"]).path
                inert.append((attrs, body))
                continue
            url = attrs.pop("src", None)
            if url:
                target = local_file(root, path, url, transformed)
                if target is None:
                    active.append((attrs, "external", url))
                    continue
                rel = target.relative_to(root).as_posix()
                if transformed and rel.startswith("assets/generated/"):
                    code = target.read_text(encoding="utf-8")
                    require(re.fullmatch(r"[a-f0-9]{24}\.js", target.name) and
                            hashlib.sha256(code.encode("utf-8")).hexdigest()[:24] == target.stem,
                            f"bundle adulterado: {rel}")
                    match = re.fullmatch(r"document\.getElementById\((\"(?:[^\"\\]|\\.)*\")\)\.textContent=(\"(?:[^\"\\]|\\.)*\");\n?", code)
                    if match:
                        identifier, value = json.loads(match[1]), json.loads(match[2])
                        require(identifier in payloads and not payloads[identifier] and identifier not in restored,
                                f"restauração JSON inesperada: {relative}: {identifier}")
                        json.loads(value)
                        payloads[identifier] = value
                        restored.add(identifier)
                        continue
                    active.append((attrs, "inline", code))
                else:
                    if transformed:
                        counterpart = source / rel
                        require(counterpart.is_file() and counterpart.read_bytes() == target.read_bytes(),
                                f"script externo difere da fonte: {rel}")
                    active.append((attrs, "local", rel))
            else:
                active.append((attrs, "inline", body))
        return active, inert, payloads

    expected, expected_inert, expected_json = tokens(original, original_path, source, False)
    actual, actual_inert, actual_json = tokens(built, built_path, site, True)
    # Branding adds this one reviewed defer script. No arbitrary extra executable is allowed.
    branding = ({"defer": None}, "local", BRANDING_SCRIPT)
    if actual.count(branding) == expected.count(branding) + 1:
        actual.remove(branding)
    require(actual == expected, f"scripts ativos/ordem/atributos alterados: {relative}")
    require(actual_inert == expected_inert, f"script inerte alterado ou promovido: {relative}")
    require(actual_json == expected_json, f"payload JSON não reconstituído exatamente: {relative}")
    if relative == "pontos_encontro.html":
        validate_meeting_hand_guard(actual)
    if relative in QUARANTINE_PAGES:
        require(original.body.get("data-stz-street-contract") == "blocked_unvalidated" and
                built.body.get("data-stz-street-contract") == "blocked_unvalidated",
                "quarentena STZ ausente")
        require(any(a.get("type") == "application/x-stz-legacy-blocked" for a, _ in actual_inert),
                "script legado de casas deixou de ser inerte")
        require(not actual, "quarentena casas não pode executar o simulador")


def validate_artifact(site: Path, source: Path = ROOT) -> dict:
    site, source = site.resolve(), source.resolve()
    require(site.is_dir() and site != source, "gate exige artefato separado das fontes")
    levels = 0
    for relative in divisor.FONTES:
        origin = source / relative
        if not origin.exists() and "mucum" in relative:
            continue
        index, files = divisor.preparar(origin)
        packaged_source = site / relative
        require(packaged_source.is_file() and packaged_source.read_bytes() == origin.read_bytes(),
                f"fonte completa ausente/divergente no artefato: {relative}")
        folder = divisor.pasta_niveis(packaged_source)
        require(folder.is_dir(), f"índice por nível ausente: {relative}")
        require({p.name for p in folder.iterdir()} == set(files), f"arquivos por nível ausentes/extras: {relative}")
        for name, body in files.items():
            require((folder / name).read_bytes() == body, f"índice/geometria/hash divergente da fonte: {relative}/{name}")
        levels += len(index["niveis"])
    for relative in REQUIRED_PAGES:
        require((site / relative).is_file(), f"consumidor STZ ausente: {relative}")
    for relative in (*QUARANTINE_PAGES, "pontos_encontro.html"):
        if (source / relative).is_file():
            require((site / relative).is_file(), f"consumidor de encontros/quarentena ausente: {relative}")
    for original in source.rglob("*.html"):
        relative = original.relative_to(source)
        if is_archived_html(relative):
            require((site / relative).is_file(), f"HTML arquivado ausente no artefato: {relative}")
    pages = sorted(site.rglob("*.html"))
    for page in pages:
        validate_page(source, site, page.relative_to(site).as_posix())
    return {"status": "OK", "pages": len(pages), "levels": levels,
            "scope": "software/provenance; not hydraulic or operational validation"}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site-dir", type=Path, required=True)
    parser.add_argument("--source-dir", type=Path, default=ROOT)
    args = parser.parse_args()
    try:
        print(json.dumps(validate_artifact(args.site_dir, args.source_dir), ensure_ascii=False))
    except (ValueError, RuntimeError, OSError, KeyError, TypeError) as exc:
        raise SystemExit(f"ERRO artefato STZ: {exc}") from exc
