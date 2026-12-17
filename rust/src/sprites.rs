//! Sprites minimalistas (dibujados en static/editor.html, 12x12). K = negro, a/g = luz (toma el color del riesgo), . = transparente.
pub const ALTO_MIN: usize = 5;

const PC: [&str; 12] = ["............", "............", "............", "...KKKKK....", "...KaaKK....", "..KKKKKK....", "............", "............", "............", "............", "............", "............"];
const ROUTER: [&str; 12] = ["............", "............", "............", "...K..K.....", "...KKKK.....", "............", "............", "............", "............", "............", "............", "............"];
const SWITCH: [&str; 12] = ["............", "............", "............", "............", "............", "...KKKKK....", "...KaKaK....", "............", "............", "............", "............", "............"];
const SERVIDOR: [&str; 12] = ["............", "............", "............", "...KKKK.....", "...K.KK.....", "...K.KK.....", "...KKKK.....", "............", "............", "............", "............", "............"];

/// Quita las filas y columnas totalmente transparentes de los bordes.
pub fn recortar(filas: &[&str]) -> Vec<String> {
    let m: Vec<Vec<char>> = filas.iter().map(|f| f.chars().collect()).collect();
    let ys: Vec<usize> = (0..m.len()).filter(|&j| m[j].iter().any(|&c| c != '.')).collect();
    if ys.is_empty() {
        return filas.iter().map(|s| s.to_string()).collect();
    }
    let xs: Vec<usize> = (0..m[0].len()).filter(|&i| m.iter().any(|f| f[i] != '.')).collect();
    let (x0, x1) = (xs[0], xs[xs.len() - 1]);
    m[ys[0]..=ys[ys.len() - 1]].iter().map(|f| f[x0..=x1].iter().collect()).collect()
}

pub fn sprite(nombre: &str) -> Vec<String> {
    recortar(match nombre {
        "router" => &ROUTER,
        "switch" => &SWITCH,
        "servidor" => &SERVIDOR,
        _ => &PC,
    })
}

pub fn alto_maximo() -> usize {
    ["pc", "router", "switch", "servidor"].iter().map(|s| sprite(s).len()).max().unwrap_or(0).max(ALTO_MIN)
}
