//! Simulación VISUAL de sondeos y ataques. No envía ningún paquete real: son píxeles que se mueven por los
//! cables dibujados y un modelo sencillo basado en el % de riesgo.
use crate::arbol::arbol;
use crate::art::Grid;
use crate::parse::{Grafo, ORIGEN};
use crate::risk::Analisis;
use std::collections::HashMap;

const VEL: f64 = 3.2; // saltos por segundo

#[derive(Clone, Copy, PartialEq)]
pub enum Tipo {
    Sonda,
    Ataque,
    Lateral,
}
#[derive(Clone, Copy, PartialEq)]
pub enum Modo {
    Ataque,
    Sondeo,
}
struct Paquete {
    tipo: Tipo,
    ruta: Vec<String>,
    u: f64,
}
struct Est {
    hits: u32,
    comp: bool,
    golpe: f64,
    visto: f64,
}
pub struct Nodo {
    pub luz: Option<i16>,
    pub etiqueta: Option<&'static str>,
}

pub struct Sim {
    modo: Modo,
    objetivo_arg: Option<String>,
    pub objetivo: Option<String>,
    t: f64,
    paquetes: Vec<Paquete>,
    est: HashMap<String, Est>,
    pub log: Vec<String>,
    enviados: u32,
    acc: [f64; 3],
    g: Grafo,
    a: Analisis,
    padre: HashMap<String, String>,
    hijos: HashMap<String, Vec<String>>,
    semilla: u32,
}

