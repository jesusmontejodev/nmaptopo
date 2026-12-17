//! Topología en pixel art: sprites minimalistas, 1 pixel = 1 celda de terminal, árbol de izquierda a derecha.
use crate::arbol::{arbol, Arbol};
use crate::parse::{Grafo, Host, ORIGEN};
use crate::risk::Analisis;
use crate::sim::Sim;
use crate::sprites::{self, ALTO_MIN};
use std::collections::HashMap;

const BG: i16 = 236; // fondo
const NEGRO: i16 = 16;
const GRIS: i16 = 238;
const CABLE: i16 = 27;

pub struct Estilo {
    pub ancho: usize,  // columnas por pixel
    pub escala: usize, // factor de agrandado
}

#[derive(Clone, Copy)]
pub struct Cell {
    pub ch: char,
    pub fg: i16,
    pub bg: i16,
}

pub struct Grid {
    pub w: usize,
    pub h: usize,
    pub c: Vec<Cell>,
    /// Trayecto (celda a celda) de cada cable padre>hijo, para animar paquetes.
    pub caminos: HashMap<(String, String), Vec<(i32, i32)>>,
    pub xs: i32,
    pub ys: i32,
}

impl Grid {
    pub fn new(w: usize, h: usize) -> Self {
        Grid { w, h, c: vec![Cell { ch: ' ', fg: -1, bg: -1 }; w * h], caminos: HashMap::new(), xs: 1, ys: 1 }
    }
    pub fn poner(&mut self, x: i32, y: i32, ch: char, fg: i16, bg: i16) {
        if x >= 0 && y >= 0 && (x as usize) < self.w && (y as usize) < self.h {
            self.c[y as usize * self.w + x as usize] = Cell { ch, fg, bg };
        }
    }
    pub fn pix(&mut self, x: i32, y: i32, col: i16) {
        self.poner(x, y, ' ', 7, col);
    }
    pub fn texto(&mut self, x: i32, y: i32, s: &str, fg: i16) {
        self.texto_bg(x, y, s, fg, -1);
    }
    pub fn texto_bg(&mut self, x: i32, y: i32, s: &str, fg: i16, bg: i16) {
        for (i, ch) in s.chars().enumerate() {
            self.poner(x + i as i32, y, ch, fg, bg);
        }
    }
}

// ---- tipo de host
fn palabras_sw(nom: &str) -> bool {
    nom.split(|c: char| !c.is_alphanumeric()).any(|t| t.strip_prefix("sw").is_some_and(|r| r.chars().all(|c| c.is_ascii_digit())))
}
pub fn tipo_host(h: &Host, n_hijos: usize) -> &'static str {
    if h.origen {
        return "pc";
    }
    let nom = format!("{} {}", h.nombre.clone().unwrap_or_default(), h.fabricante).to_lowercase();
    let sv = |f: &dyn Fn(&str) -> bool| h.puertos.iter().any(|p| f(&p.servicio));
    if ["cam", "ipcam", "hikvision", "dahua", "axis"].iter().any(|k| nom.contains(k)) || sv(&|s| s.contains("rtsp")) {
        return "camara";
    }
    if nom.contains("switch") || palabras_sw(&nom) {
        return "switch";
    }
    if n_hijos > 0
        || ["router", "gateway", "tp-link", "mikrotik", "ubiquiti", "cisco"].iter().any(|k| nom.contains(k))
        || nom.split(|c: char| !c.is_alphanumeric()).any(|t| t == "gw")
    {
        return "router";
    }
    if sv(&|s| ["mysql", "postgresql", "ms-sql-s", "mongodb", "redis", "oracle", "mariadb"].contains(&s)) {
        return "db";
    }
    if !h.puertos.is_empty() {
        return "server";
    }
    "pc"
}
fn tag(t: &str) -> &'static str {
    match t { "camara" => "cm", "router" => "rt", "switch" => "sw", "db" => "db", "server" => "sr", _ => "pc" }
}
fn sprite_de(t: &str) -> Vec<String> {
    sprites::sprite(match t { "router" => "router", "switch" => "switch", "db" | "server" => "servidor", _ => "pc" })
}
pub fn col_riesgo(p: f64) -> i16 {
    if p >= 0.5 { 196 } else if p >= 0.25 { 208 } else if p > 0.0 { 220 } else { 40 }
}
fn rampa4(p: f64) -> i16 {
    if p >= 0.5 { 196 } else if p >= 0.25 { 214 } else if p > 0.0 { 226 } else { 46 }
}

struct Info {
    filas: Vec<String>,
    cy: i32,
    nivel: i32,
    sp_w: i32,
    tag: &'static str,
    sx: i32,
    top: i32,
}

