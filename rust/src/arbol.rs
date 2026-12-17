//! Árbol de la topología: BFS desde el escáner. Un host cuelga del primero que lo alcanza.
use crate::parse::ORIGEN;
use std::collections::{HashMap, HashSet, VecDeque};

#[derive(Default)]
pub struct Arbol {
    /// Nodos en el orden en que se visitan (el orden fija el dibujo).
    pub orden: Vec<String>,
    pub hijos: HashMap<String, Vec<String>>,
}

impl Arbol {
    pub fn hijos(&self, ip: &str) -> &[String] {
        self.hijos.get(ip).map(|v| v.as_slice()).unwrap_or(&[])
    }
}

pub fn arbol(aristas: &[(String, String)]) -> Arbol {
    let mut ady: HashMap<&str, Vec<&str>> = HashMap::new();
    for (a, b) in aristas {
        ady.entry(a).or_default().push(b);
    }
    let mut visto: HashSet<String> = HashSet::from([ORIGEN.to_string()]);
    let mut cola = VecDeque::from([ORIGEN.to_string()]);
    let mut arb = Arbol::default();
    while let Some(u) = cola.pop_front() {
        let hs: Vec<String> = ady.get(u.as_str()).into_iter().flatten().filter(|v| !visto.contains(**v)).map(|v| v.to_string()).collect();
        let mut unicos = vec![];
        for v in hs {
            if visto.insert(v.clone()) {
                unicos.push(v);
            }
        }
        cola.extend(unicos.iter().cloned());
        arb.orden.push(u.clone());
        arb.hijos.insert(u, unicos);
    }
    arb
}