impl Sim {
    pub fn new(modo: Modo, objetivo: Option<String>) -> Self {
        Sim { modo, objetivo_arg: objetivo, objetivo: None, t: 0.0, paquetes: vec![], est: HashMap::new(), log: vec![], enviados: 0, acc: [0.0; 3], g: Grafo::default(), a: Analisis::default(), padre: HashMap::new(), hijos: HashMap::new(), semilla: 7 }
    }
    fn rnd(&mut self) -> f64 {
        self.semilla = self.semilla.wrapping_mul(1664525).wrapping_add(1013904223);
        self.semilla as f64 / 4294967296.0
    }
    fn est(&mut self, ip: &str) -> &mut Est {
        self.est.entry(ip.to_string()).or_insert(Est { hits: 0, comp: false, golpe: -9.0, visto: -9.0 })
    }
    fn nombre(&self, ip: &str) -> String {
        self.g.hosts.get(ip).and_then(|h| h.nombre.clone()).unwrap_or_else(|| ip.to_string())
    }
    pub fn actualizar(&mut self, g: &Grafo, a: &Analisis) {
        self.g = g.clone();
        self.a = a.clone();
        let arb = arbol(&g.aristas);
        self.padre.clear();
        for (p, hs) in &arb.hijos {
            for h in hs {
                self.padre.insert(h.clone(), p.clone());
            }
        }
        self.hijos = arb.hijos;
        if self.objetivo.is_none() && self.modo == Modo::Ataque {
            let q = self.objetivo_arg.clone().unwrap_or_default().to_lowercase();
            self.objetivo = g
                .orden
                .iter()
                .find(|ip| !g.host(ip).origen && (**ip == q || g.host(ip).nombre.as_deref().unwrap_or("").to_lowercase() == q))
                .cloned()
                .or_else(|| a.global.criticos.first().cloned());
        }
    }
    fn ruta(&self, ip: &str) -> Vec<String> {
        let mut r = vec![ip.to_string()];
        while let Some(p) = self.padre.get(&r[0]) {
            r.insert(0, p.clone());
        }
        r
    }
    fn lanzar(&mut self, tipo: Tipo, ruta: Vec<String>) {
        if ruta.len() > 1 && self.paquetes.len() < 80 {
            self.paquetes.push(Paquete { tipo, ruta, u: 0.0 });
            self.enviados += 1;
        }
    }
    fn prob(&self, ip: &str) -> f64 {
        self.a.riesgo.get(ip).map_or(0.0, |r| r.prob)
    }
    fn evento(&mut self, txt: String) {
        self.log.push(format!("{:.1}s {txt}", self.t));
        if self.log.len() > 12 {
            self.log.remove(0);
        }
    }
    fn llega(&mut self, p: Paquete) {
        let ip = p.ruta.last().cloned().unwrap_or_default();
        let t = self.t;
        if p.tipo == Tipo::Sonda {
            self.est(&ip).visto = t;
            return;
        }
        let prob = self.prob(&ip);
        let umbral = 3 + ((1.0 - prob) * 8.0).round() as u32;
        let (hits, comp) = {
            let e = self.est(&ip);
            e.golpe = t;
            e.hits += 1;
            (e.hits, e.comp)
        };
        if !comp && prob > 0.0 && hits >= umbral {
            self.est(&ip).comp = true;
            let motivo = self.a.riesgo.get(&ip).and_then(|r| r.factores.first()).map_or("sin motivo".to_string(), |f| f.motivo.clone());
            let n = self.nombre(&ip);
            self.evento(format!("{n} COMPROMETIDO — {motivo}"));
        } else if !comp && prob == 0.0 && hits == 6 {
            let n = self.nombre(&ip);
            self.evento(format!("{n} resiste (sin factores de riesgo)"));
        }
    }
    fn comprometidos(&self) -> Vec<String> {
        let mut v: Vec<&String> = self.est.iter().filter(|(_, e)| e.comp).map(|(ip, _)| ip).collect();
        v.sort();
        v.into_iter().cloned().collect()
    }
    fn pendiente(&self) -> bool {
        let obj = self.objetivo.as_ref().is_some_and(|o| !self.est.get(o).is_some_and(|e| e.comp) && self.prob(o) > 0.0);
        obj || self.comprometidos().iter().any(|c| self.hijos.get(c).into_iter().flatten().any(|h| !self.est.get(h).is_some_and(|e| e.comp) && self.prob(h) > 0.0))
    }
    pub fn fin(&self) -> bool {
        (match self.modo {
            Modo::Ataque => self.t > 2.0 && self.paquetes.is_empty() && !self.pendiente(),
            Modo::Sondeo => self.t > 12.0,
        }) || self.t > 60.0
    }
    pub fn paso(&mut self, dt: f64) {
        self.t += dt;
        if self.g.orden.is_empty() {
            return;
        }
        match self.modo {
            Modo::Sondeo => {
                self.acc[0] += dt;
                let reales: Vec<String> = self.g.orden.iter().filter(|ip| !self.g.host(ip).origen).cloned().collect();
                while self.acc[0] >= 0.18 {
                    self.acc[0] -= 0.18;
                    if !reales.is_empty() {
                        let i = (self.rnd() * reales.len() as f64) as usize;
                        let r = self.ruta(&reales[i.min(reales.len() - 1)]);
                        self.lanzar(Tipo::Sonda, r);
                    }
                }
            }
            Modo::Ataque => {
                if let Some(obj) = self.objetivo.clone() {
                    self.acc[1] += dt;
                    while self.acc[1] >= 0.12 {
                        self.acc[1] -= 0.12;
                        if !self.est.get(&obj).is_some_and(|e| e.comp) && self.prob(&obj) > 0.0 {
                            let r = self.ruta(&obj);
                            self.lanzar(Tipo::Ataque, r);
                        }
                    }
                    self.acc[2] += dt;
                    while self.acc[2] >= 0.35 {
                        self.acc[2] -= 0.35;
                        for c in self.comprometidos() {
                            for h in self.hijos.get(&c).cloned().unwrap_or_default() {
                                if !self.est.get(&h).is_some_and(|e| e.comp) && self.g.hosts.contains_key(&h) {
                                    self.lanzar(Tipo::Lateral, vec![c.clone(), h]);
                                }
                            }
                        }
                    }
                }
            }
        }
        for p in &mut self.paquetes {
            p.u += dt * VEL;
        }
        let (llegan, siguen): (Vec<Paquete>, Vec<Paquete>) = std::mem::take(&mut self.paquetes).into_iter().partition(|p| p.u >= (p.ruta.len() - 1) as f64);
        self.paquetes = siguen;
        for p in llegan {
            self.llega(p);
        }
    }
    pub fn nodo(&self, ip: &str) -> Option<Nodo> {
        let e = self.est.get(ip)?;
        if e.comp {
            return Some(Nodo { luz: Some(if (self.t * 4.0).floor() as i64 % 2 != 0 { 196 } else { 52 }), etiqueta: Some("COMPROMETIDO") });
        }
        if self.t - e.golpe < 0.15 {
            return Some(Nodo { luz: Some(231), etiqueta: None });
        }
        if self.t - e.visto < 0.4 {
            return Some(Nodo { luz: Some(51), etiqueta: None });
        }
        None
    }
    pub fn estado(&self) -> String {
        let modo = if self.modo == Modo::Ataque { "ataque" } else { "sondeo" };
        let obj = self.objetivo.as_ref().map(|o| format!(" → {}", self.nombre(o))).unwrap_or_default();
        let ult = self.log.last().map(|l| format!(" · {l}")).unwrap_or_default();
        format!("SIMULACIÓN VISUAL (sin tráfico real) · {modo}{obj} · paquetes {} · comprometidos {}{ult}", self.enviados, self.comprometidos().len())
    }
}

/// Dibuja los paquetes sobre los cables del grid.
pub fn superponer(g: &mut Grid, s: &Sim) {
    for p in &s.paquetes {
        let k = ((p.u.floor() as usize).min(p.ruta.len().saturating_sub(2))).max(0);
        let Some(cells) = g.caminos.get(&(p.ruta[k].clone(), p.ruta[k + 1].clone())).cloned() else { continue };
        if cells.is_empty() {
            continue;
        }
        let i = (((p.u - k as f64) * cells.len() as f64).floor() as usize).min(cells.len() - 1);
        let (cab, estela) = match p.tipo {
            Tipo::Sonda => (51, 31),
            Tipo::Ataque => (231, 196),
            Tipo::Lateral => (229, 208),
        };
        for d in 0..3usize {
            let Some(idx) = i.checked_sub(d) else { break };
            let (x, y) = cells[idx];
            for dy in 0..g.ys {
                for dx in 0..g.xs {
                    g.pix(x + dx, y + dy, if d == 0 { cab } else { estela });
                }
            }
        }
    }
    let _ = ORIGEN;
}