#[allow(clippy::too_many_arguments)]
fn colocar(n: &str, nivel: i32, arb: &Arbol, info: &mut HashMap<String, Info>, hoja: &mut i32, prof: &mut i32, banda: i32, alto: i32) -> i32 {
    *prof = (*prof).max(nivel);
    let cs: Vec<i32> = arb.hijos(n).iter().map(|v| colocar(v, nivel + 1, arb, info, hoja, prof, banda, alto)).collect();
    let cy = if cs.is_empty() {
        let c = *hoja * banda + alto / 2;
        *hoja += 1;
        c
    } else {
        ((cs[0] + cs[cs.len() - 1]) as f64 / 2.0).round() as i32
    };
    if let Some(i) = info.get_mut(n) {
        i.cy = cy;
        i.nivel = nivel;
    }
    cy
}

fn banda(alto: usize, ys: usize) -> i32 {
    (alto.max(ALTO_MIN) * ys + 4) as i32
}

/// Filas de arte que conviene para imprimir el dibujo completo (modo estático).
pub fn altura_sugerida(aristas: &[(String, String)], e: &Estilo) -> usize {
    let arb = arbol(aristas);
    let hojas = arb.orden.iter().filter(|n| arb.hijos(n).is_empty()).count();
    hojas * banda(sprites::alto_maximo(), e.escala.max(1)) as usize
}

pub fn dibujar(g: &Grafo, a: &Analisis, w: usize, h_arte: usize, estado: &str, e: &Estilo, sim: Option<&Sim>) -> Grid {
    let arb = arbol(&g.aristas);
    let (xs, ys) = ((e.ancho.max(1) * e.escala.max(1)) as i32, e.escala.max(1) as i32);
    let mut info: HashMap<String, Info> = HashMap::new();
    for ip in &g.orden {
        let t = tipo_host(g.host(ip), arb.hijos(ip).len());
        info.insert(ip.clone(), Info { filas: sprite_de(t), cy: 0, nivel: 0, sp_w: 0, tag: tag(t), sx: 0, top: 0 });
    }
    let alto_max = info.values().map(|i| i.filas.len()).max().unwrap_or(0).max(ALTO_MIN);
    let banda = banda(alto_max, ys as usize);
    let (mut hoja, mut prof) = (0, 0);
    colocar(ORIGEN, 0, &arb, &mut info, &mut hoja, &mut prof, banda, alto_max as i32 * ys);

    let lw = g.orden.iter().map(|ip| g.nombre(ip).chars().count()).max().unwrap_or(0).clamp(6, 14) as i32;
    let ancho_max = info.values().map(|i| i.filas[0].len() as i32).max().unwrap_or(0) * xs;
    let bloque = ancho_max.max(lw + 4);
    let col_w = bloque + 6 * xs;
    for i in info.values_mut() {
        i.sp_w = i.filas[0].len() as i32 * xs;
        i.sx = 1 + i.nivel * col_w + (bloque - i.sp_w) / 2;
        i.top = i.cy - (i.filas.len() as i32 * ys) / 2;
    }
    let contenido = (hoja * banda) as usize;
    let filas = contenido.min(h_arte);
    let mut g2 = Grid::new(w, filas + 5);
    g2.xs = xs;
    g2.ys = ys;
    for y in 0..filas as i32 {
        for x in 0..w as i32 {
            g2.pix(x, y, BG);
        }
    }

    // cables azules (+ trayecto para animar paquetes)
    for pa in &arb.orden {
        for pb in arb.hijos(pa) {
            let (ia, ib) = (&info[pa], &info[pb]);
            let (r_a, l_b) = (ia.sx + ia.sp_w, ib.sx);
            let mid = r_a + (l_b - r_a) / 2;
            let h = |g: &mut Grid, x0: i32, x1: i32, y: i32| {
                for x in x0.min(x1)..=x0.max(x1) {
                    for k in 0..ys {
                        g.pix(x, y + k, CABLE);
                    }
                }
            };
            let mut pts: Vec<(i32, i32)> = (r_a..=mid).map(|x| (x, ia.cy)).collect();
            let dir = (ib.cy - ia.cy).signum();
            if dir != 0 {
                let mut y = ia.cy + dir;
                while y != ib.cy + dir {
                    pts.push((mid, y));
                    y += dir;
                }
            }
            pts.extend((mid + 1..l_b).map(|x| (x, ib.cy)));
            g2.caminos.insert((pa.clone(), pb.clone()), pts);
            h(&mut g2, r_a, mid, ia.cy);
            h(&mut g2, mid, l_b - 1, ib.cy);
            for y in ia.cy.min(ib.cy)..=ia.cy.max(ib.cy) + ys - 1 {
                for k in 0..xs {
                    g2.pix(mid + k, y, CABLE);
                }
            }
        }
    }
    // sprites: las zonas "luz" toman el color del riesgo (o el de la simulación)
    for ip in &g.orden {
        let (h, i, prob) = (g.host(ip), &info[ip], a.riesgo[ip].prob);
        let luz_r = if h.origen { GRIS } else { col_riesgo(prob) };
        let ov = sim.and_then(|s| s.nodo(ip));
        let luz = ov.as_ref().and_then(|o| o.luz).unwrap_or(luz_r);
        for (j, f) in i.filas.iter().enumerate() {
            for (k, ch) in f.chars().enumerate() {
                if ch == '.' {
                    continue;
                }
                let col = if ch == 'K' { NEGRO } else { luz };
                for dy in 0..ys {
                    for dx in 0..xs {
                        g2.pix(i.sx + k as i32 * xs + dx, i.top + j as i32 * ys + dy, col);
                    }
                }
            }
        }
        if let Some(fy) = i.filas.iter().rposition(|f| f.chars().all(|c| c == 'K')) {
            g2.texto_bg(i.sx + (i.sp_w - i.tag.len() as i32) / 2, i.top + fy as i32 * ys + ys / 2, i.tag, 255, NEGRO);
        }
        let y = i.top + i.filas.len() as i32 * ys + 1;
        let cx = i.sx + i.sp_w / 2;
        let nom: String = g.nombre(ip).chars().take(lw as usize).collect();
        g2.texto_bg(cx - nom.chars().count() as i32 / 2, y, &nom, 255, BG);
        if !h.origen {
            let p = format!("{}%", (prob * 100.0).round() as i32);
            g2.texto_bg(cx - p.len() as i32 / 2, y + 1, &p, luz_r, BG);
        }
        if let Some(et) = ov.and_then(|o| o.etiqueta) {
            g2.texto_bg(cx - et.len() as i32 / 2, y + 2, et, 196, BG);
        }
    }
    pie(&mut g2, filas as i32, g, a, estado, w);
    g2
}

