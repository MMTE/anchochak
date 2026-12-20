use clap::Parser;

#[derive(Parser, Debug)]
#[command(name = "anchoochak", version, about = "Offline speech-to-text (tinyasr)")]
pub struct Cli {
    /// Audio file (any format with ffmpeg; 16 kHz mono WAV without)
    pub input: Option<String>,
    #[arg(short, long)] pub out: Option<String>,
    #[arg(short, long, default_value = "en-fa")] pub model: String,
    #[arg(long, default_value_t = 4)] pub beam: usize,
    #[arg(long)] pub json: bool,
    #[arg(long)] pub list_models: bool,
}

fn run(cli: Cli) -> Result<(), String> {
    if cli.list_models { println!("{}", anchoochak_kit::model::IDS.join("\n")); return Ok(()); }
    let input = cli.input.ok_or("missing INPUT (see --help)")?;
    let res = anchoochak_kit::model::resolve(&cli.model)?;
    let pcm = anchoochak_kit::audio::decode_bytes(&std::fs::read(&input).map_err(|e| format!("{input}: {e}"))?)?;
    let (words, lang) = anchoochak_kit::transcribe::transcribe(&pcm, &res, cli.beam)?;
    let text = anchoochak_kit::transcribe::words_to_text(&words);
    if cli.json {
        let words: Vec<_> = words.iter().map(|w| serde_json::json!({
            "text": w.text, "start": w.start, "end": w.end, "join": w.join })).collect();
        println!("{}", serde_json::json!({ "text": text, "words": words, "language": lang }));
    } else if let Some(o) = cli.out {
        std::fs::write(&o, &text).map_err(|e| format!("{o}: {e}"))?;
    } else { println!("{text}"); }
    Ok(())
}

fn main() {
    let cli = Cli::parse();
    if let Err(e) = run(cli) { eprintln!("error: {e}"); std::process::exit(1); }
}
