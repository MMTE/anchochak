use clap::Parser;

#[derive(Parser)]
#[command(name = "anchoochak-server", version, about = "OpenAI-compatible STT server (tinyasr)")]
struct Args {
    #[arg(long, default_value_t = 8080)]
    port: u16,
    #[arg(long, default_value = "en-fa")]
    model: String,
    #[arg(long)]
    token: Option<String>,
    #[arg(long, default_value_t = 100)]
    max_body_mb: usize,
}

#[tokio::main]
async fn main() {
    let a = Args::parse();
    anchoochak_server::run(anchoochak_server::Config {
        port: a.port,
        model: a.model,
        token: a.token,
        max_body_bytes: a.max_body_mb * 1024 * 1024,
    })
    .await;
}
