#!/usr/bin/env python3
"""Empacota BP e RP no arquivo Vida_na_Cidade.mcaddon (um .zip com as duas pastas)."""
import zipfile
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
destino = RAIZ / "Vida_na_Cidade.mcaddon"
with zipfile.ZipFile(destino, "w", zipfile.ZIP_DEFLATED) as z:
    for pasta, nome in (("BP", "Vida_na_Cidade_BP"), ("RP", "Vida_na_Cidade_RP")):
        for f in sorted((RAIZ / pasta).rglob("*")):
            if f.is_file():
                z.write(f, f"{nome}/{f.relative_to(RAIZ / pasta)}")
print(destino, round(destino.stat().st_size / 1024), "KB")
