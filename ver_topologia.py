#!/usr/bin/env python3
"""Lanza las vistas de terminal de nmaptopo desde cualquier terminal (necesita node).

    python3 ver_topologia.py              # escena Game Boy
    python3 ver_topologia.py pixel        # PC -> router -> servidor en pixel art verde
    python3 ver_topologia.py demo         # topología de ejemplo en pixel art gris, en vivo
    python3 ver_topologia.py xml FICHERO  # dibuja un XML de nmap
"""
import shutil
import subprocess
import sys
from pathlib import Path

CLI = Path(__file__).resolve().parent / "cli"
if not shutil.which("node"):
    sys.exit("Necesitas node instalado (https://nodejs.org)")

args = sys.argv[1:]
if not args or args[0].startswith("-"):
    args = ["gameboy", *args]
modo, *resto = args
if modo == "gameboy":
    cmd = ["node", str(CLI / "examples" / "gameboy.mjs"), *resto]
elif modo == "pixel":
    cmd = ["node", str(CLI / "examples" / "pc-router-server.mjs"), *resto]
elif modo == "demo":
    cmd = ["node", str(CLI / "bin" / "nmaptopo.js"), "demo", "-a", *resto]
elif modo == "xml" and resto:
    cmd = ["node", str(CLI / "bin" / "nmaptopo.js"), resto[0], "-a", *resto[1:]]
else:
    sys.exit(__doc__)
sys.exit(subprocess.call(cmd))
