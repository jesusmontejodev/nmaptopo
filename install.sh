#!/bin/sh
# Instala nmaptopo como comandos nativos (como msfconsole): nmaptopo, nmaptopo-web, nmaptopo-editor.
#   ./install.sh                 instala en ~/.local (sin sudo)
#   ./install.sh --system        instala en /usr/local (pide sudo)
#   ./install.sh --prefix DIR    instala en DIR/bin y DIR/share/nmaptopo
#   ./install.sh --link          no copia: los comandos apuntan a esta carpeta (modo desarrollo)
#   ./install.sh --sin-web       solo la CLI (sin Flask/Python)
#   ./install.sh --rust | --node elige el motor: binario nativo en Rust (por defecto si hay cargo) o la CLI en Node
set -eu

NOMBRE=nmaptopo
AQUI=$(cd "$(dirname "$0")" && pwd)
PREFIX="$HOME/.local"; ENLACE=0; WEB=1; MOTOR=auto

uso() { sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'; }
while [ $# -gt 0 ]; do
  case "$1" in
    --system) PREFIX=/usr/local ;;
    --prefix) [ $# -ge 2 ] || { echo "Falta el directorio de --prefix" >&2; exit 1; }; PREFIX=$2; shift ;;
    --link) ENLACE=1 ;;
    --sin-web) WEB=0 ;;
    --rust) MOTOR=rust ;;
    --node) MOTOR=node ;;
    -h|--help) uso; exit 0 ;;
    *) echo "Opción desconocida: $1" >&2; uso >&2; exit 1 ;;
  esac
  shift
done

BIN="$PREFIX/bin"
if [ "$ENLACE" -eq 1 ]; then DIR=$AQUI; else DIR="$PREFIX/share/$NOMBRE"; fi
CONFIG="${XDG_CONFIG_HOME:-$HOME/.config}/$NOMBRE"

# --- requisitos --------------------------------------------------------------
falta() { echo "✗ $1" >&2; exit 1; }
[ -x "$HOME/.cargo/bin/cargo" ] && PATH="$HOME/.cargo/bin:$PATH"
if [ "$MOTOR" = auto ]; then
  if command -v cargo >/dev/null 2>&1; then MOTOR=rust; else MOTOR=node; fi
fi
if [ "$MOTOR" = rust ]; then
  command -v cargo >/dev/null 2>&1 || falta "Para el motor Rust necesitas cargo (https://rustup.rs). O usa --node"
  command -v cc >/dev/null 2>&1 || falta "Falta un enlazador C (sudo apt install build-essential)"
else
  command -v node >/dev/null 2>&1 || falta "Para el motor Node necesitas Node.js >= 18 (https://nodejs.org). O instala Rust y usa --rust"
  command -v npm  >/dev/null 2>&1 || falta "Necesitas npm"
  [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 18 ] || falta "Node.js demasiado antiguo: $(node -v) (se necesita >= 18)"
fi
command -v nmap >/dev/null 2>&1 || echo "! nmap no está instalado: podrás dibujar XML y la demo, pero no escanear (sudo apt install nmap)"
if [ "$WEB" -eq 1 ] && ! python3 -c 'import venv' >/dev/null 2>&1; then
  echo "! python3 / venv no disponibles: se instala sin la interfaz web (sudo apt install python3-venv)"; WEB=0
fi
echo "→ motor: $MOTOR"

# --- permisos: usa sudo solo si hace falta -----------------------------------
SUDO=""
if ! mkdir -p "$BIN" "$DIR" 2>/dev/null || [ ! -w "$BIN" ] || [ ! -w "$DIR" ]; then
  command -v sudo >/dev/null 2>&1 || falta "No puedo escribir en $PREFIX y no hay sudo (prueba --prefix \$HOME/.local)"
  SUDO=sudo; echo "→ se usará sudo para escribir en $PREFIX"
  $SUDO mkdir -p "$BIN" "$DIR"
fi

