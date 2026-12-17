# Topología nmap

Escanea con nmap y dibuja la red con % de probabilidad de fallo. Dos formas de usarlo:

- **Terminal** (`nmaptopo`): topología en pixel art, en vivo mientras escanea, con simulación visual de ataque. Binario **nativo en Rust** (sin Node ni Python); también existe una versión en Node con los mismos comandos.
- **Web** (`nmaptopo-web`): grafo en el navegador y un asistente (OpenAI).

Solo escanea redes que sean tuyas o con autorización.

## Instalar

Para el binario nativo (recomendado) necesitas [Rust](https://rustup.rs) (`cargo`) y un enlazador C (`build-essential`).
Sin Rust, el instalador usa la CLI en Node (Node.js ≥ 18). Para escanear, `nmap`. Para la web, Python 3 con `venv`.

    ./install.sh              # en ~/.local (sin sudo); usa Rust si hay cargo, si no Node
    ./install.sh --rust       # fuerza el binario nativo      ./install.sh --node   # fuerza la CLI en Node
    ./install.sh --system     # en /usr/local (pide sudo)
    ./install.sh --link       # modo desarrollo: los comandos apuntan a esta carpeta
    ./install.sh --sin-web    # sin la interfaz web
    ./uninstall.sh            # quita los comandos (acepta las mismas opciones)

Si `~/.local/bin` no está en tu `PATH`, el instalador te dice cómo añadirlo.

## Comandos

    nmaptopo demo -a                          # demo en vivo, sin nmap
    nmaptopo -Pn -sV -p 1-1000 192.168.1.10 --topology   # como nmap: tus banderas tal cual, y dibuja el resultado
    nmaptopo 192.168.1.0/24 --topology        # sin banderas también vale (--topology = -a)
    nmaptopo scan 192.168.1.0/24 -a           # escanea y dibuja en vivo (-p servicios|completo)
    nmaptopo red.xml -a                       # dibuja un XML de nmap (-oX)
    nmap -oX - 192.168.1.0/24 | nmaptopo -a   # por pipe
    nmaptopo sim [red.xml] [--objetivo host]  # simulación VISUAL de ataque (no envía tráfico)
    nmaptopo scan <red> -a --sim              # sondeos animados (decorativos) durante el escaneo
    nmaptopo-web                              # interfaz web en http://127.0.0.1:5050 (NMAPTOPO_PORT para otro puerto)
    nmaptopo-editor                           # editor de sprites 12x12 para la terminal

Sin root, nmap no hace traceroute y la topología sale plana; con `sudo` aparecen los saltos reales.
`nmaptopo -h` lista todas las opciones (`--escala`, `--ancho`, `--pixel`, `--ascii`, …).

## Configuración

El token del asistente va en `~/.config/nmaptopo/.env` (lo crea el instalador desde `.env.example`):

    OPENAI_API_KEY=...

En modo desarrollo también se lee un `.env` junto al proyecto.

## Sprites

Los dibujos de PC, router, switch y servidor están en `cli/src/sprites.js` y `rust/src/sprites.rs`. Se editan en
`static/editor.html` (celdas de terminal, 1 pixel = 1 carácter) y se exportan como texto.

## Desarrollo

    cd rust && cargo build --release && cargo test    # binario en rust/target/release/nmaptopo
    cd cli && npm test                                # versión Node; npm test 2..7 muestra escenas de ejemplo
    python3 -m venv .venv && .venv/bin/pip install -r requirements.txt && .venv/bin/python app.py

La versión Rust y la de Node producen exactamente la misma salida (`-a`, `sim`, árbol clásico).
En modo nmap `-d` es el de nmap (debug); para ver los factores de riesgo usa `--detalle`. Con `-oX archivo` eliges dónde se guarda el XML.
Los estilos `--pixel`, `--ascii`, `--spheres` y `--digits` solo existen en la versión Node.
