//! Model resolution: id or path → local files, downloaded once.
use std::path::{Path, PathBuf};

pub const URL_BASE: &str =
    "https://raw.githubusercontent.com/dkaraush/tinyasr/529f4b15dcef77c7f05787aa0f056b9a29fc5dc5/models/";

/// Recognizer ids (file `{id}.tzf.gz` upstream), from tinyasr's models/ dir at the pinned rev.
pub const IDS: &[&str] = &[
    "am", "ar", "be", "bg-sr-hr-bs-sl-mk", "bn", "el", "en-es-it-pt", "en-fa", "en-km",
    "en-ru-uk", "fa", "fr-de", "gu-bn-pa-si-or-as", "he", "hi-mr-ur", "hu-fi-et", "id-ms",
    "ja", "ka-hy", "kk-ky", "ko", "ku", "lt-lv", "mn", "my", "nl-sv-no-da-is-af", "pl-cs-sk",
    "ro-sq", "ta-te-kn-ml", "tg", "th-lo", "tk", "tr-az", "tt-ba", "uz", "vi", "yue", "zh",
];

#[derive(Debug)]
pub struct Resolved {
    pub asr: PathBuf,
    pub vad: PathBuf,
    pub para: Option<PathBuf>,
}

pub fn cache_dir() -> PathBuf {
    dirs::cache_dir().unwrap_or_else(|| PathBuf::from(".")).join("anchoochak")
}

pub fn resolve(model: &str) -> Result<Resolved, String> {
    let dir = cache_dir();
    std::fs::create_dir_all(&dir).map_err(|e| format!("cannot create {}: {e}", dir.display()))?;
    let vad = dir.join("silero_vad.onnx");
    let para = dir.join("tinypar.tpar");
    let asr = if let Some(id) = IDS.iter().find(|i| **i == model) {
        let p = dir.join(format!("{id}.tzf"));
        if !p.is_file() { download_gz(&format!("{URL_BASE}{id}.tzf.gz"), &p)?; }
        p
    } else if Path::new(model).is_file() {
        PathBuf::from(model)
    } else {
        return Err(format!("unknown model id '{model}'. Valid ids: {}. Or pass a path to a .tzf file", IDS.join(", ")));
    };
    if !vad.is_file() { download_gz(&format!("{URL_BASE}silero_vad.onnx.gz"), &vad)?; }
    if !para.is_file() { download_gz(&format!("{URL_BASE}tinypar.tpar.gz"), &para)?; }
    Ok(Resolved { asr, vad, para: Some(para) })
}

fn download_gz(url: &str, dest: &Path) -> Result<(), String> {
    eprintln!("downloading {} -> {}", url.rsplit('/').next().unwrap_or(url), dest.display());
    let part = dest.with_extension("part");
    let resp = ureq::get(url).call().map_err(|e| format!("{url}: {e}"))?;
    let mut gz = flate2::read::GzDecoder::new(resp.into_reader());
    let mut out = std::fs::File::create(&part).map_err(|e| format!("{}: {e}", part.display()))?;
    std::io::copy(&mut gz, &mut out).map_err(|e| format!("{url}: {e}"))?;
    drop(out);
    std::fs::rename(&part, dest).map_err(|e| format!("{}: {e}", dest.display()))?;
    Ok(())
}
