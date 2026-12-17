mod arbol;
mod art;
mod parse;
mod render;
mod risk;
mod sim;
mod sprites;
mod term;

use art::Estilo;
use std::io::{IsTerminal, Read};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};
use term::Pantalla;

const DEMO_XML: &str = include_str!("../data/demo.xml");
const AYUDA: &str = "nmaptopo — topología de red en la terminal, a partir de nmap

Uso:
  nmaptopo scan <objetivo> [-o salida.xml] [-p rapido|servicios|completo] [-a] [-d]   escanea y dibuja EN VIVO
  nmaptopo [opciones de nmap] <objetivo> [--topology]   como nmap: pasa -Pn, -sV, -p… tal cual y dibuja el resultado
  nmaptopo <archivo.xml> [-a] [-d]                  dibuja un XML existente
  nmaptopo demo [-a]                                reproduce un escaneo de ejemplo (sin nmap)
  nmaptopo sim [archivo.xml] [--objetivo host] [--modo ataque|sondeo]   SIMULA un ataque/sondeo visual (sin tráfico real)
  nmaptopo scan <objetivo> -a --sim                 con sondeos animados (decorativos) durante el escaneo
  nmaptopo watch <archivo.xml> [-a]                 redibuja mientras el archivo cambia
  nmap -oX - <objetivo> | nmaptopo [-a]             lee el XML por stdin

Opciones:  -a / --topology  dibujo en pixel art (sprites; 1 pixel = 1 carácter, árbol de izquierda a derecha)
           --escala N  agranda los sprites N veces     --ancho N  columnas por pixel (2 = cuadrado)
           -d / --detalle  factores de riesgo de cada host (en modo nmap solo --detalle: -d es del propio nmap)    -h  ayuda    --version
En vivo: `q`, Esc o Ctrl+C para salir.
Solo escanea redes tuyas o con autorización.";

struct Cfg {
    arte: bool,
    detalle: bool,
    sim: bool,
    estilo: Estilo,
}

fn flag(v: &mut Vec<String>, n: &str) -> Option<String> {
    let i = v.iter().position(|x| x == n)?;
    v.remove(i);
    if i < v.len() { Some(v.remove(i)) } else { None }
}
fn bool_(v: &mut Vec<String>, n: &str) -> bool {
    v.iter().position(|x| x == n).map(|i| v.remove(i)).is_some()
}
fn color_ok() -> bool {
    std::io::stdout().is_terminal() || std::env::var_os("FORCE_COLOR").is_some()
}
fn ancho_estatico() -> usize {
    let w = if std::io::stdout().is_terminal() { Pantalla::tam().0 } else { std::env::var("COLUMNS").ok().and_then(|c| c.parse().ok()).unwrap_or(100) };
    w.max(60)
}

/// Imprime el dibujo final (sin pantalla completa).
fn estatico(xml: &str, estado: &str, cfg: &Cfg, sim: Option<&sim::Sim>) {
    let g = parse::parsear(xml);
    let a = risk::analizar(&g);
    if cfg.arte {
        let w = ancho_estatico();
        let grid = art::dibujar(&g, &a, w, art::altura_sugerida(&g.aristas, &cfg.estilo), estado, &cfg.estilo, sim);
        println!("{}", art::lineas(&grid, color_ok()).join("\n"));
    } else {
        println!("{}", render::render(&g, &a, estado, cfg.detalle, color_ok()));
    }
}

/// Un fotograma en vivo: líneas listas para la pantalla completa.
fn marco(g: &parse::Grafo, a: &risk::Analisis, estado: &str, cfg: &Cfg, sim: Option<&sim::Sim>) -> Vec<String> {
    let (cols, rows) = Pantalla::tam();
    let mut grid = art::dibujar(g, a, cols, rows.saturating_sub(5).max(8), estado, &cfg.estilo, sim);
    if let Some(s) = sim {
        sim::superponer(&mut grid, s);
    }
    art::lineas(&grid, true)
}

/// En vivo sin -a: se borra la pantalla y se repinta el árbol.
fn vivo_clasico(xml: &str, estado: &str, cfg: &Cfg) {
    let g = parse::parsear(xml);
    let a = risk::analizar(&g);
    print!("\x1b[H\x1b[J{}\n", render::render(&g, &a, estado, cfg.detalle, true));
}

