//! OpenAI-compatible transcription server around tinyasr.
use axum::body::Body;
use axum::extract::FromRequest;
use axum::extract::Multipart;
use axum::http::{header, Request, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use std::collections::HashMap;
use std::sync::mpsc;

pub struct Config {
    pub host: String,
    pub port: u16,
    pub model: String,
    pub token: Option<String>,
    pub max_body_bytes: usize,
}

struct Job {
    audio: Vec<u8>,
    model: String,
    reply: tokio::sync::oneshot::Sender<Result<(Vec<tinyasr::Word>, String), String>>,
}

pub fn test_app(cfg: Config) -> Router {
    app(cfg)
}

struct AppState {
    tx: mpsc::Sender<Job>,
    default_model: String,
    auth: Option<String>,
    limit: usize,
}

fn app(cfg: Config) -> Router {
    let (tx, rx) = mpsc::channel::<Job>();
    std::thread::spawn(move || worker(rx)); // one thread owns all Models
    let limit = cfg.max_body_bytes;
    let state = std::sync::Arc::new(AppState {
        tx,
        default_model: cfg.model.clone(),
        auth: cfg.token,
        limit,
    });
    Router::new()
        .route("/health", get(health))
        .route("/v1/audio/transcriptions", post(transcribe))
        .layer(axum::extract::DefaultBodyLimit::max(limit))
        .with_state(state)
}

async fn health(axum::extract::State(s): axum::extract::State<std::sync::Arc<AppState>>) -> Response {
    // serde_json reorders keys; emit the exact shape ourselves
    (
        [(header::CONTENT_TYPE, "application/json")],
        format!(r#"{{"ok":true,"model":"{}"}}"#, s.default_model),
    )
        .into_response()
}

async fn transcribe(
    axum::extract::State(s): axum::extract::State<std::sync::Arc<AppState>>,
    request: axum::extract::Request,
) -> Response {
    // Keep the whole request (extensions carry DefaultBodyLimit for Multipart::from_request).
    let (parts, body) = request.into_parts();
    // Authenticate BEFORE reading the body: unauthenticated oversized requests get 401, not 413
    if let Some(t) = &s.auth {
        let ok = parts
            .headers
            .get(header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            == Some(&format!("Bearer {t}"));
        if !ok {
            return err(StatusCode::UNAUTHORIZED, "missing or invalid bearer token");
        }
    }
    let body = match axum::body::to_bytes(body, s.limit).await {
        Ok(b) => b,
        Err(_) => return err(StatusCode::PAYLOAD_TOO_LARGE, "request body exceeds the size limit"),
    };
    let mut multipart = match Multipart::from_request(Request::from_parts(parts, Body::from(body)), &()).await {
        Ok(m) => m,
        Err(e) => return err(e.status(), &e.body_text()),
    };
    let mut audio: Option<Vec<u8>> = None;
    let mut model = s.default_model.clone();
    loop {
        let field = match multipart.next_field().await {
            Ok(Some(f)) => f,
            Ok(None) => break,
            Err(e) => return err(StatusCode::BAD_REQUEST, &format!("reading multipart body: {e}")),
        };
        match field.name().unwrap_or("") {
            "file" => match field.bytes().await {
                Ok(b) => audio = Some(b.to_vec()),
                Err(e) => return err(StatusCode::BAD_REQUEST, &format!("reading file field: {e}")),
            },
            "model" => {
                if let Ok(v) = field.text().await {
                    model = v;
                }
            }
            _ => {} // "language" and friends: accepted, ignored
        }
    }
    let Some(audio) = audio.filter(|a| !a.is_empty()) else {
        return err(StatusCode::BAD_REQUEST, "missing required multipart field 'file'");
    };
    let (rtx, rrx) = tokio::sync::oneshot::channel();
    if s.tx.send(Job { audio, model, reply: rtx }).is_err() {
        return err(StatusCode::INTERNAL_SERVER_ERROR, "worker is gone");
    }
    match rrx.await {
        Ok(Ok((words, _lang))) => Json(serde_json::json!({
            "text": anchoochak_kit::transcribe::words_to_text(&words)
        }))
        .into_response(),
        Ok(Err(e)) => err(StatusCode::INTERNAL_SERVER_ERROR, &e),
        Err(_) => err(StatusCode::INTERNAL_SERVER_ERROR, "worker dropped the job"),
    }
}

fn err(status: StatusCode, msg: &str) -> Response {
    (status, Json(serde_json::json!({"error": {"message": msg}}))).into_response()
}

fn worker(rx: mpsc::Receiver<Job>) {
    let mut models: HashMap<String, anchoochak_kit::model::Resolved> = HashMap::new();
    while let Ok(job) = rx.recv() {
        let r = (|| -> Result<(Vec<tinyasr::Word>, String), String> {
            let res = match models.get(&job.model) {
                Some(r) => r,
                None => {
                    let r = anchoochak_kit::model::resolve(&job.model)?;
                    models.insert(job.model.clone(), r);
                    models.get(&job.model).unwrap()
                }
            };
            let pcm = anchoochak_kit::audio::decode_bytes(&job.audio)?;
            anchoochak_kit::transcribe::transcribe(&pcm, res, 4)
        })();
        let _ = job.reply.send(r);
    }
}

pub async fn run(cfg: Config) {
    // Validate and (first run) download the model before binding, so failures
    // are visible at startup instead of inside a request.
    match anchoochak_kit::model::resolve(&cfg.model) {
        Ok(res) => eprintln!("model ready: {}", res.asr.display()),
        Err(e) => {
            eprintln!("error: {e}");
            std::process::exit(1);
        }
    }
    let listener = tokio::net::TcpListener::bind((cfg.host.as_str(), cfg.port)).await.expect("bind");
    eprintln!("anchoochak-server on {}:{} (model {})", cfg.host, cfg.port, cfg.model);
    axum::serve(listener, app(cfg)).await.expect("serve");
}