echo "→ instalando en $DIR"
if [ "$ENLACE" -eq 0 ]; then
  tar -C "$AQUI" --exclude=./.venv --exclude=./.git --exclude=./.env --exclude=node_modules \
      --exclude=__pycache__ --exclude=./rust/target --exclude='./scans/*' --exclude='*.xml.bak' -cf - . | $SUDO tar -C "$DIR" -xf -
fi

if [ "$MOTOR" = rust ]; then
  echo "→ compilando el binario nativo (cargo build --release)"
  ( cd "$AQUI/rust" && cargo build --release --quiet )
  BINARIO="$AQUI/rust/target/release/nmaptopo"
  [ -x "$BINARIO" ] || falta "La compilación no generó $BINARIO"
else
  echo "→ dependencias de la CLI (npm)"
  ( cd "$DIR/cli" && $SUDO npm install --omit=dev --no-audit --no-fund --loglevel=error )
fi

if [ "$WEB" -eq 1 ]; then
  echo "→ entorno Python para la interfaz web (Flask)"
  $SUDO python3 -m venv "$DIR/.venv"
  $SUDO "$DIR/.venv/bin/pip" install -q -r "$DIR/requirements.txt"
fi

# --- comandos ----------------------------------------------------------------
escribe() {   # escribe NOMBRE <<contenido  (con permisos de ejecución)
  tmp=$(mktemp); cat > "$tmp"; chmod 755 "$tmp"; $SUDO cp "$tmp" "$BIN/$1"; rm -f "$tmp"
}
if [ "$MOTOR" = rust ]; then
  if [ "$ENLACE" -eq 1 ]; then $SUDO ln -sf "$BINARIO" "$BIN/nmaptopo"; else $SUDO install -m 755 "$BINARIO" "$BIN/nmaptopo"; fi
else
escribe nmaptopo <<SH
#!/bin/sh
# Generado por install.sh
exec node "$DIR/cli/bin/nmaptopo.js" "\$@"
SH
fi
escribe nmaptopo-editor <<SH
#!/bin/sh
# Abre el editor de sprites (HTML estático) en el navegador
f="$DIR/static/editor.html"
if command -v xdg-open >/dev/null 2>&1; then exec xdg-open "\$f"; elif command -v open >/dev/null 2>&1; then exec open "\$f"; else echo "\$f"; fi
SH
if [ "$WEB" -eq 1 ]; then
escribe nmaptopo-web <<SH
#!/bin/sh
# Interfaz web (http://127.0.0.1:5050). Configuración y token en $CONFIG/.env
exec "$DIR/.venv/bin/python" "$DIR/app.py" "\$@"
SH
  mkdir -p "$CONFIG"
  [ -f "$CONFIG/.env" ] || { cp "$DIR/.env.example" "$CONFIG/.env" && chmod 600 "$CONFIG/.env"; echo "→ configuración creada: $CONFIG/.env (pon ahí tu OPENAI_API_KEY)"; }
fi

echo
echo "✓ Instalado. Comandos:"
echo "    nmaptopo demo -a              demo en vivo"
echo "    nmaptopo scan <red> -a        escaneo real, dibujado en vivo
    nmaptopo -Pn -sV <host> --topology   como nmap, con tus banderas"
echo "    nmaptopo sim                  simulación visual de ataque"
[ "$WEB" -eq 1 ] && echo "    nmaptopo-web                  interfaz web"
echo "    nmaptopo-editor               editor de sprites"
case ":$PATH:" in *":$BIN:"*) ;; *)
  echo; echo "! $BIN no está en tu PATH. Añádelo, por ejemplo:"
  echo "    echo 'export PATH=\"$BIN:\$PATH\"' >> ~/.bashrc && . ~/.bashrc" ;;
esac
echo "Desinstalar: ./uninstall.sh$([ "$PREFIX" != "$HOME/.local" ] && echo " --prefix $PREFIX")$([ "$ENLACE" -eq 1 ] && echo " --link")"