fn es_root() -> bool {
    extern "C" {
        fn geteuid() -> u32;
    }
    unsafe { geteuid() == 0 }
}

fn scan(v: &mut Vec<String>, cfg: &Cfg) -> i32 {
    let marca = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let salida = flag(v, "-o").unwrap_or_else(|| format!("scan-{marca}.xml"));
    let perfil = flag(v, "-p").unwrap_or_else(|| "rapido".into());
    let Some(objetivo) = v.get(1).cloned() else { eprintln!("Falta el objetivo (IP, CIDR o dominio)"); return 1 };
    let valido = !objetivo.is_empty() && objetivo.len() <= 64 && !objetivo.starts_with('-') && objetivo.chars().all(|c| c.is_ascii_alphanumeric() || ".:/_-".contains(c));
    if !valido {
        eprintln!("Objetivo inválido (IP, CIDR o dominio)");
        return 1;
    }
    let mut args: Vec<String> = match perfil.as_str() {
        "rapido" => vec!["-T4", "-F", "--traceroute"],
        "servicios" => vec!["-T4", "-sV", "--top-ports", "200", "--traceroute"],
        "completo" => vec!["-T4", "-sV", "-O", "--traceroute"],
        _ => {
            eprintln!("Perfil inválido");
            return 1;
        }
    }
    .into_iter()
    .map(String::from)
    .collect();
    args.push(objetivo.clone());
    ejecutar(args, &salida, &objetivo, cfg)
}

/// Modo "nmap de toda la vida": `nmaptopo -Pn -sV -p 1-1000 192.168.1.10 --topology`.
/// Las banderas se pasan tal cual a nmap; nmaptopo solo añade `-oX` y dibuja el resultado.
fn nmap_directo(mut v: Vec<String>, cfg: &Cfg) -> i32 {
    let marca = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let mut salida = format!("scan-{marca}.xml");
    if let Some(i) = v.iter().position(|a| a == "-oX") {
        if v.get(i + 1).is_some_and(|f| f != "-") {
            salida = v[i + 1].clone();
        }
        v.drain(i..(i + 2).min(v.len()));
    }
    if v.iter().any(|a| a == "--interactive" || a.starts_with("--datadir")) {
        eprintln!("Opción de nmap no permitida desde nmaptopo");
        return 1;
    }
    let objetivo = v.iter().rev().find(|a| !a.starts_with('-')).cloned().unwrap_or_default();
    ejecutar(v, &salida, &objetivo, cfg)
}

/// Lanza nmap con `args` (+ `-oX salida`), dibuja en vivo y deja el resultado final en pantalla.
fn ejecutar(mut args: Vec<String>, salida: &str, objetivo: &str, cfg: &Cfg) -> i32 {
    let mut aviso = String::new();
    if !es_root() {
        let antes = args.len();
        args.retain(|a| a != "--traceroute" && a != "-O");
        for a in args.iter_mut() {
            if a == "-sS" {
                *a = "-sT".into(); // sin root nmap no puede enviar SYN crudos
            }
        }
        aviso = if args.len() != antes { " · sin root: topología plana".into() } else { " · sin root".into() };
    }
    let mut hijo = match Command::new("nmap").args(&args).arg("-oX").arg(salida).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::piped()).spawn() {
        Ok(h) => h,
        Err(_) => {
            eprintln!("nmap no está instalado");
            return 1;
        }
    };
    let tty = std::io::stdout().is_terminal();
    let t0 = Instant::now();
    let mut simu = (cfg.sim && cfg.arte).then(|| sim::Sim::new(sim::Modo::Sondeo, None));
    let paso = Duration::from_millis(if simu.is_some() { 100 } else { 500 });
    let pantalla = (tty && cfg.arte).then(|| Pantalla::entrar().ok()).flatten();
    let (mut largo, mut cache): (usize, Option<(parse::Grafo, risk::Analisis)>) = (usize::MAX, None);
    let mut cancelado = false;
    while hijo.try_wait().ok().flatten().is_none() {
        if tty {
            if let Ok(xml) = std::fs::read_to_string(salida) {
                let estado = format!("escaneando {objetivo}… {}s{aviso}", t0.elapsed().as_secs());
                match (&pantalla, simu.as_mut()) {
                    (Some(p), Some(s)) => {
                        if xml.len() != largo {
                            largo = xml.len();
                            let g = parse::parsear(&xml);
                            let a = risk::analizar(&g);
                            s.actualizar(&g, &a);
                            cache = Some((g, a));
                        }
                        s.paso(0.1);
                        if let Some((g, a)) = &cache {
                            p.dibujar(&marco(g, a, &format!("ANIMACIÓN DECORATIVA (los sondeos reales los hace nmap) · {estado}"), cfg, Some(s)));
                        }
                    }
                    (Some(p), None) => {
                        let g = parse::parsear(&xml);
                        p.dibujar(&marco(&g, &risk::analizar(&g), &estado, cfg, None));
                    }
                    _ => vivo_clasico(&xml, &estado, cfg),
                }
            }
        }
        match &pantalla {
            Some(p) => {
                if p.quiere_salir(paso) {
                    cancelado = true;
                    break;
                }
            }
            None => std::thread::sleep(paso),
        }
    }
    if cancelado {
        let _ = hijo.kill();
    }
    let _ = hijo.wait();
    drop(pantalla);
    if cancelado {
        return 130;
    }
    let mut err = String::new();
    if let Some(mut e) = hijo.stderr.take() {
        let _ = e.read_to_string(&mut err);
    }
    match std::fs::read_to_string(salida) {
        Ok(xml) => {
            estatico(&xml, &format!("listo · guardado en {salida}{aviso}"), cfg, None);
            0
        }
        Err(_) => {
            eprintln!("{}", if err.trim().is_empty() { "nmap no generó salida" } else { err.trim() });
            1
        }
    }
}

