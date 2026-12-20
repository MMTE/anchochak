use std::process::Command;

fn bin() -> Command { Command::new(env!("CARGO_BIN_EXE_anchoochak")) }

#[test]
fn list_models_prints_ids() {
    let o = bin().arg("--list-models").output().unwrap();
    assert!(o.status.success());
    let s = String::from_utf8(o.stdout).unwrap();
    assert!(s.lines().any(|l| l == "en-fa"), "{s}");
}

#[test]
fn missing_input_and_unknown_model_error() {
    let o = bin().output().unwrap();
    assert_eq!(o.status.code(), Some(1));
    assert!(String::from_utf8(o.stderr).unwrap().contains("missing INPUT"));

    let o = bin().args(["--model", "xx", "whatever.ogg"]).output().unwrap();
    assert_eq!(o.status.code(), Some(1));
    assert!(String::from_utf8(o.stderr).unwrap().contains("unknown model id 'xx'"));
}
