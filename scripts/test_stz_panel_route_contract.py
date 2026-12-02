"""Actual panel route/telemetry callbacks, with recorder DOM and transport only."""
from __future__ import annotations
import json
from pathlib import Path
import re
import shutil
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]
PAGES = ("santa_tereza_painel_evacuacao.html", "pesquisas/santa-tereza-painel-evacuacao.html")


def function_code(source, name):
    # These panels put some closing braces at the end of a statement, and
    # their loaders are async. Read each complete top-level declaration.
    start = re.search(r"^(?:async )?function " + re.escape(name) + r"\(", source, re.M)
    if not start:
        raise AssertionError("actual panel function missing: " + name)
    tail = source[start.end():]
    end = re.search(r"^(?:(?:async )?function |(?:const|let|if|document|map)\b|</script>)", tail, re.M)
    if not end:
        raise AssertionError("actual panel function boundary missing: " + name)
    return source[start.start():start.end()+end.start()]


class PanelRouteContractTests(unittest.TestCase):
    def run_node(self, code):
        result = subprocess.run([shutil.which("node") or "node", "-e", code],
                                capture_output=True, text=True, encoding="utf-8", timeout=30)
        self.assertEqual(result.returncode, 0, result.stderr)
        return json.loads(result.stdout)

    def test_actual_route_modes_cannot_bypass_quarantine_or_emit_a_departure_order(self):
        names = ("rotasQuantitativasDisponiveis", "suspenderAnaliseRotas", "carregaAltos",
                 "renderRotas", "renderMargem", "mostraFuga", "mostraResumo", "popupAbrigo")
        for page in PAGES:
            with self.subTest(page=page):
                source = (ROOT / page).read_text(encoding="utf-8")
                functions = "\n".join(function_code(source, name) for name in names)
                notice = re.search(r"(?m)^const AVISO_ROTAS=.*;$", source)[0]
                code = r"""
const vm=require('node:vm'),elements={},requests=[],summaries=[];
const element=id=>elements[id]||(elements[id]={innerHTML:'',textContent:'',hidden:true,setAttribute(){},scrollIntoView(){}});
const context={RA:null,erroAltos:null,ultimoToque:null,estadoMancha:'carregando',BANKFULL_M:1.6,
 nivelAtual:()=>context.level,f1:x=>String(x),ruas:[],limpaFuga(){},
 altosLayer:{clearLayers(){}},document:{getElementById:element},window:{matchMedia:()=>({matches:true})},
 requestAnimationFrame:f=>f(),updateSheetFootprint(){},console:{warn(){}},
 fetch:async url=>{requests.push(url);throw Error('must not load the incompatible graph');}};
vm.createContext(context);vm.runInContext(NOTICE+'\n'+FUNCTIONS,context);
(async()=>{
 const rows=[];
 for(const state of ['carregando','previa','pendente','erro','validado']){
  for(const level of [1.6,1.7,26.6,26.61]){
   context.estadoMancha=state;context.level=level;
   // Even a stale or injected graph with a null threshold and high destination
   // cannot bypass the independent street-product quarantine.
   context.RA={nos:[[0,0],[0,.001]],cota:[null,null],alto:[false,true],ruas:[]};
   context.renderRotas();const route=element('painel').innerHTML;
   context.renderMargem();const margin=element('painel').innerHTML;
   context.mostraFuga({lat:0,lng:.0001},true);
   rows.push({state,level,route,margin,touch:element('rota').textContent,
    summary:element('resumoToque').innerHTML,popup:context.popupAbrigo({nome:'Referência'})});
  }
 }
 await context.carregaAltos();console.log(JSON.stringify({rows,requests,cleared:context.RA===null}));
})().catch(e=>{console.error(e);process.exitCode=1;});
""".replace("NOTICE", json.dumps(notice)).replace("FUNCTIONS", json.dumps(functions))
                result = self.run_node(code)
                self.assertEqual(result["requests"], [])
                self.assertTrue(result["cleared"])
                for row in result["rows"]:
                    for key in ("route", "margin", "touch", "summary"):
                        self.assertIn("indisponível", row[key])
                        self.assertIn("não significa caminho seco", row[key])
                        self.assertIn("Não é alerta oficial", row[key])
                        for claim in ("Você já está em terreno alto", "fique e não desça", "Saia até", "saia até", "Já passou da hora"):
                            self.assertNotIn(claim, row[key])
                    self.assertIn("Comparação espacial indisponível", row["popup"])
                    self.assertNotIn("ficou dentro da água", row["popup"])
                    self.assertNotIn("já está embaixo", row["popup"])

    def test_real_graph_functions_exclude_unknown_nodes_and_edges_but_keep_finite_paths(self):
        for page in PAGES:
            with self.subTest(page=page):
                source = (ROOT / page).read_text(encoding="utf-8")
                segment = source.split("// <rotas-puras>", 1)[1].split("\n", 1)[1].split("// </rotas-puras>", 1)[0]
                code = r"""
const vm=require('node:vm'),context={vel:.9,RA:null};
vm.createContext(context);vm.runInContext(SOURCE,context);
const rows=[];
for(const [node,edge] of [[null,5],[5,null],[250,5],[255,5],[Infinity,5],[false,5],[5,5]]){
 context.RA={nos:[[0,0],[0,.001]],cota:[node,5],alto:[false,true],z:[0,0],
  adj:[[[1,10,edge]],[[0,10,edge]]],local:[-1,0]};
 const b=context.gargalo([1]);
 const path=context.caminhos(0,1,i=>i===1);
 rows.push({node:typeof node==='number'&&isFinite(node)?node:null,edge,
  bottleneck:Number.isFinite(b[0])?b[0]:null,path:!!path});
}
console.log(JSON.stringify(rows));
""".replace("SOURCE", json.dumps(segment))
                rows = self.run_node(code)
                for row in rows[:-1]:
                    self.assertFalse(row["path"])
                    self.assertIsNone(row["bottleneck"])
                self.assertTrue(rows[-1]["path"])
                self.assertEqual(rows[-1]["bottleneck"], 5)

    def test_now_action_expires_and_network_failure_invalidates_previous_reading(self):
        names = ("horaLeitura", "invalidarRioAgora", "rioAgoraValido", "aplicarRioAgora", "leRio")
        for page in PAGES:
            with self.subTest(page=page):
                source = (ROOT / page).read_text(encoding="utf-8")
                functions = "\n".join(function_code(source, name) for name in names)
                code = r"""
const vm=require('node:vm'),base=Date.parse('2026-11-03T13:00:00-03:00');let now=base,mode='ok';
class Clock extends Date{static now(){return now;}}
const elements={},levels=[],element=id=>elements[id]||(elements[id]={hidden:true,disabled:true});
const context={Date:Clock,rioAgora:null,rioAgoraEm:null,usuarioMexeu:true,window:{},
 document:{getElementById:element},nivelManual:x=>levels.push(x),f2:x=>String(x),
 fetch:async()=>{if(mode==='error')throw Error('offline');return {json:async()=>({
  telemetria_ultima_em:'2026-11-03T13:00:00-03:00',telemetria_ultima_nivel_cm:mode==='boolean'?false:600})};}};
vm.createContext(context);vm.runInContext(FUNCTIONS,context);
const state=()=>({valid:context.rioAgoraValido(),value:context.rioAgora,
 buttons:['quickAgora','animAgora'].map(id=>({hidden:element(id).hidden,disabled:element(id).disabled})),levels:levels.slice()});
(async()=>{
 await context.leRio();context.aplicarRioAgora();const fresh=state();
 now+=61*60000;context.aplicarRioAgora();const expired=state();
 now=base;await context.leRio();mode='error';await context.leRio();context.aplicarRioAgora();const failed=state();
 mode='boolean';await context.leRio();const malformed=state();
 console.log(JSON.stringify({fresh,expired,failed,malformed}));
})().catch(e=>{console.error(e);process.exitCode=1;});
""".replace("FUNCTIONS", json.dumps(functions))
                result = self.run_node(code)
                self.assertTrue(result["fresh"]["valid"])
                self.assertEqual(result["fresh"]["levels"], [6])
                for key in ("expired", "failed", "malformed"):
                    self.assertFalse(result[key]["valid"])
                    self.assertIsNone(result[key]["value"])
                    self.assertTrue(all(x["hidden"] and x["disabled"] for x in result[key]["buttons"]))
                    self.assertEqual(result[key]["levels"], [6])


if __name__ == "__main__":
    unittest.main()