fn demo(cfg: &Cfg) -> i32 {
    let bloques = parse::bloques_host(DEMO_XML);
    if std::io::stdout().is_terminal() {
        let pantalla = cfg.arte.then(|| Pantalla::entrar().ok()).flatten();
        for i in 1..=bloques.len() {
            let xml = bloques[..i].join("\n");
            let estado = format!("demo · escaneando… {i}/{} hosts", bloques.len());
            match &pantalla {
                Some(p) => {
                    let g = parse::parsear(&xml);
                    p.dibujar(&marco(&g, &risk::analizar(&g), &estado, cfg, None));
                    if p.quiere_salir(Duration::from_millis(900)) {
                        return 130;
                    }
                }
                None => {
                    vivo_clasico(&xml, &estado, cfg);
                    std::thread::sleep(Duration::from_millis(900));
                }
            }
        }
        drop(pantalla);
    }
    estatico(DEMO_XML, "demo · listo", cfg, None);
    0
}

fn simular(v: &mut Vec<String>, cfg: &Cfg) -> i32 {
    let modo = match flag(v, "--modo").as_deref() {
        None | Some("ataque") => sim::Modo::Ataque,
        Some("sondeo") => sim::Modo::Sondeo,
        _ => {
            eprintln!("Modo inválido: ataque | sondeo");
            return 1;
        }
    };
    let obj = flag(v, "--objetivo");
    let xml = match v.get(1) {
        Some(f) => match std::fs::read_to_string(f) {
            Ok(x) => x,
            Err(_) => {
                eprintln!("No existe: {f}");
                return 1;
            }
        },
        None => DEMO_XML.to_string(),
    };
    let g = parse::parsear(&xml);
    let a = risk::analizar(&g);
    let mut s = sim::Sim::new(modo, obj);
    s.actualizar(&g, &a);
    if modo == sim::Modo::Ataque && s.objetivo.is_none() {
        eprintln!("No hay un objetivo que simular (ningún host con riesgo).");
        return 1;
    }
    let pantalla = std::io::stdout().is_terminal().then(|| Pantalla::entrar().ok()).flatten();
    while !s.fin() {
        s.paso(0.08);
        if let Some(p) = &pantalla {
            p.dibujar(&marco(&g, &a, &s.estado(), cfg, Some(&s)));
            if p.quiere_salir(Duration::from_millis(80)) {
                return 130;
            }
        }
    }
    drop(pantalla);
    let cfg_arte = Cfg { arte: true, detalle: false, sim: false, estilo: Estilo { ancho: cfg.estilo.ancho, escala: cfg.estilo.escala } };
    estatico(&xml, &s.estado(), &cfg_arte, Some(&s));
    println!("\n{}", s.log.join("\n"));
    0
}

