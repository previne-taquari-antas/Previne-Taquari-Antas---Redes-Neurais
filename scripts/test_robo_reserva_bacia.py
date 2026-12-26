"""Testes sem rede do robô reserva (os envios usam repositórios temporários)."""
import hashlib
import json
import subprocess
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

from scripts import robo_reserva_bacia as robo

MUCUM = "meteorologia de Muçum"
RELOGIO = robo.GRUPOS[MUCUM]["relogio"]


def feed(minutos, **extra):
    hora = datetime.now(timezone.utc) - timedelta(minutes=minutos)
    return json.dumps({"generated_at_utc": hora.strftime("%Y-%m-%dT%H:%M:%SZ"), **extra}).encode()


def sh(pasta, *args):
    return subprocess.run(["git", *args], cwd=pasta, check=True, capture_output=True, text=True).stdout


class RoboReserva(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name)
        sh(self.base, "init", "-q", "--bare", "-b", "main", "origem.git")
        self.pc = self.clone("pc")
        self.gravar(self.pc, feed(120))
        self.robo = self.clone("robo")

    def clone(self, nome):
        sh(self.base, "clone", "-q", (self.base / "origem.git").as_uri(), nome)
        pasta = self.base / nome
        sh(pasta, "checkout", "-q", "-B", "main")
        sh(pasta, "config", "user.name", "t")
        sh(pasta, "config", "user.email", "t@example.com")
        return pasta

    def gravar(self, pasta, corpo, caminho=RELOGIO):
        (pasta / caminho).parent.mkdir(parents=True, exist_ok=True)
        (pasta / caminho).write_bytes(corpo)
        sh(pasta, "add", "-A")
        sh(pasta, "commit", "-qm", "dado")
        sh(pasta, "push", "-q", "origin", "HEAD:main")

    def publicado(self, caminho=RELOGIO):
        return sh(self.base / "origem.git", "show", "main:" + caminho).encode()

    def test_idade(self):
        self.assertAlmostEqual(robo.idade_min(self.robo, RELOGIO), 120, delta=1)
        self.assertEqual(robo.idade_min(self.robo, "nao_existe.json"), float("inf"))

    def test_publica_quando_o_dado_esta_velho_e_preserva_o_que_chegou_depois(self):
        self.gravar(self.pc, b"outro", "outro.txt")
        novo = feed(0)
        self.assertTrue(robo.publicar(self.robo, {MUCUM: {RELOGIO: novo}}, 45, False))
        self.assertEqual(self.publicado(), novo)
        self.assertEqual(self.publicado("outro.txt"), b"outro")

    def test_desiste_se_o_computador_voltou(self):
        do_pc = feed(3)
        self.gravar(self.pc, do_pc)
        self.assertTrue(robo.publicar(self.robo, {MUCUM: {RELOGIO: feed(0)}}, 45, False))
        self.assertEqual(self.publicado(), do_pc)

    def test_refaz_o_envio_quando_outro_grava_primeiro(self):
        novo, original, vez = feed(0), robo.git, []

        def git(root, *args, **kw):
            if args[0] == "push" and not vez:
                vez.append(1)
                self.gravar(self.pc, b"no meio", "outro.txt")
            return original(root, *args, **kw)

        with mock.patch.object(robo, "git", git), mock.patch.object(robo.time, "sleep"):
            self.assertTrue(robo.publicar(self.robo, {MUCUM: {RELOGIO: novo}}, 45, False))
        self.assertEqual(self.publicado(), novo)
        self.assertEqual(self.publicado("outro.txt"), b"no meio")

    def test_par_da_chuva(self):
        (self.robo / robo.CSV).write_bytes(b"a;b\n")
        (self.robo / robo.META).write_text(json.dumps({"csv_sha256": hashlib.sha256(b"a;b\n").hexdigest()}))
        self.assertTrue(robo.par_da_chuva_integro(self.robo))
        (self.robo / robo.CSV).write_bytes(b"a;c\n")
        self.assertFalse(robo.par_da_chuva_integro(self.robo))

    def test_coleta_que_falha_ou_encolhe_nao_e_publicada(self):
        grupo = robo.GRUPOS[MUCUM]
        with mock.patch.object(robo.subprocess, "run", return_value=mock.Mock(returncode=1)):
            self.assertIn("não concluiu", robo.coletar(self.robo, grupo))
        with mock.patch.object(robo.subprocess, "run", return_value=mock.Mock(returncode=0)):
            self.assertIn("dado novo", robo.coletar(self.robo, grupo))
        mapa = robo.GRUPOS["mapa de estações e chuva"]
        with mock.patch.object(robo.subprocess, "run", return_value=mock.Mock(returncode=0)), \
                mock.patch.object(robo, "idade_min", return_value=0), \
                mock.patch.object(robo, "par_da_chuva_integro", return_value=True), \
                mock.patch.object(robo, "estacoes", side_effect=[550, 100, 100]):
            self.assertIn("só 100 estações", robo.coletar(self.robo, mapa))


if __name__ == "__main__":
    unittest.main()