fn pie(g: &mut Grid, y0: i32, h: &Grafo, a: &Analisis, estado: &str, w: usize) {
    let mut y = y0;
    g.texto(0, y, &estado.chars().take(w).collect::<String>(), 245);
    y += 1;
    let gl = &a.global;
    let n = (gl.total * 10.0).round() as usize;
    g.texto(0, y, "Prob. de fallo de la infraestructura: ", 255);
    g.texto(38, y, &format!("{}{} {}%", "█".repeat(n), "░".repeat(10 - n), (gl.total * 100.0).round() as i32), rampa4(gl.total));
    g.texto(53, y, &format!("  promedio por host {}%", (gl.promedio * 100.0).round() as i32), 245);
    y += 1;
    g.texto(0, y, "Más críticos:", 255);
    y += 1;
    for ip in gl.criticos.iter().take(2) {
        let (r, t) = (&a.riesgo[ip], format!("  {:>3}% {}", (a.riesgo[ip].prob * 100.0).round() as i32, h.nombre(ip)));
        g.texto(0, y, &t, rampa4(r.prob));
        g.texto(t.chars().count() as i32, y, &format!(" — {}", r.factores.first().map(|f| f.motivo.as_str()).unwrap_or("")), 245);
        y += 1;
    }
}

/// Líneas ANSI listas para imprimir (se recortan los espacios finales sin fondo y las filas vacías del final).
pub fn lineas(g: &Grid, color: bool) -> Vec<String> {
    let mut v: Vec<(String, bool)> = (0..g.h)
        .map(|y| {
            let fila = &g.c[y * g.w..(y + 1) * g.w];
            let util = |c: &Cell| c.ch != ' ' || if color { c.bg >= 0 } else { c.bg >= 0 && c.bg != 236 };
            let Some(fin) = fila.iter().rposition(util) else { return (String::new(), true) };
            let (mut s, mut ult) = (String::new(), (-2i16, -2i16));
            for c in &fila[..=fin] {
                if !color {
                    s.push(if c.ch == ' ' && c.bg >= 0 { match c.bg { 16 => '█', 27 => '≈', 236 => ' ', _ => '▒' } } else { c.ch });
                    continue;
                }
                if (c.fg, c.bg) != ult {
                    s += "\x1b[0m";
                    if c.fg >= 0 { s += &format!("\x1b[38;5;{}m", c.fg); }
                    if c.bg >= 0 { s += &format!("\x1b[48;5;{}m", c.bg); }
                    ult = (c.fg, c.bg);
                }
                s.push(c.ch);
            }
            if color { s += "\x1b[0m"; }
            (s, false)
        })
        .collect();
    while v.last().is_some_and(|(_, vacia)| *vacia) {
        v.pop();
    }
    v.into_iter().map(|(s, _)| s).collect()
}
