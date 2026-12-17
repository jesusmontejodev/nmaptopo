//! Vista de árbol clásica (sin -a), con colores ANSI.
use crate::arbol::arbol;
use crate::parse::{Grafo, ORIGEN};
use crate::risk::Analisis;

struct C(bool);
impl C {
    fn p(&self, code: &str, s: &str) -> String {
        if self.0 { format!("\x1b[{code}m{s}\x1b[0m") } else { s.to_string() }
    }
}
fn rgb(p: f64) -> &'static str {
    if p >= 0.5 { "31" } else if p >= 0.25 { "38;5;208" } else if p > 0.0 { "33" } else { "32" }
}
fn pct(c: &C, p: f64) -> String {
    c.p(rgb(p), &format!("{:>3}%", (p * 100.0).round() as i32))
}
fn barra(c: &C, p: f64) -> String {
    let n = (p * 10.0).round() as usize;
    c.p(rgb(p), &format!("{}{}", "█".repeat(n), "░".repeat(10 - n)))
}

pub fn render(g: &Grafo, a: &Analisis, estado: &str, detalle: bool, color: bool) -> String {
    let c = C(color);
    let arb = arbol(&g.aristas);
    let mut out = vec![c.p("1", "Topología nmap") + &if estado.is_empty() { String::new() } else { format!("  {}", c.p("2", estado)) }, String::new()];

    fn nodo(c: &C, g: &Grafo, a: &Analisis, ip: &str) -> String {
        let (h, r) = (g.host(ip), &a.riesgo[ip]);
        if h.origen {
            return c.p("36;1", "◉ Tu equipo");
        }
        let nombre = match &h.nombre {
            Some(n) => format!("{} {}", c.p("1", n), c.p("2", ip)),
            None => c.p("1", ip),
        };
        let mut tags = vec![];
        if h.intermedio {
            tags.push(c.p("2", "(router intermedio)"));
        }
        if !h.puertos.is_empty() {
            tags.push(c.p("2", &h.puertos.iter().take(6).map(|p| p.puerto.to_string()).collect::<Vec<_>>().join(",")));
        }
        format!("{nombre}  {} {}  {}", barra(c, r.prob), pct(c, r.prob), tags.join(" "))
    }
    #[allow(clippy::too_many_arguments)]
    fn pinta(c: &C, g: &Grafo, a: &Analisis, arb: &crate::arbol::Arbol, ip: &str, pre: &str, ultimo: bool, raiz: bool, detalle: bool, out: &mut Vec<String>) {
        let n = nodo(c, g, a, ip);
        out.push(if raiz { n } else { format!("{pre}{}{n}", if ultimo { "└─ " } else { "├─ " }) });
        let hp = if raiz { pre.to_string() } else { format!("{pre}{}", if ultimo { "   " } else { "│  " }) };
        if detalle && !raiz {
            for f in &a.riesgo[ip].factores {
                out.push(format!("{hp}{}", c.p("2", &format!("   +{}% {}", (f.p * 100.0).round() as i32, f.motivo))));
            }
        }
        let hs = arb.hijos(ip);
        for (i, v) in hs.iter().enumerate() {
            pinta(c, g, a, arb, v, &hp, i == hs.len() - 1, false, detalle, out);
        }
    }
    pinta(&c, g, a, &arb, ORIGEN, "", true, true, detalle, &mut out);

    let gl = &a.global;
    out.push(String::new());
    out.push(format!(
        "{} {} {}   {}",
        c.p("1", "Prob. de fallo de la infraestructura:"),
        barra(&c, gl.total),
        pct(&c, gl.total),
        c.p("2", &format!("promedio por host {}%", (gl.promedio * 100.0).round() as i32))
    ));
    if !gl.criticos.is_empty() {
        out.push(c.p("1", "Más críticos:"));
        for ip in &gl.criticos {
            let (h, r) = (g.host(ip), &a.riesgo[ip]);
            let nom = h.nombre.clone().map(|n| format!("{n}{}", c.p("2", &format!(" {ip}")))).unwrap_or_else(|| ip.clone());
            out.push(format!("  {} {nom} {}", pct(&c, r.prob), c.p("2", &format!("— {}", r.factores.first().map(|f| f.motivo.as_str()).unwrap_or("")))));
        }
    }
    out.join("\n")
}
