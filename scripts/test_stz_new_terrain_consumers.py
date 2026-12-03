"""Actual new terrain consumers retain unknown states and city/source scope.

The quarantined historical scripts are preserved exactly from main fe4d626b.
This is a software check, not evidence of dry streets or available shelters.
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import unittest
from html.parser import HTMLParser

ROOT = Path(__file__).resolve().parents[1]


class ScriptBlocks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.blocks = []
        self.current = None

    def handle_starttag(self, tag, attrs):
        if tag == "script":
            self.current = [dict(attrs), ""]

    def handle_data(self, data):
        if self.current is not None:
            self.current[1] += data

    def handle_endtag(self, tag):
        if tag == "script" and self.current is not None:
            self.blocks.append(self.current)
            self.current = None


class NewTerrainConsumerTests(unittest.TestCase):
    def test_historical_route_scripts_preserved_and_inert(self):
        parser = ScriptBlocks()
        parser.feed((ROOT / "santa_tereza_rotas_altas_set2023.html").read_text(encoding="utf-8"))
        self.assertEqual(len(parser.blocks), 3)
        for attrs, _ in parser.blocks:
            self.assertEqual(attrs.get("type"), "application/x-stz-legacy-blocked")
        scripts = "".join(code for attrs, code in parser.blocks if "src" not in attrs)
        self.assertEqual(hashlib.sha256(scripts.encode()).hexdigest(),
                         "f2077453257c7e71958057de082b168f331ed1680264dd4fb9f7e0660803a68f")

    def test_municipal_example_blocks_before_fetch_and_preserves_imported_state(self):
        source = (ROOT / "assets/js/cenario_municipal.js").read_text(encoding="utf-8")
        start = source.index('  $("example").onclick =')
        handler = source[start:source.index('  function areaBox()', start)]
        script = r"""
const vm=require('node:vm'), assert=require('node:assert/strict');
const element={}, messages=[], state={layers:{roads:{user:'preserved'}},terrain:{user:'preserved'}};
const before=JSON.stringify(state);
const context={$:()=>element,state,status:(text,error)=>messages.push({text,error}),
 fetch:()=>{throw Error('unexpected fetch')},confirm:()=>{throw Error('unexpected reset')}};
vm.createContext(context);vm.runInContext(SOURCE,context);element.onclick();
assert.equal(JSON.stringify(state),before);assert.equal(messages.length,1);
assert.equal(messages[0].error,true);assert.match(messages[0].text,/1,60 m = HAND 0/);
assert.match(messages[0].text,/Ausência de mancha não significa segurança/);
""".replace("SOURCE", json.dumps(handler))
        result = subprocess.run([shutil.which("node") or "node", "-e", script],
                                capture_output=True, text=True, encoding="utf-8", timeout=30)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertNotIn("santa_tereza_pontos_encontro_hand.json", source)
        page = (ROOT / "cenario_municipal.html").read_text(encoding="utf-8")
        self.assertIn('id="exampleNotice"', page)
        self.assertIn("régua 1,60 m = HAND 0", page)

    def test_actual_meeting_page_blocks_only_stz_hand_before_fetch_or_route(self):
        parser = ScriptBlocks()
        parser.feed((ROOT / "pontos_encontro.html").read_text(encoding="utf-8"))
        script = max((code for attrs, code in parser.blocks if not attrs.get("src")), key=len)
        code = r"""
const vm=require('node:vm'), source=SOURCE;
(async()=>{
 const results=[];
 for(const [city,version] of [['santa_tereza','hand'],['santa_tereza','mup'],['mucum','hand'],['mucum','mup']]){
  for(const mode of ['algoritmo','plano','plano+algoritmo']){
  const elements={},requests=[];
  const element=id=>elements[id]||(elements[id]={innerHTML:'',textContent:'',hidden:false,className:'',classList:{toggle(){return false;}}});
  const context={URLSearchParams,URL,history:{replaceState(){}},location:{href:'https://fixture.invalid/pontos_encontro.html',search:'?cidade='+city+'&mancha='+version+'&modo='+encodeURIComponent(mode)},window:{},
   console:{warn(){}},document:{body:{dataset:{}},getElementById:element,querySelector:element},
   fetch:async url=>{requests.push(url);return {ok:false,status:503};}};
  vm.createContext(context);vm.runInContext(source,context);await new Promise(setImmediate);
  const state=vm.runInContext('({blocked:STZ_HAND_BLOCKED,selected:VER,data:D,map})',context);
  if(state.blocked){context.mostra(0,0,null);}
  results.push({city,version,mode,requests,state,dataset:context.document.body.dataset,
   text:element('resultado').textContent,metricsHidden:element('metricas').hidden,
   link:element('links').innerHTML});
  }
 }
 console.log(JSON.stringify(results));
})().catch(e=>{console.error(e);process.exitCode=1;});
""".replace("SOURCE", json.dumps(script))
        result = subprocess.run([shutil.which("node") or "node", "-e", code],
                                capture_output=True, text=True, encoding="utf-8", timeout=30)
        self.assertEqual(result.returncode, 0, result.stderr)
        rows = json.loads(result.stdout)
        self.assertEqual(len(rows), 12)
        # Main now routes STZ's legacy MUP URLs to its HAND preset. This
        # effective source remains blocked in all three planner modes.
        for blocked in (row for row in rows if row["city"] == "santa_tereza"):
            self.assertEqual(blocked["requests"], [])
            self.assertTrue(blocked["state"]["blocked"])
            self.assertEqual(blocked["state"]["selected"], "hand")
            self.assertIsNone(blocked["state"]["data"])
            self.assertIsNone(blocked["state"]["map"])
            self.assertEqual(blocked["dataset"]["stzStreetContract"], "blocked_unvalidated")
            self.assertIn("Ausência de mancha não significa segurança", blocked["text"])
            self.assertIn("1,60 m = HAND 0", blocked["text"])
            self.assertTrue(blocked["metricsHidden"])
        for row in (row for row in rows if row["city"] == "mucum"):
            self.assertFalse(row["state"]["blocked"])
            self.assertEqual(row["requests"], ["assets/data/rota_fuga/" + row["city"] +
                                              "_pontos_encontro_" + row["version"] + ".json"])

    def test_historical_route_real_browser_is_inert_and_fits(self):
        from playwright.sync_api import sync_playwright
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(
                executable_path=r"C:\Program Files\Google\Chrome\Application\chrome.exe", headless=True)
            try:
                for width in (390, 1440):
                    page = browser.new_page(viewport={"width": width, "height": 1000})
                    try:
                        errors = []
                        page.on("pageerror", lambda error: errors.append(str(error)))
                        # This page must remain inert even without CDN access.
                        page.route("https://**/*", lambda route: route.abort())
                        page.goto((ROOT / "santa_tereza_rotas_altas_set2023.html").as_uri(), wait_until="domcontentloaded")
                        self.assertTrue(page.locator("#stz-route-title").is_visible())
                        self.assertFalse(page.locator("#map").is_visible())
                        self.assertFalse(page.locator("#hud").is_visible())
                        self.assertTrue(page.evaluate("typeof D==='undefined' && typeof L==='undefined'"))
                        self.assertLessEqual(page.evaluate("document.documentElement.scrollWidth"), width+1)
                        self.assertEqual(errors, [])
                    finally:
                        page.close()
            finally:
                browser.close()


if __name__ == "__main__":
    unittest.main()
