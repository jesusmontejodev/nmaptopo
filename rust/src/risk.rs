//! Probabilidad de fallo (heurística explicable, no estadística real).
//! Por host: P = 1 - prod(1 - p_i). Infraestructura: P = 1 - prod(1 - P_host).
use crate::parse::{Grafo, ORIGEN};
use std::collections::{HashMap, HashSet, VecDeque};

#[derive(Clone, Debug)]
pub struct Factor {
    pub p: f64,
    pub motivo: String,
}
#[derive(Clone, Debug, Default)]
pub struct Riesgo {
    pub prob: f64,
    pub factores: Vec<Factor>,
    pub impacto: usize,
}
#[derive(Clone, Debug, Default)]
pub struct Global {
    pub total: f64,
    pub promedio: f64,
    pub criticos: Vec<String>,
}
#[derive(Clone, Debug, Default)]
pub struct Analisis {
    pub riesgo: HashMap<String, Riesgo>,
    pub global: Global,
}

fn servicio(s: &str) -> Option<(f64, &'static str)> {
    Some(match s {
        "telnet" => (0.30, "Telnet abierto (sin cifrado)"),
        "ftp" => (0.18, "FTP abierto (credenciales en claro)"),
        "microsoft-ds" => (0.22, "SMB expuesto"),
        "netbios-ssn" => (0.12, "NetBIOS expuesto"),
        "ms-wbt-server" => (0.20, "RDP expuesto"),
        "vnc" => (0.20, "VNC expuesto"),
        "mysql" => (0.12, "MySQL accesible en red"),
        "postgresql" => (0.12, "PostgreSQL accesible en red"),
        "ms-sql-s" => (0.14, "SQL Server accesible en red"),
        "mongodb" => (0.18, "MongoDB accesible en red"),
        "redis" => (0.20, "Redis accesible en red"),
        "snmp" => (0.10, "SNMP expuesto"),
        "rpcbind" => (0.08, "rpcbind expuesto"),
        "http" => (0.04, "HTTP sin TLS"),
        _ => return None,
    })
}
const SO_OBSOLETOS: [&str; 9] = [
    "windows xp", "windows 7", "windows server 2003", "windows server 2008", "windows vista", "linux 2.", "linux 3.", "freebsd 8", "freebsd 9",
];

fn combinar(ps: impl Iterator<Item = f64>) -> f64 {
    1.0 - ps.fold(1.0, |q, p| q * (1.0 - p))
}
fn r3(x: f64) -> f64 {
    (x * 1000.0).round() / 1000.0
}
fn alcanzables(adj: &HashMap<&str, Vec<&str>>, ini: &str, quitado: Option<&str>) -> HashSet<String> {
    let mut vistos: HashSet<String> = HashSet::from([ini.to_string()]);
    let mut cola = VecDeque::from([ini.to_string()]);
    while let Some(u) = cola.pop_front() {
        for v in adj.get(u.as_str()).into_iter().flatten() {
            if Some(*v) != quitado && vistos.insert(v.to_string()) {
                cola.push_back(v.to_string());
            }
        }
    }
    vistos
}

pub fn analizar(g: &Grafo) -> Analisis {
    let mut adj: HashMap<&str, Vec<&str>> = HashMap::new();
    for (a, b) in &g.aristas {
        adj.entry(a).or_default().push(b);
        adj.entry(b).or_default().push(a);
    }
    let base = alcanzables(&adj, ORIGEN, None);
    let mut riesgo = HashMap::new();
    for ip in &g.orden {
        let h = g.host(ip);
        if h.origen {
            riesgo.insert(ip.clone(), Riesgo::default());
            continue;
        }
        let mut f: Vec<(f64, String)> = vec![];
        for p in &h.puertos {
            if let Some((pr, m)) = servicio(&p.servicio) {
                f.push((pr, format!("{m} (:{})", p.puerto)));
            }
        }
        if h.puertos.len() > 5 {
            f.push(((0.05 + 0.01 * (h.puertos.len() - 5) as f64).min(0.25), format!("Superficie grande ({} puertos)", h.puertos.len())));
        }
        let so = h.so.to_lowercase();
        if SO_OBSOLETOS.iter().any(|k| so.contains(k)) {
            f.push((0.30, format!("SO obsoleto ({})", h.so)));
        }
        let sin = alcanzables(&adj, ORIGEN, Some(ip));
        let perdidos = base.iter().filter(|x| !sin.contains(*x) && *x != ip).count();
        if perdidos > 0 {
            f.push(((0.04 * perdidos as f64).min(0.2), format!("Punto único de fallo: {perdidos} equipo(s) dependen de él")));
        }
        if h.intermedio && h.puertos.is_empty() {
            f.push((0.05, "Router intermedio sin visibilidad".into()));
        }
        f.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap());
        riesgo.insert(
            ip.clone(),
            Riesgo {
                prob: r3(combinar(f.iter().map(|x| x.0))),
                impacto: perdidos,
                factores: f.into_iter().map(|(p, motivo)| Factor { p, motivo }).collect(),
            },
        );
    }
    let reales: Vec<&String> = g.orden.iter().filter(|ip| !g.host(ip).origen).collect();
    let probs: Vec<f64> = reales.iter().map(|ip| riesgo[*ip].prob).collect();
    let mut crit: Vec<&&String> = reales.iter().filter(|ip| riesgo[**ip].prob > 0.0).collect();
    let score = |ip: &&&String| riesgo[**ip].prob * (1.0 + riesgo[**ip].impacto as f64);
    crit.sort_by(|a, b| score(b).partial_cmp(&score(a)).unwrap());
    let global = Global {
        total: if probs.is_empty() { 0.0 } else { r3(combinar(probs.iter().cloned())) },
        promedio: if probs.is_empty() { 0.0 } else { r3(probs.iter().sum::<f64>() / probs.len() as f64) },
        criticos: crit.iter().take(5).map(|ip| (***ip).clone()).collect(),
    };
    Analisis { riesgo, global }
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::parse::parsear;

    const DEMO: &str = include_str!("../data/demo.xml");

    #[test]
    fn riesgo_global_del_ejemplo() {
        let g = parsear(DEMO);
        let a = analizar(&g);
        assert_eq!(a.global.total, 0.905);
        assert_eq!(a.global.criticos[0], "192.168.1.1"); // el router: Telnet + punto único de fallo
        assert_eq!(a.riesgo["192.168.1.30"].prob, 0.0); // el portátil sin puertos no tiene riesgo
    }

    #[test]
    fn el_router_es_punto_unico_de_fallo() {
        let g = parsear(DEMO);
        let a = analizar(&g);
        assert!(a.riesgo["192.168.1.1"].impacto >= 5);
        assert!(a.riesgo["192.168.1.1"].factores.iter().any(|f| f.motivo.contains("Telnet")));
    }

    #[test]
    fn xml_incompleto_ignora_el_host_a_medias() {
        let corto = &DEMO[..DEMO.rfind("</host>").unwrap() + 3]; // corta dentro del último </host>
        let g = parsear(corto);
        assert_eq!(g.orden.iter().filter(|ip| !g.host(ip).origen && !g.host(ip).intermedio).count(), 6);
    }

    #[test]
    fn sin_traceroute_todo_cuelga_del_escaner() {
        let g = parsear(r#"<nmaprun><host><status state="up"/><address addr="10.0.0.5" addrtype="ipv4"/></host></nmaprun>"#);
        assert_eq!(g.aristas, vec![("scanner".to_string(), "10.0.0.5".to_string())]);
    }
}
