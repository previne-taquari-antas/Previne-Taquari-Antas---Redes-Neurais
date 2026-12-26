#!/usr/bin/env python3
"""Testes offline do catalogo de cheias (dados sinteticos).

Roda com:  python -B scripts/historico_bacia/test_catalogo_cheias.py
"""
import json
import sys
import tempfile
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import catalogo_cheias as C  # noqa: E402

DIAS = pd.date_range("2020-01-01", "2020-12-31", freq="D")
EVENTOS = {"2020-03-10": [60, 70, 50], "2020-06-01": [40, 40, 30], "2020-09-01": [90, 100, 80],
           "2020-12-27": [80, 90, 70]}   # o ultimo nao tem janela de resposta completa


def montar(base: Path, era5_areas=(100, 300), cota_fim="2020-12-28"):
    chuva = pd.Series(0.0, index=DIAS)
    for k, v in EVENTOS.items():
        chuva.loc[pd.Timestamp(k):pd.Timestamp(k) + pd.Timedelta(days=2)] = v
    (base / "ana_diario/chuva").mkdir(parents=True)
    (base / "ana_diario/cota").mkdir(parents=True)
    (base / "era5land").mkdir()
    rng = np.random.default_rng(0)
    for j in range(6):
        pd.DataFrame({"data": DIAS.date, "chuva_mm": chuva.values + rng.uniform(0, 1, len(DIAS)),
                      "consistencia": 2}).to_csv(base / f"ana_diario/chuva/28500{j:02d}.csv.gz", index=False)
    # posto esparso: 3 leituras de 40 mm separadas por semanas (nao pode virar episodio)
    for j in range(6, 12):
        pd.DataFrame({"data": ["2020-07-01", "2020-07-20", "2020-08-10"], "chuva_mm": [40, 40, 40],
                      "consistencia": 1}).to_csv(base / f"ana_diario/chuva/28500{j:02d}.csv.gz", index=False)
    cota = pd.Series(300.0, index=DIAS)
    for k, pico in [("2020-03-12", 1600), ("2020-06-03", 800), ("2020-09-03", 2200)]:
        i = DIAS.get_loc(pd.Timestamp(k))
        cota.iloc[i - 1:i + 3] = [pico * 0.6, pico, pico * 0.8, pico * 0.5]
    cota = cota.loc[:cota_fim]
    pd.DataFrame({"data": cota.index.date, "cota_cm": cota.values, "consistencia": 1}) \
        .to_csv(base / "ana_diario/cota/86472600.csv.gz", index=False)
    man = {"series": {}}
    for n, area in enumerate(era5_areas):
        pd.DataFrame({"data": DIAS.date, "chuva_mm": chuva.values * 0.8, "umid_0_7": 0.3, "umid_7_28": 0.32,
                      "umid_28_100": 0.35}).to_csv(base / f"era5land/SB_{n:02d}.csv.gz", index=False)
        man["series"][f"era5land/SB_{n:02d}"] = {"area_km2": area}
    (base / "manifesto_latest.json").write_text(json.dumps(man))


def test_rotulos_e_negativos():
    with tempfile.TemporaryDirectory() as t:
        b = Path(t)
        montar(b)
        C.main(["--base", str(b)])
        ep = pd.read_csv(b / "episodios_chuva.csv")
        ana = ep[ep.fonte_chuva == "ANA postos"].set_index("inicio")
        assert list(ana.index) == ["2020-03-10", "2020-06-01", "2020-09-01", "2020-12-27"], list(ana.index)
        assert ana.loc["2020-03-10", "cheia_86472600_1500"] == 1
        assert ana.loc["2020-06-01", "cheia_86472600_1000"] == 0          # negativo verdadeiro
        assert ana.loc["2020-09-01", "cheia_86472600_1500"] == 1
        assert np.isnan(ana.loc["2020-12-27", "cheia_86472600_1000"])     # janela incompleta -> vazio
        # ERA5 com 2 sub-bacias pequenas nao cobre 80% da bacia -> sem episodios ERA5
        assert (ep.fonte_chuva == "ERA5-Land").sum() == 0
        cat = pd.read_csv(b / "catalogo_cheias.csv")
        assert len(cat[cat.limiar_cm == 1500]) == 2


def test_janelas_por_calendario():
    s = pd.Series([40.0, 40.0, 40.0], index=pd.to_datetime(["2020-07-01", "2020-07-20", "2020-08-10"]))
    assert C.episodios(s, {}, pd.DataFrame(), "x").empty                  # lacunas nao somam


def test_antecedente_no_inicio_da_serie_fica_vazio():
    s = pd.Series(0.0, index=pd.date_range("2020-01-01", "2020-02-28", freq="D"))
    s.loc["2020-01-10":"2020-01-12"] = [40.0, 40.0, 40.0]
    ep = C.episodios(s, {}, pd.DataFrame(), "x")
    assert len(ep) == 1 and np.isnan(ep.loc[0, "ante_5_35d_mm"]), ep   # so 5 dos 31 dias existem


def test_era5_cobertura_total():
    with tempfile.TemporaryDirectory() as t:
        b = Path(t)
        gj = json.loads(C.SUBBACIAS_GEOJSON.read_text(encoding="utf-8"))
        total = sum(f["properties"]["area_km2"] for f in gj["features"])
        montar(b, era5_areas=(0.9 * total,))
        assert C.era5_bacia(b)["era5_chuva_mm"].notna().all()             # 90% da area -> vale


def test_csv_vazio_regravado():
    with tempfile.TemporaryDirectory() as t:
        b = Path(t)
        montar(b)
        C.main(["--base", str(b)])
        for p in (b / "ana_diario/chuva").glob("*.csv.gz"):
            p.unlink()
        for p in (b / "era5land").glob("*.csv.gz"):
            p.unlink()
        C.main(["--base", str(b)])
        assert pd.read_csv(b / "episodios_chuva.csv").empty               # arquivo velho nao sobrevive


if __name__ == "__main__":
    for nome, f in list(globals().items()):
        if nome.startswith("test_"):
            f()
            print("ok", nome)
