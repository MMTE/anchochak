use clap::Parser;

#[derive(Parser)]
#[command(name = "anchoochak-server", version, about = "OpenAI-compatible STT server (tinyasr)")]
struct Args {
    #[arg(long, default_value = "127.0.0.1")]
    host: String,
    #[arg(long, default_value_t = 8080)]
    port: u16,
    #[arg(long, default_value = "en-fa")]
    model: String,
    #[arg(long)]
    token: Option<String>,
    #[arg(long, conflicts_with = "token")]
    token_file: Option<String>,
    #[arg(long, default_value_t = 100)]
    max_body_mb: usize,
}

#[tokio::main]
async fn main() {
    let a = Args::parse();
    let token = match (a.token, a.token_file) {
        (Some(t), None) => Some(t),
        (None, Some(p)) => match std::fs::read_to_string(&p) {
            Ok(t) => Some(t.trim_end_matches(['\n', '\r']).to_string()),
            Err(e) => {
                eprintln!("error: cannot read --token-file {p}: {e}");
                std::process::exit(1);
            }
        },
        // clap's conflicts_with already rejects both together
        (Some(_), Some(_)) => unreachable!(),
        (None, None) => None,
    };
    anchoochak_server::run(anchoochak_server::Config {
        host: a.host,
        port: a.port,
        model: a.model,
        token,
        max_body_bytes: a.max_body_mb * 1024 * 1024,
    })
    .await;
}
