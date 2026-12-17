//! Parser tolerante del XML de nmap: acepta XML incompleto (escaneo en curso) y arma el grafo.
use std::collections::{HashMap, HashSet};

pub const ORIGEN: &str = "scanner";

#[derive(Clone, Debug, Default)]
pub struct Puerto {
    pub puerto: u32,
    pub servicio: String,
}

#[derive(Clone, Debug, Default)]
pub struct Host {
    pub ip: String,
    pub nombre: Option<String>,
    pub fabricante: String,
    pub so: String,
    pub puertos: Vec<Puerto>,
    pub intermedio: bool,
    pub origen: bool,
}

/// Hosts en orden de aparición (el orden fija el dibujo) y aristas sin repetir.
#[derive(Clone, Debug, Default)]
pub struct Grafo {
    pub orden: Vec<String>,
    pub hosts: HashMap<String, Host>,
    pub aristas: Vec<(String, String)>,
}

impl Grafo {
    pub fn host(&self, ip: &str) -> &Host {
        &self.hosts[ip]
    }
    fn poner(&mut self, h: Host) {
        if !self.hosts.contains_key(&h.ip) {
            self.orden.push(h.ip.clone());
        }
        self.hosts.insert(h.ip.clone(), h);
    }
    pub fn nombre(&self, ip: &str) -> String {
        let h = self.host(ip);
        if h.origen {
            "Tu equipo".into()
        } else {
            h.nombre.clone().unwrap_or_else(|| ip.to_string())
        }
    }
}

/// Bloques `<host ...>...</host>` completos (ignora `<hosthint>` y el último host si está a medias).
pub fn bloques_host(xml: &str) -> Vec<&str> {
    let (mut v, mut i) = (vec![], 0);
    while let Some(p) = xml[i..].find("<host") {
        let s = i + p;
        if matches!(xml.as_bytes().get(s + 5), Some(b' ' | b'>' | b'\n' | b'\t' | b'\r')) {
            match xml[s..].find("</host>") {
                Some(e) => {
                    v.push(&xml[s..s + e + 7]);
                    i = s + e + 7;
                    continue;
                }
                None => break,
            }
        }
        i = s + 5;
    }
    v
}

pub fn parsear(xml: &str) -> Grafo {
    let mut g = Grafo::default();
    let (mut vistas, mut aristas): (HashSet<(String, String)>, Vec<(String, String)>) = (HashSet::new(), vec![]);

    for bloque in bloques_host(xml) {
        let Ok(doc) = roxmltree::Document::parse(bloque) else { continue };
        let h = doc.root_element();
        let up = h.children().find(|n| n.has_tag_name("status")).and_then(|n| n.attribute("state")) == Some("up");
        if !up {
            continue;
        }
        let dirs: Vec<_> = h.children().filter(|n| n.has_tag_name("address")).collect();
        let Some(ip) = dirs
            .iter()
            .find(|a| matches!(a.attribute("addrtype"), Some("ipv4" | "ipv6")))
            .and_then(|a| a.attribute("addr"))
        else {
            continue;
        };
        let mac = dirs.iter().find(|a| a.attribute("addrtype") == Some("mac"));
        let nombre = h
            .descendants()
            .find(|n| n.has_tag_name("hostname"))
            .and_then(|n| n.attribute("name"))
            .map(String::from);

        let mut puertos = vec![];
        for p in h.descendants().filter(|n| n.has_tag_name("port")) {
            let abierto = p.children().find(|n| n.has_tag_name("state")).and_then(|n| n.attribute("state")) == Some("open");
            if !abierto {
                continue;
            }
            let s = p.children().find(|n| n.has_tag_name("service"));
            let at = |k: &str| s.and_then(|n| n.attribute(k)).unwrap_or("").to_string();
            puertos.push(Puerto {
                puerto: p.attribute("portid").and_then(|x| x.parse().ok()).unwrap_or(0),
                servicio: at("name"),
            });
        }
        let so = h
            .descendants()
            .find(|n| n.has_tag_name("osmatch"))
            .and_then(|n| n.attribute("name"))
            .unwrap_or("")
            .to_string();
        let mut saltos: Vec<(u32, String)> = h
            .descendants()
            .filter(|n| n.has_tag_name("hop"))
            .filter_map(|n| Some((n.attribute("ttl")?.parse().ok()?, n.attribute("ipaddr")?.to_string())))
            .collect();
        saltos.sort_by_key(|(t, _)| *t);

        g.poner(Host {
            ip: ip.to_string(),
            nombre,
            fabricante: mac.and_then(|m| m.attribute("vendor")).unwrap_or("").to_string(),
            so,
            puertos,
            ..Default::default()
        });
        let mut cadena = vec![ORIGEN.to_string()];
        cadena.extend(saltos.into_iter().map(|(_, x)| x).filter(|x| x != ip));
        cadena.push(ip.to_string());
        for par in cadena.windows(2) {
            let e = (par[0].clone(), par[1].clone());
            if vistas.insert(e.clone()) {
                aristas.push(e);
            }
            if !g.hosts.contains_key(&par[1]) {
                g.poner(Host { ip: par[1].clone(), intermedio: true, ..Default::default() });
            }
        }
    }
    if aristas.is_empty() {
        aristas = g.orden.iter().map(|ip| (ORIGEN.to_string(), ip.clone())).collect();
    }
    let conectados: HashSet<String> = aristas.iter().map(|(_, b)| b.clone()).collect();
    for ip in g.orden.clone() {
        if !conectados.contains(&ip) {
            aristas.push((ORIGEN.to_string(), ip));
        }
    }
    g.poner(Host { ip: ORIGEN.into(), nombre: Some("Tu equipo".into()), origen: true, ..Default::default() });
    g.aristas = aristas;
    g
}
