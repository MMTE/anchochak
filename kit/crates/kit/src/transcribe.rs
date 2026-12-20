//! PCM in, tinyasr words out.
use crate::model::Resolved;
use tinyasr::{Event, Files, Models, Options};

pub fn transcribe(pcm: &[f32], res: &Resolved, beam: usize) -> Result<(Vec<tinyasr::Word>, String), String> {
    if pcm.len() < 640 { return Ok((vec![], String::new())); } // less than one 40 ms frame
    let asr = std::fs::read(&res.asr).map_err(|e| format!("{}: {e}", res.asr.display()))?;
    let vad = std::fs::read(&res.vad).map_err(|e| format!("{}: {e}", res.vad.display()))?;
    let mut models = Models::load(Files { asr: &asr, vad: &vad })
        .map_err(|e| format!("{}: {e}", res.asr.display()))?;
    if let Some(para) = &res.para {
        let bytes = std::fs::read(para).map_err(|e| format!("{}: {e}", para.display()))?;
        models.set_para(Some(&bytes)).map_err(|e| format!("{}: {e}", para.display()))?;
    }
    models.set_threads(std::thread::available_parallelism().map(|n| n.get()).unwrap_or(1));
    let mut t = tinyasr::Session::new(&models, &[], Options { beam, ..Default::default() });
    let mut words = Vec::new();
    for chunk in pcm.chunks(100_000) {
        for ev in t.push(chunk) { apply(&mut words, ev); }
    }
    for ev in t.finish() { apply(&mut words, ev); }
    let lang = if words.is_empty() { String::new() } else { t.lang().to_string() };
    Ok((words, lang))
}

fn apply(words: &mut Vec<tinyasr::Word>, ev: Event) {
    match ev {
        Event::Commit(ws) => words.extend(ws),
        Event::Replace(ws) => *words = ws,
        _ => {}
    }
}

/// Plain text: words joined with spaces, except `join` words (e.g. ZWNJ halves).
pub fn words_to_text(words: &[tinyasr::Word]) -> String {
    let mut s = String::new();
    for w in words {
        if !w.join && !s.is_empty() { s.push(' '); }
        s.push_str(&w.text);
    }
    s
}
