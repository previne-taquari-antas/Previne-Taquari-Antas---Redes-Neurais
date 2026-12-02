#!/bin/bash
# Reprodutibilidade: como dados/imerg_early_zonas_p30_v5.csv foi gerado (Early, meias-horas, zonas BHO6 da v5).
cd "$(dirname "$0")"
IGARSS_ZONAS=../../pesquisas/igarss2027/dados/zonas_v5.geojson python3 baixar_imerg.py --produto early --passo 30 --sufixo _p30_v5 "$@"
