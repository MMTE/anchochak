#[allow(unused_imports)]
use anchoochak_kit::model::{cache_dir, resolve, IDS, URL_BASE};

#[test]
fn ids_are_complete_and_deduped() {
    assert_eq!(IDS.len(), IDS.iter().collect::<std::collections::HashSet<_>>().len());
    assert!(IDS.contains(&"en-fa"));
    assert!(IDS.contains(&"fa"));
}

#[test]
fn unknown_id_errors_with_hint() {
    let msg = resolve("xx").unwrap_err();
    assert!(msg.contains("unknown model id 'xx'"), "{msg}");
    assert!(msg.contains("en-fa"), "{msg}"); // lists valid ids
}

#[test]
#[ignore] // network + ~37 MB
fn en_fa_downloads_and_resolves() {
    let r = resolve("en-fa").unwrap();
    assert!(r.asr.is_file() && r.vad.is_file() && r.para.is_some());
    assert!(cache_dir().join("en-fa.tzf").exists());
}
