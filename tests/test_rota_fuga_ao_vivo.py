#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Testes das rotas de fuga ao vivo: hora, nível do rio e o que a página mostra.

Sem LiDAR nem OSM. Cobrem os erros achados na revisão de out/2026:
  - hora sem fuso lida como hora do runner (UTC): idade do dado +180 min;
  - nível atual ausente virando 0 m (rio "seco" que sobe até a previsão);
  - Muçum grava [hora, modelo, agora, previsto] e o índice 2 é o nível de agora;
  - leitura rejeitada caindo para o nível de base do modelo, sem hora;
  - previsto contado da hora da leitura e não da hora do modelo (margem a mais);
  - destino STZ de exercício continua placeholder, não abrigo confirmado por cadastro;
  - rota desenhada toda em verde mesmo atravessando água;
  - frases de comando ("SAIR AGORA", "Ninguém precisa sair agora") na fila.
"""
import datetime as dt
import importlib.util
import json
import os
import re
import shutil
import subprocess
import tempfile
import time
import unittest
from pathlib import Path
from html.parser import HTMLParser

RAIZ = Path(__file__).resolve().parents[1]
PASTA = RAIZ / "codigo_python" / "09_rota_fuga"


def carrega(nome):
    spec = importlib.util.spec_from_file_location(nome, PASTA / f"{nome}.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


nv = carrega("nivel_ao_vivo")

try:
    import numpy  # noqa: F401
    import PIL  # noqa: F401
    TEM_NUMPY_PIL = True
except ImportError:
    TEM_NUMPY_PIL = False


class NivelAoVivoTest(unittest.TestCase):
    def setUp(self):
        # o runner do GitHub roda em UTC; a hora da previsão é de Brasília
        self.tz_antigo = os.environ.get("TZ")
        self.aplica_tz = callable(getattr(time, "tzset", None))
        if self.aplica_tz:
            os.environ["TZ"] = "UTC"
            time.tzset()
        # Windows não tem tzset; o relógio de teste continua explícito em UTC.
        self.ref = dt.datetime(2026, 10, 20, 23, 45, tzinfo=dt.timezone.utc)

    def tearDown(self):
        if self.aplica_tz:
            if self.tz_antigo is None:
                os.environ.pop("TZ", None)
            else:
                os.environ["TZ"] = self.tz_antigo
            time.tzset()

    def test_hora_sem_fuso_e_brasilia(self):
        self.assertEqual(nv.idade_min("2026-10-20T19:45:00", self.ref), 60)

    def test_hora_com_fuso(self):
        self.assertEqual(nv.idade_min("2026-10-20T22:45:00Z", self.ref), 60)
        self.assertEqual(nv.idade_min("2026-10-20T19:45:00-03:00", self.ref), 60)
        self.assertEqual(nv.idade_min("2026-10-20T23:15:00Z", self.ref), 30)
        self.assertEqual(nv.idade_min("2026-10-20T20:15:00", self.ref), 30)

    def test_hora_invalida_ou_ausente(self):
        self.assertIsNone(nv.idade_min(None, self.ref))
        self.assertIsNone(nv.idade_min("ontem", self.ref))

    def test_nivel_ausente_nao_vira_zero(self):
        em = "2026-10-20T19:45:00"
        self.assertIsNone(nv.nivel_atual_cm({}))
        self.assertIsNone(nv.nivel_atual_cm({"telemetria_ultima_nivel_cm": None, "telemetria_ultima_em": em}))
        self.assertEqual(nv.nivel_atual_cm({"telemetria_ultima_nivel_cm": 0, "telemetria_ultima_em": em}), 0.0)

    def test_leitura_rejeitada_nao_usa_nivel_do_modelo(self):
        # o robô de previsão zera a leitura e a hora, mas preenche nivel_atual_cm com o modelo
        self.assertIsNone(nv.nivel_atual_cm({"telemetria_ultima_nivel_cm": None,
                                             "telemetria_ultima_em": None, "nivel_atual_cm": 186}))
        self.assertIsNone(nv.nivel_atual_cm({"telemetria_ultima_nivel_cm": 202, "telemetria_ultima_em": None}))

    def test_previsto_santa_tereza(self):
        # leitura 19:45, modelo das 19:00: 2h vale para 21:00 (75 min), 4h para 23:00 (195 min)
        d = {"telemetria_ultima_em": "2026-10-20T19:45:00",
             "horizontes": {"2h": {"disponivel": True, "nivel_previsto_cm": 313, "hora_modelo": "2026-10-20T19:00:00",
                                   "passos": [["2026-10-20T19:00:00", 202, 313]]},
                            "4h": {"disponivel": True, "passos": [["2026-10-20T19:00:00", 202, 433]]}}}
        self.assertEqual(nv.previstos_cm(d), [("2h", 75, 313.0), ("4h", 195, 433.0)])

    def test_previsto_mucum_nao_le_o_nivel_de_agora(self):
        # formato de Muçum: [hora, modelo, nível agora, previsto]; leitura 20:15, 4h vale para 00:00
        d = {"telemetria_ultima_em": "2026-10-20T20:15:00",
             "horizontes": {"4h": {"disponivel": True, "nivel_previsto_cm": 344, "hora_modelo": "2026-10-20T20:00:00",
                                   "passos": [["2026-10-20T20:00:00", 173, 171, 344]]}}}
        self.assertEqual(nv.previstos_cm(d), [("4h", 225, 344.0)])
        d["horizontes"]["4h"].pop("nivel_previsto_cm")
        self.assertEqual(nv.previstos_cm(d), [("4h", 225, 344.0)])

    def test_previsto_ja_vencido_fica_de_fora(self):
        # modelo das 17:00, leitura 19:45: o 2h (19:00) já passou; o 4h (21:00) fica
        d = {"telemetria_ultima_em": "2026-10-20T19:45:00",
             "horizontes": {"2h": {"disponivel": True, "passos": [["2026-10-20T17:00:00", 150, 260]]},
                            "4h": {"disponivel": True, "passos": [["2026-10-20T17:00:00", 150, 300]]}}}
        self.assertEqual(nv.previstos_cm(d), [("4h", 75, 300.0)])

    def test_sem_hora_usa_o_horizonte(self):
        d = {"horizontes": {"2h": {"disponivel": True, "passos": [["x", 202, 313]]}}}
        self.assertEqual(nv.previstos_cm(d), [("2h", 120, 313.0)])

    def test_horizonte_indisponivel_fica_fora(self):
        d = {"horizontes": {"2h": {"disponivel": False, "nivel_previsto_cm": 900},
                            "4h": {"disponivel": True, "passos": []}}}
        self.assertEqual(nv.previstos_cm(d), [])


@unittest.skipUnless(TEM_NUMPY_PIL, "precisa de numpy e pillow")
class Etapa1Test(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.mod = carrega("gerar_rota_fuga_santa_tereza")

    def previsao(self):
        # Fixture de contrato, não um substituto do algoritmo. A função real
        # valida as bases/alvos e decide quais pontos são admissíveis.
        horizons = {}
        for key, target, predicted in (("2h", "21:00", 313), ("4h", "23:00", 433)):
            horizons[key] = {"hora_modelo": "2026-10-20T19:00:00", "hora_alvo": "2026-10-20T" + target + ":00",
                "nivel_previsto_cm": predicted, "disponivel": True, "status": "ok", "ativo_ao_vivo": True,
                "shadow_only": False, "input_grade": "hourly_exact", "input_contract_version": "hourly_exact_v1",
                "inputs_faltantes_n": 0, "auditoria_inputs": {"status": "NORMAL",
                "formula_conferida_com_montador": True, "n_inputs_nao_exatos": 0}}
        horizons["8h"] = {"disponivel": False, "ativo_ao_vivo": False, "nivel_previsto_cm": None}
        return {"telemetria_ultima_nivel_cm": 202, "telemetria_ultima_em": "2026-10-20T19:45:00",
                "horizontes": horizons}

    def trajetoria(self, previsao, now="2026-10-20T23:00:00Z"):
        return self.mod.trajetoria_nivel(previsao, now=now, cenario="ao_vivo")

    def test_sem_nivel_atual_nao_publica(self):
        for timestamp in ("2026-10-20T19:45:00", None):
            prev = self.previsao()
            prev.update(telemetria_ultima_nivel_cm=None, telemetria_ultima_em=timestamp, nivel_atual_cm=186)
            result = self.trajetoria(prev)
            with self.subTest(timestamp=timestamp):
                self.assertEqual(result["status"], "telemetria_indisponivel")
                self.assertEqual(result["pontos"], [])
                self.assertIsNone(result["nivel_atual_cm"])
                self.assertTrue(result["motivos_indisponibilidade"])
                self.assertIsNone(self.mod.tempo_ate(3.13, result["pontos"]))

    def test_trajetoria_parte_do_nivel_atual(self):
        result = self.trajetoria(self.previsao())
        self.assertEqual(result["pontos"], [(0, 2.02), (75, 3.13), (195, 4.33)])
        self.assertEqual(result["nivel_atual_cm"], 202.0)
        self.assertEqual(result["origem_em"], "2026-10-20T19:45:00-03:00")
        self.assertEqual(result["idade_telemetria_min"], 15)
        self.assertEqual(result["horizontes_aceitos"], ["2h", "4h"])
        self.assertNotIn("8h", result["horizontes_aceitos"])
        self.assertIsNone(self.mod.tempo_ate(4.34, result["pontos"]), "RNA não deve ser extrapolada")
        boundary = self.trajetoria(self.previsao(), now="2026-10-20T21:45:00-03:00")
        self.assertEqual(boundary["idade_telemetria_min"], 120)
        self.assertNotEqual(boundary["status"], "telemetria_indisponivel")
        self.assertIn("4h", boundary["horizontes_aceitos"])
        # 195 é a posição do alvo 4h desde a leitura, NÃO uma validade ampliada.
        for now in ("2026-10-20T21:45:01-03:00", "2026-10-20T23:00:00-03:00"):
            stale = self.trajetoria(self.previsao(), now=now)
            self.assertEqual(stale["criterios_validade"]["max_idade_telemetria_min"], 120)
            self.assertEqual(stale["pontos"], [])
            self.assertIn("telemetria_vencida", stale["motivos_indisponibilidade"])

    def test_mudar_o_template_republica(self):
        meta = {"gerado_em": "2026-10-21 10:00", "template": self.mod.hashlib.sha1(
            self.mod._TEMPLATE.encode("utf-8")).hexdigest()[:12], "nivel_txt": "2,02 m"}
        quadras = [{"lat": -29.17, "lon": -51.73, "classe": "limiar_na_origem"}]
        with tempfile.TemporaryDirectory() as tmp:
            j = os.path.join(tmp, "rota.json")
            self.mod.escreve_json(quadras, meta, j)
            self.assertTrue(self.mod.mesmo_conteudo(j, quadras, dict(meta, gerado_em="2026-10-21 10:05")))
            self.assertFalse(self.mod.mesmo_conteudo(j, quadras, dict(meta, template="outro")))
            self.assertFalse(self.mod.mesmo_conteudo(j, quadras, dict(meta, nivel_txt="2,10 m")))

    def test_destino_stz_permanece_placeholder_nao_confirmado(self):
        abrigos = json.loads((RAIZ / "assets/data/servicos/abrigos.geojson").read_text(encoding="utf-8"))
        gin = next(f for f in abrigos["features"] if f["properties"]["municipio"] == "Santa Tereza")
        lon, lat = gin["geometry"]["coordinates"][:2]
        # Cadastro no GeoJSON não confirma capacidade, abertura ou segurança.
        self.assertNotEqual((self.mod.PONTO_SEGURO["lat"], self.mod.PONTO_SEGURO["lon"]), (lat, lon))
        self.assertIs(self.mod.PONTO_SEGURO["confirmado"], False)
        self.assertIn("PLACEHOLDER", self.mod.PONTO_SEGURO["nome"])
        self.assertIn("destino de exercício não está confirmado", self.mod.CAVEAT)


class EstruturaHTML(HTMLParser):
    """Lê tags reais; não confunde <script> dentro de JS inerte com uma tag."""
    def __init__(self, source):
        super().__init__()
        self.body = {}
        self.scripts = []
        self.feed(source)

    def handle_starttag(self, tag, attrs):
        if tag == "body":
            self.body = dict(attrs)
        elif tag == "script":
            self.scripts.append(dict(attrs))


class PaginasTest(unittest.TestCase):
    PAINEIS = [PASTA / "gerar_painel.py", RAIZ / "santa_tereza_painel_casas.html", RAIZ / "mucum_painel_casas.html"]
    # As páginas _usuario usam o mesmo assets/previsao_fila.js (a cópia _usuario foi removida).
    FILAS = [RAIZ / "assets" / "previsao_fila.js"]

    def assertCasasStzInertes(self, source):
        html = EstruturaHTML(source)
        self.assertEqual(html.body.get("data-stz-street-contract"), "blocked_unvalidated")
        self.assertTrue(html.scripts, "quarentena deve preservar os scripts históricos")
        self.assertTrue(any(s.get("data-stz-street-contract") == "preserved_inert" for s in html.scripts))
        for script in html.scripts:
            self.assertEqual(script.get("type"), "application/x-stz-legacy-blocked")
        self.assertIn("Ausência de mancha não significa segurança.", source)
        self.assertIn("Não é alerta oficial.", source)

    def assertRotasStzSuspensas(self, source):
        match = re.search(r"function rotasQuantitativasDisponiveis\(\)\s*\{.*?^\}", source, re.S | re.M)
        self.assertIsNotNone(match, "guarda real de rotas ausente")
        node = shutil.which("node")
        self.assertIsNotNone(node, "Node é necessário para executar a guarda real da página")
        result = subprocess.run(
            [node, "-e", "const vm=require('node:vm'); const fs=require('node:fs');"
             "const src=fs.readFileSync(0,'utf8');"
             "process.stdout.write(JSON.stringify(vm.runInNewContext(src+';rotasQuantitativasDisponiveis()')));"],
            input=match.group(), text=True, encoding="utf-8", capture_output=True, timeout=10,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIs(json.loads(result.stdout), False, "STZ não pode reativar a comparação de rotas")
        self.assertIn("if(rotasQuantitativasDisponiveis())return false;", source)
        self.assertIn("Ausência de mancha ou cota não significa caminho seco.", source)
        self.assertIn("Não é alerta oficial.", source)

    def test_rota_molhada_nao_sai_verde(self):
        for p in self.PAINEIS:
            s = p.read_text(encoding="utf-8")
            with self.subTest(arquivo=p.name):
                self.assertIn("cam=rotaPorTrecho(casa,", s)
                self.assertNotIn("cam=L.polyline(cadeia(casa[CF.no],D.prox,base()),{color:'#0f8b46'", s)
                self.assertNotIn("abrigar-se no local", s)
                # rotas por nível têm passo de 1 m: o corte fica ENTRE dois níveis
                self.assertIn("A água corta a rota entre ${txtNivel(hs[k-1])} e ${txtNivel(hs[k])}", s)
                self.assertIn("40199", s)
                if p.name == "santa_tereza_painel_casas.html":
                    self.assertCasasStzInertes(s)

    def test_canais_oficiais_nas_paginas_de_rota(self):
        paginas = self.PAINEIS + [PASTA / "gerar_rota_fuga_santa_tereza.py"] + [RAIZ / p for p in (
            "santa_tereza_painel_evacuacao.html", "mucum_painel_evacuacao.html",
            "pesquisas/santa-tereza-painel-evacuacao.html", "pesquisas/mucum-painel-evacuacao.html",
            "santa_tereza_rota_fuga_ruas_cenario.html", "mucum_rota_fuga_ruas_cenario.html",
            "pesquisas/santa-tereza-rota-fuga-ruas-cenario.html", "pesquisas/mucum-rota-fuga-ruas-cenario.html")]
        antigas = [RAIZ / p for p in (
            "santa_tereza_rota_fuga_cenario.html", "pesquisas/santa-tereza-rota-fuga.html",
            "pesquisas/santa-tereza-rota-fuga-ruas.html", "pesquisas/mucum-rota-fuga-ruas.html",
            "pesquisas/mucum-rota-fuga-ruas-fixo.html")]
        paginas += antigas
        historicas_stz = {
            RAIZ / "santa_tereza_rota_fuga_cenario.html": "pesquisas/santa-tereza-painel-evacuacao.html",
            RAIZ / "pesquisas/santa-tereza-rota-fuga.html": "santa-tereza-painel-evacuacao.html",
        }
        for p in paginas:
            s = p.read_text(encoding="utf-8")
            with self.subTest(arquivo=str(p.relative_to(RAIZ))):
                if p in historicas_stz:
                    # Acervo congelado: não exigir link para o consumidor de
                    # casas bloqueado nem apresentá-lo como produto ao vivo.
                    for aviso in ("4,0 m", "régua 1,60 m = HAND 0", "somente rio principal",
                                  "HAND 25 m", "placeholder", "alerta oficial ou ordem de evacuação"):
                        self.assertIn(aviso, s)
                    self.assertRegex(s, r"(?:histórico|histórica|congelado)")
                    self.assertRegex(s, r"(?:Não é água observada|Não é feed atual)")
                    self.assertIn('href="' + historicas_stz[p] + '"', s)
                    continue
                self.assertIn("<b>193</b>", s)
                self.assertIn("<b>199</b>", s)
                self.assertIn("<b>40199</b>", s)
                if "rota_fuga_ruas_cenario" in p.name or "rota-fuga-ruas-cenario" in p.name or p in antigas:
                    self.assertIn("painel_casas.html#rotas", s)

    def test_paineis_por_grade_sobem_90(self):
        # Muçum mantém 90 cm/h. STZ preserva o payload histórico (40 cm/h),
        # a referência de campo e a fórmula; a análise de rotas fica suspensa.
        for p in ("santa_tereza_painel_evacuacao.html", "mucum_painel_evacuacao.html",
                  "pesquisas/santa-tereza-painel-evacuacao.html", "pesquisas/mucum-painel-evacuacao.html"):
            s = (RAIZ / p).read_text(encoding="utf-8")
            with self.subTest(arquivo=p):
                if "santa" in p:
                    pos = s.index("const D=") + len("const D=")
                    data, _ = json.JSONDecoder().raw_decode(s, pos)
                    self.assertEqual(data["meta"]["taxa_cm_h"], 40.0)
                    self.assertEqual(data["meta"]["nivel_max_m"], 25.0)
                    self.assertIn("BANKFULL_M=1.60", s)
                    self.assertIn("CAMADA_MAX=D.meta.nivel_max_m", s)
                    self.assertIn("NVMAX=BANKFULL_M+CAMADA_MAX", s)
                    self.assertRotasStzSuspensas(s)
                else:
                    self.assertIn('"taxa_cm_h":90.0', s)
                self.assertIn('id="sldTaxa" min="10" max="200" value="90"', s)
                self.assertNotIn("ritmo de recorde", s)

    def test_fila_sem_frases_de_comando(self):
        for p in self.FILAS:
            s = p.read_text(encoding="utf-8")
            for frase in ("SAIR AGORA", "Ninguém precisa sair", "ainda seguro", "só pela água", "último corredor"):
                with self.subTest(arquivo=p.name, frase=frase):
                    self.assertNotIn(frase, s)


if __name__ == "__main__":
    unittest.main()
