#!/usr/bin/env python3
"""Robô reserva: chuva observada, mapa de estações e meteorologia.

O computador do projeto publica estes dados a cada poucos minutos. Este robô
só trabalha quando eles ficam velhos (computador desligado, por exemplo) e
desiste se o computador voltar no meio da rodada. Assim os dois nunca disputam.

Uso: python -B scripts/robo_reserva_bacia.py [--limite 45] [--forcar] [--sem-publicar]
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DADOS = "assets/data/"
CSV = DADOS + "chuvas_horarias.csv"
META = CSV + ".provenance.json"
# grupo: arquivo que traz a hora da rodada, saídas publicadas juntas e comandos (obrigatório?, comando)
GRUPOS = {
    "mapa de estações e chuva": {
        "relogio": DADOS + "basin_station_forecast_latest.json",
        "saidas": [CSV, META, DADOS + "basin_station_forecast_latest.json",
                   DADOS + "basin_station_status_latest.json"],
        "comandos": [(False, "codigo_python/10_chuvas/baixar_chuvas_horarias.py"),
                     (True, "scripts/build_basin_station_forecast.py")],
    },
    "meteorologia de Muçum": {
        "relogio": DADOS + "research_weather_mucum_latest.json",
        "saidas": [DADOS + "research_weather_mucum_latest.json"],
        "comandos": [(True, "scripts/build_mucum_weather_feed.py")],
    },
    "meteorologia de Santa Tereza": {
        "relogio": DADOS + "research_weather_santa_tereza_latest.json",
        "saidas": [DADOS + "research_weather_santa_tereza_latest.json"],
        "comandos": [(True, "scripts/build_santa_weather_feed.py")],
    },
}


def idade_min(root: Path, relogio: str, agora: datetime | None = None) -> float:
    """Minutos desde a última rodada publicada; infinito se não der para ler."""
    try:
        texto = json.loads((root / relogio).read_text(encoding="utf-8"))["generated_at_utc"]
        hora = datetime.fromisoformat(texto.replace("Z", "+00:00"))
        if hora.tzinfo is None:
            hora = hora.replace(tzinfo=timezone.utc)
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return float("inf")
    return ((agora or datetime.now(timezone.utc)) - hora).total_seconds() / 60


def par_da_chuva_integro(root: Path) -> bool:
    """A planilha de chuva e a origem de cada valor precisam ser da mesma rodada."""
    try:
        esperado = json.loads((root / META).read_text(encoding="utf-8"))["csv_sha256"]
        return hashlib.sha256((root / CSV).read_bytes()).hexdigest() == esperado
    except (OSError, ValueError, KeyError, TypeError):
        return False


def estacoes(root: Path) -> int:
    try:
        return len(json.loads((root / GRUPOS["mapa de estações e chuva"]["relogio"])
                              .read_text(encoding="utf-8"))["stations"])
    except (OSError, ValueError, KeyError, TypeError):
        return 0


def git(root: Path, *args: str, check: bool = True) -> subprocess.CompletedProcess:
    return subprocess.run(["git", *args], cwd=root, check=check, capture_output=True, text=True)


def coletar(root: Path, grupo: dict) -> str | None:
    """Roda os comandos do grupo. Devolve o motivo se a rodada não puder ser publicada."""
    antes = estacoes(root)
    for obrigatorio, script in grupo["comandos"]:
        print(f"--- {script}", flush=True)
        try:
            codigo = subprocess.run([sys.executable, "-B", script], cwd=root, timeout=480).returncode
        except subprocess.TimeoutExpired:
            codigo = "tempo esgotado"
        if codigo and obrigatorio:
            return f"{script} não concluiu ({codigo})"
    if idade_min(root, grupo["relogio"]) > 15:
        return "a rodada não gerou dado novo"
    if CSV in grupo["saidas"]:
        if not par_da_chuva_integro(root):
            return "a planilha de chuva não confere com o registro de origem"
        if estacoes(root) < 0.8 * antes:
            return f"só {estacoes(root)} estações, antes eram {antes}"
    return None


def publicar(root: Path, prontos: dict[str, dict[str, bytes]], limite: float, forcar: bool) -> bool:
    """Grava só os grupos que ainda estão velhos no repositório. Exige máquina descartável."""
    for tentativa in range(1, 6):
        git(root, "fetch", "--depth=1", "origin", "main")
        git(root, "reset", "--hard", "FETCH_HEAD")
        nomes = []
        for nome, arquivos in prontos.items():
            if not forcar and idade_min(root, GRUPOS[nome]["relogio"]) <= limite:
                print(f"{nome}: o computador voltou a publicar; fica o dado dele.")
                continue
            for caminho, corpo in arquivos.items():
                (root / caminho).write_bytes(corpo)
            git(root, "add", "--", *arquivos)
            nomes.append(nome)
        if not nomes or git(root, "diff", "--cached", "--quiet", check=False).returncode == 0:
            print("Nada a publicar.")
            return True
        git(root, "commit", "-m", "bot reserva: atualiza " + ", ".join(nomes) + " [skip ci]")
        envio = git(root, "push", "origin", "HEAD:refs/heads/main", check=False)
        if envio.returncode == 0:
            print("Publicado: " + ", ".join(nomes))
            return True
        print(f"Envio recusado (tentativa {tentativa}/5): {envio.stderr.strip()[-300:]}")
        time.sleep(tentativa * 2)
    return False


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--limite", type=float, default=45, help="idade, em minutos, a partir da qual o robô assume")
    parser.add_argument("--forcar", action="store_true", help="coleta mesmo com dados novos")
    parser.add_argument("--sem-publicar", action="store_true")
    args = parser.parse_args()
    if not args.sem_publicar and os.environ.get("GITHUB_ACTIONS") != "true":
        parser.error("a publicação só roda no GitHub Actions; use --sem-publicar")

    prontos, problemas, muito_velho = {}, [], False
    for nome, grupo in GRUPOS.items():
        idade = idade_min(ROOT, grupo["relogio"])
        if not args.forcar and idade <= args.limite:
            print(f"{nome}: dado de {idade:.0f} min atrás; nada a fazer.")
            continue
        print(f"{nome}: dado de {idade:.0f} min atrás; coletando.", flush=True)
        motivo = coletar(ROOT, grupo)
        if motivo:
            problemas.append(nome)
            muito_velho |= idade > 360
            print(f"::warning::{nome}: {motivo}. O dado anterior foi mantido.")
        else:
            prontos[nome] = {c: (ROOT / c).read_bytes() for c in grupo["saidas"]}
    if prontos and not args.sem_publicar and not publicar(ROOT, prontos, args.limite, args.forcar):
        print("::error::Não consegui gravar os dados depois de 5 tentativas.")
        return 1
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as saida:
            saida.write(f"parado={'sim' if muito_velho else 'nao'}\n")
    print(f"Coletados: {len(prontos)}. Com problema: {len(problemas)}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
