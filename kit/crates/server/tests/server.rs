use axum::body::Body;
use axum::http::{header, StatusCode};
use tower::ServiceExt;

fn app_limited(token: Option<&str>, max_body_bytes: usize) -> axum::Router {
    anchoochak_server::test_app(anchoochak_server::Config {
        host: "127.0.0.1".into(),
        port: 0,
        model: "en-fa".into(),
        token: token.map(str::to_string),
        max_body_bytes,
    })
}

fn app(token: Option<&str>) -> axum::Router {
    app_limited(token, 1024 * 1024)
}

#[tokio::test]
async fn health_ok() {
    let r = app(None)
        .oneshot(axum::http::Request::builder().uri("/health").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(r.status(), StatusCode::OK);
    let b = axum::body::to_bytes(r.into_body(), usize::MAX).await.unwrap();
    assert_eq!(&b[..], br#"{"ok":true,"model":"en-fa"}"#);
}

#[tokio::test]
async fn auth_enforced_and_json_errors() {
    let req = axum::http::Request::builder()
        .method("POST")
        .uri("/v1/audio/transcriptions")
        .header(header::CONTENT_TYPE, "multipart/form-data; boundary=x")
        .body(Body::from("--x--\r\n"))
        .unwrap();
    let r = app(Some("s3cret")).oneshot(req).await.unwrap();
    assert_eq!(r.status(), StatusCode::UNAUTHORIZED);
    let b = axum::body::to_bytes(r.into_body(), usize::MAX).await.unwrap();
    assert!(b.starts_with(br#"{"error"#), "{:?}", String::from_utf8_lossy(&b));

    let req = axum::http::Request::builder()
        .method("POST")
        .uri("/v1/audio/transcriptions")
        .header(header::AUTHORIZATION, "Bearer s3cret")
        .header(header::CONTENT_TYPE, "multipart/form-data; boundary=x")
        .body(Body::from("--x--\r\n"))
        .unwrap();
    let r = app(Some("s3cret")).oneshot(req).await.unwrap();
    assert_eq!(r.status(), StatusCode::BAD_REQUEST); // no file field
}

#[tokio::test]
async fn oversized_body_is_413() {
    let big = vec![b'x'; 2 * 1024 * 1024];
    let req = axum::http::Request::builder()
        .method("POST")
        .uri("/v1/audio/transcriptions")
        .header(header::CONTENT_TYPE, "multipart/form-data; boundary=x")
        .body(Body::from(big))
        .unwrap();
    let r = app(None).oneshot(req).await.unwrap();
    assert_eq!(r.status(), StatusCode::PAYLOAD_TOO_LARGE);
}

#[tokio::test]
async fn unauthenticated_oversized_body_is_401_not_413() {
    // token configured, 2 MB body, no auth header: rejected before the body is read
    let big = vec![b'x'; 2 * 1024 * 1024];
    let req = axum::http::Request::builder()
        .method("POST")
        .uri("/v1/audio/transcriptions")
        .header(header::CONTENT_TYPE, "multipart/form-data; boundary=x")
        .body(Body::from(big))
        .unwrap();
    let r = app(Some("s3cret")).oneshot(req).await.unwrap();
    assert_eq!(r.status(), StatusCode::UNAUTHORIZED);
    let b = axum::body::to_bytes(r.into_body(), usize::MAX).await.unwrap();
    assert!(b.starts_with(br#"{"error"#), "{:?}", String::from_utf8_lossy(&b));
}

/// Valid multipart body with the given field contents.
fn multipart_body(boundary: &str, fields: &[(&str, &[u8])]) -> Vec<u8> {
    let mut b = Vec::new();
    for (name, value) in fields {
        b.extend_from_slice(
            format!("--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"; filename=\"{name}\"\r\n\r\n")
                .as_bytes(),
        );
        b.extend_from_slice(value);
        b.extend_from_slice(b"\r\n");
    }
    b.extend_from_slice(format!("--{boundary}--\r\n").as_bytes());
    b
}

fn post_body(body: Vec<u8>) -> axum::http::Request<Body> {
    axum::http::Request::builder()
        .method("POST")
        .uri("/v1/audio/transcriptions")
        .header(header::CONTENT_TYPE, "multipart/form-data; boundary=BOUND")
        .body(Body::from(body))
        .unwrap()
}

// C1 regression: over axum-core's 2 MiB default but under --max-body-mb 3.
// Extensions dropped when rebuilding the request used to make Multipart hit
// the 2 MiB default and the request died as a bogus 400/missing-field.
#[tokio::test]
async fn body_above_2mib_below_limit_reaches_worker() {
    let payload = vec![b'z'; 2_500_000]; // ~2.5 MB of garbage "audio"
    let body = multipart_body("BOUND", &[("model", b"xx"), ("file", &payload)]);
    let r = app_limited(None, 3 * 1024 * 1024).oneshot(post_body(body)).await.unwrap();
    assert_eq!(r.status(), StatusCode::INTERNAL_SERVER_ERROR);
    let b = axum::body::to_bytes(r.into_body(), usize::MAX).await.unwrap();
    let text = String::from_utf8_lossy(&b).to_string();
    assert!(text.contains("unknown model id 'xx'"), "{text}");
}

#[tokio::test]
async fn body_4mib_is_413_with_3mib_limit() {
    let payload = vec![b'z'; 4 * 1024 * 1024];
    let body = multipart_body("BOUND", &[("model", b"xx"), ("file", &payload)]);
    let r = app_limited(None, 3 * 1024 * 1024).oneshot(post_body(body)).await.unwrap();
    assert_eq!(r.status(), StatusCode::PAYLOAD_TOO_LARGE);
}

#[tokio::test]
async fn two_jobs_queue_not_deadlock() {
    // model 'xx' (unknown id): the worker errors without downloading a model
    let a = app(None);
    let req = |n: usize| {
        let body = multipart_body("x", &[("model", b"xx"), ("file", format!("junk{n}").as_bytes())]);
        axum::http::Request::builder()
            .method("POST")
            .uri("/v1/audio/transcriptions")
            .header(header::CONTENT_TYPE, "multipart/form-data; boundary=x")
            .body(Body::from(body))
            .unwrap()
    };
    let (r1, r2) = tokio::join!(a.clone().oneshot(req(1)), a.clone().oneshot(req(2)));
    for r in [r1, r2] {
        let r = r.unwrap();
        assert_eq!(r.status(), StatusCode::INTERNAL_SERVER_ERROR);
        let b = axum::body::to_bytes(r.into_body(), usize::MAX).await.unwrap();
        assert!(String::from_utf8_lossy(&b).contains("unknown model id 'xx'"));
    }
}
