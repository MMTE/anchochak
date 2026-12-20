use anchoochak_kit::model::resolve;
use anchoochak_kit::transcribe::transcribe;

#[test]
fn empty_audio_gives_empty_words() {
    let res = anchoochak_kit::model::Resolved {
        asr: "nope.tzf".into(), vad: "nope.onnx".into(), para: None,
    };
    // empty audio must short-circuit before any model load
    assert_eq!(transcribe(&[], &res, 4).unwrap().0, vec![]);
    assert_eq!(transcribe(&[0.0; 100], &res, 4).unwrap().0, vec![]);
}

#[test]
#[ignore] // downloads en-fa (~37 MB) first run; ~seconds on Apple Silicon
fn noruz_wav_transcribes_persian() {
    let res = resolve("en-fa").unwrap();
    let pcm = anchoochak_kit::audio::decode_bytes(
        &std::fs::read("tests/fixtures/noruz.wav").unwrap()).unwrap();
    let (words, lang) = transcribe(&pcm, &res, 4).unwrap();
    assert!(!words.is_empty());
    assert!(!lang.is_empty());
    let text = anchoochak_kit::transcribe::words_to_text(&words);
    assert!(!text.is_empty());
}
