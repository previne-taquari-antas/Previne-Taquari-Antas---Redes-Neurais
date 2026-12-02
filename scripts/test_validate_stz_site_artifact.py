"""Real build transforms and adversarial artifact checks, entirely in tempdirs."""
import copy
import importlib.util
import json
import os
import re
from pathlib import Path
import shutil
import tempfile
import unittest
import subprocess
import sys

from test_contornos_por_nivel import divisor, stz_fixture
from validate_stz_site_artifact import validate_artifact, validate_meeting_hand_guard, Page, REQUIRED_PAGES
from apply_institutional_logos import brand_page

SPEC = importlib.util.spec_from_file_location("test_stz_optimizer", Path(__file__).with_name("optimize_static_site.py"))
optimizer = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(optimizer)


class ArtifactTests(unittest.TestCase):
    def archived_html(self):
        return {
            "assets/data/hec_hms_audit/raw/inmet/station_A894.html": (
                b'<html><head><link rel="stylesheet" href="/static/css/inmet.css"></head><body>\r\n'
                b'<script>throw new Error("archived evidence must never execute");\r\n'
                + b'// preserve third-party bytes\r\n' * 2300
                + b'</script><script src="/static/js/inmet.js"></script></body></html>\r\n'),
            "pesquisas/rascunhos/arquivo.html": (
                b'<html><head><meta charset="windows-1252">'
                b'<link rel="stylesheet" href="/static/css/old.css"></head>'
                b'<body>rascunho \x96 evidencia de codificacao original\r\n</body></html>\r\n'),
        }

    def fixture(self, archives=None):
        temporary = tempfile.TemporaryDirectory(prefix="stz-final-artifact-")
        self.addCleanup(temporary.cleanup)
        root = Path(temporary.name)
        source, site = root / "source", root / "_site"
        stz_fixture(source)
        for name in ("assets/js/site_accessibility.js", "assets/js/contornos_por_nivel.js",
                     "assets/js/pontos_plano.js",
                     "assets/css/site_accessibility.css", "assets/css/institutional_logos.css"):
            path = source / name; path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("/* fixture asset */", encoding="utf-8")
        for relative in (*REQUIRED_PAGES, "santa_tereza_rotas_altas_set2023.html", "pontos_encontro.html"):
            page = source / relative; page.parent.mkdir(parents=True, exist_ok=True)
            if relative == "pontos_encontro.html":
                shutil.copyfile(Path(__file__).resolve().parents[1] / relative, page)
                continue
            prefix = "../" if relative.startswith("pesquisas/") else ""
            if "casas.html" in relative or "rotas_altas" in relative:
                body = '<body data-stz-street-contract="blocked_unvalidated"><script type="application/x-stz-legacy-blocked">const D=' + json.dumps({"values": list(range(13000))}) + ';</script>'
            else:
                body = '<body><script id="hand-data" type="application/json">' + json.dumps({"values": list(range(13000)), "label": "água"}) + '</script><script>const D={};\n' + ('// preserve executable\n' * 2000) + '</script>'
                body += '<script src="' + prefix + 'assets/js/contornos_por_nivel.js"></script>'
            page.write_text('<html><head><title>fixture</title></head>' + body + '</body></html>', encoding="utf-8")
        for relative, body in (archives or {}).items():
            page = source / relative; page.parent.mkdir(parents=True, exist_ok=True)
            page.write_bytes(body)
        shutil.copytree(source, site)
        divisor.dividir(source / divisor.FONTES[0], divisor.pasta_niveis(site / divisor.FONTES[0]))
        for page in site.rglob("*.html"):
            brand_page(page, site)
        optimizer.optimize(site)
        return source, site

    def test_real_branding_optimizer_and_250_levels_pass_without_promoting_inert_scripts(self):
        source, site = self.fixture()
        result = validate_artifact(site, source)
        self.assertEqual(result["levels"], 250)
        self.assertEqual(result["pages"], 8)

    def test_raw_and_drafts_remain_exact_evidence_after_branding_and_optimizer(self):
        archives = self.archived_html()
        source, site = self.fixture(archives)
        for relative, body in archives.items():
            with self.subTest(archive=relative):
                self.assertEqual((source / relative).read_bytes(), body)
                self.assertEqual((site / relative).read_bytes(), body)
                self.assertEqual(brand_page(site / relative, site), "excluded")
        # Both the foreign /static/... references and non-UTF-8 evidence are
        # opaque to the gate; all eight actual Pages consumers still validate.
        result = validate_artifact(site, source)
        self.assertEqual(result["pages"], 8 + len(archives))
        self.assertEqual(result["levels"], 250)
        self.assertEqual(optimizer.optimize(site)["assets"], 0)
        for relative, body in archives.items():
            self.assertEqual((site / relative).read_bytes(), body)

    def test_one_byte_archive_tampering_or_missing_copy_is_rejected(self):
        archives = self.archived_html()
        source, site = self.fixture(archives)
        for relative, body in archives.items():
            page = site / relative
            with self.subTest(archive=relative, mutation="one byte"):
                page.write_bytes(body[:-1] + bytes([body[-1] ^ 1]))
                with self.assertRaisesRegex(ValueError, "HTML arquivado ausente/divergente"):
                    validate_artifact(site, source)
                page.write_bytes(body)
            with self.subTest(archive=relative, mutation="missing copy"):
                page.unlink()
                with self.assertRaisesRegex(ValueError, "HTML arquivado ausente no artefato"):
                    validate_artifact(site, source)
                page.write_bytes(body)
        self.assertEqual(validate_artifact(site, source)["status"], "OK")

    def test_archives_do_not_exempt_primary_js_or_similarly_named_consumers(self):
        source, site = self.fixture(self.archived_html())
        script = site / "assets/js/contornos_por_nivel.js"
        original = script.read_bytes(); script.unlink()
        with self.assertRaisesRegex(ValueError, "referência local ausente"):
            validate_artifact(site, source)
        script.write_bytes(original)
        for relative in ("raw.html", "rascunhos.html", "raw_reports/station.html", "rascunhos_publicos/page.html"):
            with self.subTest(consumer=relative):
                for root in (source, site):
                    page = root / relative; page.parent.mkdir(parents=True, exist_ok=True)
                    page.write_bytes(b'<html><script src="missing.js"></script></html>')
                with self.assertRaisesRegex(ValueError, "referência local ausente"):
                    validate_artifact(site, source)
                (source / relative).unlink(); (site / relative).unlink()

    def test_missing_index_swapped_file_tampered_digest_and_metadata_fail(self):
        source, site = self.fixture()
        folder = divisor.pasta_niveis(site / divisor.FONTES[0])
        index = folder / "indice.json"; original = index.read_bytes()
        index.unlink()
        with self.assertRaisesRegex(ValueError, "ausentes/extras"):
            validate_artifact(site, source)
        index.write_bytes(original)
        first, other = folder / "n0010.json", folder / "n2500.json"
        before = first.read_bytes(); first.write_bytes(other.read_bytes())
        with self.assertRaisesRegex(ValueError, "divergente"):
            validate_artifact(site, source)
        first.write_bytes(before)
        for mutate in (lambda d: d["niveis"][0].update(sha256="0" * 64),
                       lambda d: d["metadata"].update(hand_zero_cm=400),
                       lambda d: d["niveis"].append(copy.deepcopy(d["niveis"][0]))):
            doc = json.loads(original); mutate(doc); index.write_text(json.dumps(doc), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "divergente"):
                validate_artifact(site, source)
        index.write_bytes(original)
        self.assertEqual(validate_artifact(site, source)["status"], "OK")

    def test_missing_or_tampered_generated_script_and_payload_restoration_fail(self):
        source, site = self.fixture()
        generated = site / "assets/generated"
        script = next(p for p in generated.iterdir() if 'textContent=' in p.read_text(encoding="utf-8"))
        original = script.read_bytes(); script.unlink()
        with self.assertRaisesRegex(ValueError, "ausente"):
            validate_artifact(site, source)
        script.write_bytes(original + b"// tamper")
        with self.assertRaisesRegex(ValueError, "adulterado"):
            validate_artifact(site, source)
        script.write_bytes(original)
        page = site / REQUIRED_PAGES[0]
        html = page.read_text(encoding="utf-8"); page.write_text(html.replace('id="hand-data"', 'id="wrong"'), encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "restauração JSON inesperada"):
            validate_artifact(site, source)

    def test_quarantine_cannot_be_activated_or_removed(self):
        source, site = self.fixture()
        page = site / "santa_tereza_painel_casas.html"
        original = page.read_text(encoding="utf-8")
        page.write_text(original.replace('type="application/x-stz-legacy-blocked"', ''), encoding="utf-8")
        with self.assertRaises(ValueError):
            validate_artifact(site, source)
        page.write_text(original.replace('data-stz-street-contract="blocked_unvalidated"', ''), encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "quarentena"):
            validate_artifact(site, source)

    def test_injected_script_or_missing_stylesheet_is_rejected(self):
        source, site = self.fixture()
        page = site / REQUIRED_PAGES[0]; original = page.read_text(encoding="utf-8")
        page.write_text(original.replace('</body>', '<script>window.unsafe=true;</script></body>'), encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "scripts ativos"):
            validate_artifact(site, source)
        page.write_text(original, encoding="utf-8")
        (site / "assets/css/site_accessibility.css").unlink()
        with self.assertRaisesRegex(ValueError, "referência local ausente"):
            validate_artifact(site, source)

    def test_workflow_keeps_gate_after_transforms_and_before_upload_with_sparse_dependencies(self):
        workflow = (Path(__file__).resolve().parents[1] / ".github/workflows/deploy-pages.yml").read_text(encoding="utf-8")
        self.assertLess(workflow.index('run: python scripts/optimize_static_site.py'),
                        workflow.index('run: python -B scripts/validate_stz_site_artifact.py'))
        self.assertLess(workflow.index('run: python -B scripts/validate_stz_site_artifact.py'),
                        workflow.index('uses: actions/upload-pages-artifact'))
        for module in ('scripts/validate_stz_site_artifact.py', 'scripts/santa_tereza_hand_field_contract.py',
                       'codigo_python/02_mdt_hand_mancha/dividir_contornos_por_nivel.py'):
            self.assertIn('            ' + module, workflow)

    def test_stale_cache_version_is_rejected(self):
        source, site = self.fixture()
        page = site / REQUIRED_PAGES[0]
        html = page.read_text(encoding="utf-8")
        page.write_text(re.sub(r'(site_accessibility\.js\?v=)[a-f0-9]{16}', r'\g<1>0000000000000000', html), encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "versão de cache"):
            validate_artifact(site, source)

    def test_cli_runs_with_only_its_explicit_sparse_modules_without_pythonpath(self):
        source, site = self.fixture()
        repository = Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory(prefix="stz-gate-sparse-") as folder:
            runtime = Path(folder)
            for name in ('scripts/validate_stz_site_artifact.py', 'scripts/santa_tereza_hand_field_contract.py',
                         'codigo_python/02_mdt_hand_mancha/dividir_contornos_por_nivel.py'):
                target = runtime / name; target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(repository / name, target)
            env = dict(os.environ); env.pop('PYTHONPATH', None)
            result = subprocess.run([sys.executable, '-X', 'utf8', '-B', 'scripts/validate_stz_site_artifact.py',
                                     '--source-dir', str(source), '--site-dir', str(site)], cwd=runtime,
                                    env=env, capture_output=True, text=True, encoding='utf-8', timeout=30)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            self.assertEqual(json.loads(result.stdout)['levels'], 250)

    def test_real_meeting_guard_runs_before_fetch_and_rejects_disabled_guard(self):
        source = (Path(__file__).resolve().parents[1] / 'pontos_encontro.html').read_text(encoding='utf-8')
        scripts = [(attrs, 'inline', code) for attrs, code in Page(source).scripts if not attrs.get('src')]
        validate_meeting_hand_guard(scripts)
        changed = [(attrs, kind, re.sub(r"const STZ_HAND_BLOCKED=[^;]+;", 'const STZ_HAND_BLOCKED=false;', code))
                   for attrs, kind, code in scripts]
        with self.assertRaisesRegex(ValueError, 'bloquear antes de fetch'):
            validate_meeting_hand_guard(changed)


if __name__ == "__main__":
    unittest.main()