fn watch(v: &[String], cfg: &Cfg) -> i32 {
    let Some(f) = v.get(1) else { println!("{AYUDA}"); return 1 };
    let pantalla = (std::io::stdout().is_terminal() && cfg.arte).then(|| Pantalla::entrar().ok()).flatten();
    let mut ultimo = None;
    loop {
        let m = std::fs::metadata(f).and_then(|m| m.modified()).ok();
        if m != ultimo || pantalla.is_some() {
            ultimo = m;
            let xml = std::fs::read_to_string(f).unwrap_or_default();
            let estado = format!("viendo {f} (q para salir)");
            match &pantalla {
                Some(p) => {
                    let g = parse::parsear(&xml);
                    p.dibujar(&marco(&g, &risk::analizar(&g), &estado, cfg, None));
                }
                None => vivo_clasico(&xml, &estado, cfg),
            }
        }
        match &pantalla {
            Some(p) => {
                if p.quiere_salir(Duration::from_millis(400)) {
                    return 0;
                }
            }
            None => std::thread::sleep(Duration::from_millis(400)),
        }
    }
}

fn main() {
    let mut v: Vec<String> = std::env::args().skip(1).collect();
    let mut detalle = bool_(&mut v, "--detalle");
    let arte = bool_(&mut v, "-a") || bool_(&mut v, "--art") || bool_(&mut v, "--topology") || bool_(&mut v, "--topo");
    let sim = bool_(&mut v, "--sim");
    let ancho = flag(&mut v, "--ancho").and_then(|n| n.parse().ok()).unwrap_or(1);
    let escala = flag(&mut v, "--escala").and_then(|n| n.parse().ok()).unwrap_or(1);
    for f in ["--pixel", "--ascii", "--spheres", "--digits"] {
        if bool_(&mut v, f) {
            eprintln!("(aviso) {f} solo existe en la versión Node; se usa el dibujo de sprites");
        }
    }
    let _ = flag(&mut v, "--size");
    if bool_(&mut v, "--version") {
        println!("nmaptopo {}", env!("CARGO_PKG_VERSION"));
        return;
    }
    if bool_(&mut v, "-h") || bool_(&mut v, "--help") {
        println!("{AYUDA}");
        return;
    }
    // Subcomando de nmaptopo o archivo XML existente → modo nmaptopo (-d = detalle).
    // Cualquier otra cosa con argumentos → se trata como una llamada a nmap (-d = debug de nmap).
    let primero = v.first().cloned();
    let es_sub = matches!(primero.as_deref(), Some("scan" | "demo" | "sim" | "watch"));
    let es_archivo = !es_sub && primero.as_deref().is_some_and(|f| !f.starts_with('-') && std::path::Path::new(f).is_file());
    if es_sub || es_archivo {
        detalle |= bool_(&mut v, "-d");
    }
    let cfg = Cfg { arte, detalle, sim, estilo: Estilo { ancho, escala } };
    if let Some(f) = primero.as_deref().filter(|f| !es_sub && !es_archivo && f.to_lowercase().ends_with(".xml")) {
        eprintln!("No existe: {f}");
        std::process::exit(1);
    }
    if primero.is_some() && !es_sub && !es_archivo {
        std::process::exit(nmap_directo(v, &cfg));
    }
    let code = match v.first().map(String::as_str) {
        Some("scan") => scan(&mut v, &cfg),
        Some("demo") => demo(&cfg),
        Some("sim") => simular(&mut v, &cfg),
        Some("watch") => watch(&v, &cfg),
        Some(f) => match std::fs::read_to_string(f) {
            Ok(xml) => {
                estatico(&xml, f, &cfg, None);
                0
            }
            Err(_) => {
                eprintln!("No existe: {f}");
                1
            }
        },
        None if !std::io::stdin().is_terminal() => {
            let mut xml = String::new();
            let _ = std::io::stdin().read_to_string(&mut xml);
            estatico(&xml, "stdin", &cfg, None);
            0
        }
        None => {
            println!("{AYUDA}");
            0
        }
    };
    std::process::exit(code);
}
