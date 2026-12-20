use axum::body::Body;
use axum::http::{header, StatusCode};
use tower::ServiceExt;

fn app(token: Option<&str>) -> axum::Router {
    anchoochak_server::test_app(anchoochak_server::Config {
        port: 0,
        model: "en-fa".into(),
        token: token.map(str::to_string),
        max_body_bytes: 1024 * 1024,
    })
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

#[tokio::test]
async fn two_jobs_queue_not_deadlock() {
    let a = app(None);
    let req = |n: usize| {
        axum::http::Request::builder()
            .method("POST")
            .uri("/v1/audio/transcriptions")
            .header(header::CONTENT_TYPE, "multipart/form-data; boundary=x")
            .body(Body::from(format!(
                "--x\r\nContent-Disposition: form-data; name=\"file\"; filename=\"f{n}\"\r\n\r\njunkjunkjunk\r\n--x--\r\n"
            )))
            .unwrap()
    };
    let (r1, r2) = tokio::join!(a.clone().oneshot(req(1)), a.clone().oneshot(req(2)));
    for r in [r1, r2] {
        let r = r.unwrap();
        assert!(r.status() == StatusCode::INTERNAL_SERVER_ERROR || r.status() == StatusCode::OK);
    }
}
