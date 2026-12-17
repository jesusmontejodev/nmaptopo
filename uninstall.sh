#!/bin/sh
# Desinstala los comandos de nmaptopo (acepta las mismas opciones --system / --prefix / --link que install.sh).
# No borra tu configuración (~/.config/nmaptopo) ni los XML que hayas guardado.
set -eu
NOMBRE=nmaptopo; PREFIX="$HOME/.local"; ENLACE=0
while [ $# -gt 0 ]; do
  case "$1" in
    --system) PREFIX=/usr/local ;;
    --prefix) PREFIX=$2; shift ;;
    --link) ENLACE=1 ;;
    -h|--help) sed -n '2,3p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Opción desconocida: $1" >&2; exit 1 ;;
  esac
  shift
done
BIN="$PREFIX/bin"; DIR="$PREFIX/share/$NOMBRE"
SUDO=""; [ -w "$BIN" ] || SUDO=sudo
for c in nmaptopo nmaptopo-web nmaptopo-editor; do [ -e "$BIN/$c" ] && { $SUDO rm -f "$BIN/$c"; echo "✓ quitado $BIN/$c"; }; done
if [ "$ENLACE" -eq 0 ] && [ -d "$DIR" ]; then $SUDO rm -rf "$DIR"; echo "✓ quitado $DIR"; fi
echo "Listo. Tu configuración sigue en ${XDG_CONFIG_HOME:-$HOME/.config}/$NOMBRE (bórrala a mano si quieres)."
