//! Pantalla completa para el modo en vivo: se restaura sola al salir (también con Ctrl+C o `q`).
use crossterm::{
    cursor,
    event::{self, Event, KeyCode, KeyEventKind, KeyModifiers},
    execute, queue,
    style::Print,
    terminal::{self, ClearType},
};
use std::io::{stdout, Write};
use std::time::Duration;

pub struct Pantalla;

impl Pantalla {
    pub fn entrar() -> std::io::Result<Self> {
        terminal::enable_raw_mode()?;
        execute!(stdout(), terminal::EnterAlternateScreen, cursor::Hide)?;
        Ok(Pantalla)
    }
    pub fn tam() -> (usize, usize) {
        terminal::size().map(|(c, r)| (c as usize, r as usize)).unwrap_or((100, 40))
    }
    pub fn dibujar(&self, lineas: &[String]) {
        let mut o = stdout().lock();
        let filas = Self::tam().1;
        for (y, l) in lineas.iter().take(filas).enumerate() {
            let _ = queue!(o, cursor::MoveTo(0, y as u16), Print(l), terminal::Clear(ClearType::UntilNewLine));
        }
        if lineas.len() < filas {
            let _ = queue!(o, cursor::MoveTo(0, lineas.len() as u16), terminal::Clear(ClearType::FromCursorDown));
        }
        let _ = o.flush();
    }
    /// Espera `espera` (o menos) y devuelve true si se pidió salir: `q`, `Esc` o Ctrl+C.
    pub fn quiere_salir(&self, espera: Duration) -> bool {
        if event::poll(espera).unwrap_or(false) {
            if let Ok(Event::Key(k)) = event::read() {
                if k.kind == KeyEventKind::Press {
                    return matches!(k.code, KeyCode::Char('q') | KeyCode::Esc) || (k.code == KeyCode::Char('c') && k.modifiers.contains(KeyModifiers::CONTROL));
                }
            }
        }
        false
    }
}

impl Drop for Pantalla {
    fn drop(&mut self) {
        let _ = execute!(stdout(), cursor::Show, terminal::LeaveAlternateScreen);
        let _ = terminal::disable_raw_mode();
    }
}
