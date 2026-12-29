#!/usr/bin/env python3
"""Robô dos modelos em sombra: roda no GitHub Actions do repositório público.

O código e os modelos ficam no repositório científico, que é privado. A rodada
usa duas pastas separadas:
  ciencia/  cópia do repositório científico, onde os modelos rodam;
  .         este repositório, que recebe somente as previsões e os históricos.
Só sai daqui o que casar com PUBLICAVEL. Modelo, contrato e código nunca saem.

Uso: python -B scripts/robo_sombra.py {cidades,santa-tereza} --ciencia ciencia [--sem-publicar]
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GERADOR = "codigo_python/01_previsao_ao_vivo/gerar_previsao_sombra_mucum.py"
# Santa Tereza e Linha José Júlio leem a chuva por sub-bacia que Muçum grava: a ordem importa.
CIDADES = [
    ("mucum", 1200, "assets/data/mucum_v4t/contrato_16h.json"),
    ("santa_tereza", 600, "assets/data/stz_v4t/contrato_16h.json"),
    ("linha_jose_julio", 600, None),
    ("encantado", 600, None),
]
STZ = ("n5", "usuario", "v11")
HIST_STZ = "assets/data/stz_shadow_history"
ARQ_STZ = "assets/data/stz_shadow_archive"
PUBLICAVEL = re.compile(
    r"previsao_sombra_(?:mucum|santa_tereza|linha_jose_julio|encantado)(?:_recente)?\.json"
    r"|historico_previsao_sombra_(?:mucum|santa_tereza|linha_jose_julio|encantado)\.jsonl"
    r"|previsao_sombra_stz_(?:n5|usuario|v11)\.json"
    r"|assets/data/stz_shadow_history/(?:n5|usuario|v11)/\d{4}-\d\d-\d\d\.json"
    r"|assets/data/stz_shadow_archive/\d{4}-\d\d-\d\d/(?:index\.json|(?:n5|usuario|v11)_[\w-]+\.json\.gz)")
# O que uma rodada deixa para a próxima e não é publicado.
ESTADO = ["estado_chuva_subbacias_*.csv", "cache_chuva_postos_*.local.json",
          "sombra16h_*_historico.jsonl", "historico_previsao_sombra_*.jsonl"]
# Observações que outros robôs mantêm atualizadas aqui; no repositório científico estão paradas.
OBSERVADOS = ["assets/data/mucum_niveis_observados_cache.json", "assets/data/chuvas_horarias.csv"]


def ler_jsonl(caminho: Path) -> dict:
    if not caminho.exists():
        return {}
    linhas = (json.loads(x) for x in caminho.read_text(encoding="utf-8").splitlines() if x.strip())
    return {(r["modelo"], r["hora_modelo"]): r for r in linhas}


def unir_historico(destino: Path, *fontes: Path) -> int:
    """União dos históricos: nenhuma emissão some; a conferida vence a ainda sem observação."""
    junto: dict = {}
    for fonte in fontes:
        for chave, r in ler_jsonl(fonte).items():
            if chave not in junto or (junto[chave].get("observado_cm") is None and r.get("observado_cm") is not None):
                junto[chave] = r
    if junto:
        destino.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in
                                   sorted(junto.values(), key=lambda r: (r["hora_modelo"], r["modelo"]))), encoding="utf-8")
    return len(junto)


def ultima_hora(csv: Path) -> str:
    """Última hora gravada no estado da chuva ('' se não houver)."""
    try:
        return csv.read_text(encoding="utf-8").rstrip().rsplit("\n", 1)[-1].split(";", 1)[0]
    except OSError:
        return ""


def restaurar_estado(ciencia: Path, estado: Path) -> None:
    for padrao in ESTADO:
        for origem in sorted(estado.glob(padrao)):
            destino = ciencia / origem.name
            if origem.suffix == ".jsonl":
                unir_historico(destino, origem, destino)
            elif origem.suffix != ".csv" or ultima_hora(origem) > ultima_hora(destino):
                shutil.copy2(origem, destino)


def guardar_estado(ciencia: Path, estado: Path) -> None:
    estado.mkdir(parents=True, exist_ok=True)
    for padrao in ESTADO:
        for origem in ciencia.glob(padrao):
            shutil.copy2(origem, estado / origem.name)


def rodar(ciencia: Path, limite: int, *args: str) -> bool:
    print("---", " ".join(args), flush=True)
    # O código científico não precisa das credenciais do GitHub.
    ambiente = {k: v for k, v in os.environ.items() if not re.search("TOKEN|SECRET|CHAVE", k)}
    try:
        codigo = subprocess.run([sys.executable, "-u", "-B", *args], cwd=ciencia, timeout=limite, env=ambiente).returncode
    except subprocess.TimeoutExpired:
        codigo = f"passou de {limite} s"
    if codigo:
        print(f"::warning::{' '.join(args)[-90:]} não concluiu ({codigo})")
    return not codigo


def git(*args: str, check: bool = True) -> subprocess.CompletedProcess:
    return subprocess.run(["git", *args], cwd=ROOT, check=check, capture_output=True, text=True)


def conferir(saidas: dict[str, bytes]) -> None:
    for caminho in saidas:
        if not PUBLICAVEL.fullmatch(caminho):
            raise ValueError("arquivo fora da lista do que pode ser publicado: " + caminho)


def publicar(saidas: dict[str, bytes], assunto: str) -> bool:
    """Regrava as saídas sobre a versão mais nova da main. Exige máquina descartável."""
    conferir(saidas)
    for tentativa in range(1, 7):
        git("fetch", "--depth=1", "origin", "main")
        git("reset", "--hard", "FETCH_HEAD")
        for caminho, corpo in saidas.items():
            alvo = ROOT / caminho
            alvo.parent.mkdir(parents=True, exist_ok=True)
            alvo.write_bytes(corpo)
        git("add", "--", *saidas)
        prontos = git("diff", "--cached", "--name-only").stdout.split()
        conferir(dict.fromkeys(prontos, b""))
        if not prontos:
            print(f"{assunto}: nada mudou.")
            return True
        git("commit", "-m", f"bot: atualiza modelos em sombra - {assunto} [skip ci]")
        envio = git("push", "origin", "HEAD:refs/heads/main", check=False)
        if envio.returncode == 0:
            print(f"Publicado: {assunto} ({len(prontos)} arquivos).")
            return True
        print(f"Envio recusado ({tentativa}/6): {envio.stderr.strip()[-200:]}")
        time.sleep(tentativa * 2)
    print(f"::error::{assunto}: não consegui gravar depois de 6 tentativas.")
    return False


def rodada_cidades(ciencia: Path, estado: Path, enviar: bool) -> list[str]:
    restaurar_estado(ciencia, estado)
    for cidade, *_ in CIDADES:
        nome = f"historico_previsao_sombra_{cidade}.jsonl"
        unir_historico(ciencia / nome, ROOT / nome, ciencia / nome)
    falhas = []
    for cidade, limite, extra in CIDADES:
        saida = ciencia / f"previsao_sombra_{cidade}.json"
        antes = saida.read_bytes() if saida.exists() else b""
        args = [GERADOR, "--contrato", f"assets/data/{cidade}_modelos_sombra.json"]
        if extra:
            args += ["--acompanhar", extra]
        ok = rodar(ciencia, limite, *args)
        if not ok or saida.read_bytes() == antes:
            falhas.append(cidade)
            continue
        guardar_estado(ciencia, estado)
        nomes = [f"previsao_sombra_{cidade}.json", f"previsao_sombra_{cidade}_recente.json",
                 f"historico_previsao_sombra_{cidade}.jsonl"]
        saidas = {n: (ciencia / n).read_bytes() for n in nomes}
        conferir(saidas)
        resumo(cidade, json.loads(saidas[nomes[0]]))
        if enviar and not publicar(saidas, cidade):
            falhas.append(cidade)
    return falhas


def resumo(cidade: str, dado: dict) -> None:
    print(f"[{cidade}] gerado em {dado['gerado_em']}; alertas: {dado.get('alerta_dados')}")
    for horizonte, h in dado["horizontes"].items():
        n = sum(x.get("nivel_previsto_cm") is not None for x in h["niveis"])
        p = h["previsao"] or {}
        print(f"  {horizonte}: {n} de {len(h['niveis'])} saídas; principal {p.get('nivel_previsto_cm')} cm para {p.get('hora_alvo')}")


REFAZ_INDICE = """
import json
from previne.robo import stz_shadow_common as C, stz_shadow_storage as S
partes = [json.loads(p.read_text(encoding='utf-8')) for p in sorted(S.ARCHIVE.glob('*/index.json'))]
S.write_archive_index(S.ARCHIVE, [a for p in partes for a in p['arquivos']], C.stamp(C.R.agora_brt()))
"""


def rodada_santa_tereza(ciencia: Path, estado: Path, enviar: bool) -> list[str]:
    # O histórico publicado é o mais novo: ele entra por cima da cópia do repositório científico.
    shutil.copytree(ROOT / HIST_STZ, ciencia / HIST_STZ, dirs_exist_ok=True)
    for indice in (ROOT / ARQ_STZ).glob("*/index.json"):
        destino = ciencia / ARQ_STZ / indice.parent.name / "index.json"
        destino.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(indice, destino)
    pastas = (ciencia / HIST_STZ, ciencia / ARQ_STZ)
    if not rodar(ciencia, 120, "-c", REFAZ_INDICE):
        return ["índice do arquivo de Santa Tereza"]
    antes = {p: p.read_bytes() for pasta in pastas for p in pasta.rglob("*") if p.is_file()}
    # Uma família que falha não impede as outras; o próprio executor preserva o histórico de cada uma.
    falhas = [] if rodar(ciencia, 600, "-m", "previne.robo.executar_sombra_stz") else ["Santa Tereza (N5, V11 ou arquiteturas)"]
    saidas = {}
    for nome in (f"previsao_sombra_stz_{x}.json" for x in STZ):
        if (ciencia / nome).exists() and (ciencia / nome).read_bytes() != (ROOT / nome).read_bytes():
            saidas[nome] = (ciencia / nome).read_bytes()
    for pasta in pastas:
        for p in pasta.rglob("*"):
            nome = p.relative_to(ciencia).as_posix()
            if p.is_file() and antes.get(p) != p.read_bytes() and nome != ARQ_STZ + "/index.json":
                saidas[nome] = p.read_bytes()
    if not any(n.startswith("previsao_sombra_stz_") for n in saidas):
        return falhas or ["Santa Tereza sem saída nova"]
    conferir(saidas)
    for nome in saidas:
        if nome.startswith("previsao_"):
            d = json.loads(saidas[nome])
            modelos = d.get("modelos") or [d["previsao"]]
            print(f"[{nome}] {d['gerado_em']}: {sum(bool(m.get('disponivel')) for m in modelos)} de {len(modelos)} modelos com previsão")
    if enviar and not publicar(saidas, "Santa Tereza N5, V11 e arquiteturas"):
        falhas.append("publicação")
    return falhas


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("grupo", choices=("cidades", "santa-tereza"))
    parser.add_argument("--ciencia", type=Path, required=True)
    parser.add_argument("--estado", type=Path, default=Path("estado"))
    parser.add_argument("--sem-publicar", action="store_true")
    args = parser.parse_args(argv)
    if not args.sem_publicar and os.environ.get("GITHUB_ACTIONS") != "true":
        parser.error("a publicação só roda no GitHub Actions; use --sem-publicar")
    ciencia, estado = args.ciencia.resolve(), args.estado.resolve()
    if not (ciencia / "previne/robo").is_dir() and not (ciencia / GERADOR).is_file():
        parser.error("cópia do repositório científico não encontrada")
    for nome in OBSERVADOS:
        if (ROOT / nome).exists() and (ciencia / nome).parent.is_dir():
            shutil.copy2(ROOT / nome, ciencia / nome)
    rodada = rodada_cidades if args.grupo == "cidades" else rodada_santa_tereza
    falhas = rodada(ciencia, estado, not args.sem_publicar)
    if falhas:
        print("::error::Sem previsão nova nesta rodada: " + ", ".join(falhas))
    return int(bool(falhas))


if __name__ == "__main__":
    raise SystemExit(main())
