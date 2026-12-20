# Anchoochak (عنچوچک)

[![CI](https://github.com/MMTE/anchochak/actions/workflows/release.yml/badge.svg)](https://github.com/MMTE/anchochak/actions/workflows/release.yml)

Offline speech-to-text around [tinyasr](https://github.com/dkaraush/tinyasr) — a CLI, an OpenAI-compatible HTTP server, and prebuilt binaries. No cloud, no accounts: audio never leaves your machine.

## خلاصه (فارسی)

عنچوچک یک ابزار گفتار-به-متن آفلاین است که روی کتابخانه [tinyasr](https://github.com/dkaraush/tinyasr) ساخته شده و از فارسی پشتیبانی می‌کند. برای استفاده، یک باینری آماده از صفحه [Releases](https://github.com/MMTE/anchochak/releases) دانلود کنید. برای تبدیل ویس تلگرام کافی است فایل صوتی را ذخیره کنید و `./anchoochak voice.ogg` را اجرا کنید؛ متن روی صفحه چاپ می‌شود. همچنین می‌توانید سرور سازگار با API اوپن‌ای‌آی را با `anchoochak-server` اجرا کنید. جزئیات بیشتر در [مستندات](docs/cli.md) و بقیه پوشه `docs/`.

## What is tinyasr?

[tinyasr](https://github.com/dkaraush/tinyasr) is a Rust speech-recognition library with zero dependencies. Its INT4-quantized models are roughly 30–38 MiB each and cover 75 languages; it supports both streaming and file transcription, runs entirely on-device, ships a built-in Silero VAD, and adds punctuation and paragraphing via its `tinypar` model. Models live in the upstream repo's [`models/` directory](https://github.com/dkaraush/tinyasr/tree/main/models) (GPL-3.0). Benchmarks: [dkaraush.github.io/tinyasr/benchmark.html](https://dkaraush.github.io/tinyasr/benchmark.html) · live in-browser (WASM) demo: [dkaraush.github.io/tinyasr/web/](https://dkaraush.github.io/tinyasr/web/) · float32 training checkpoints on [HuggingFace](https://huggingface.co/TelegramMessenger/TinyASR) (training weights, not the runtime models Anchoochak downloads).

## Use it yourself

Download a binary from the [Releases](https://github.com/MMTE/anchochak/releases) page — archives contain both `anchoochak` and `anchoochak-server` plus a `USAGE.txt`. Then:

```sh
./anchoochak voice.ogg
```

The first run of a model id downloads the model (~37 MB) plus `silero_vad.onnx` and `tinypar.tpar` from the tinyasr repository into your OS cache directory; after that everything works offline. This makes it a natural fit for converting Telegram voice notes (`.ogg`) into text — see [docs/cli.md](docs/cli.md) for a walkthrough, batching, and the `--json` output format.

## Use it in your product

**Self-host the server.** `anchoochak-server` exposes `POST /v1/audio/transcriptions`, compatible with the OpenAI API — point your existing SDK or client at it by changing the base URL:

```python
from openai import OpenAI
client = OpenAI(base_url="http://localhost:8080/v1", api_key="any")
client.audio.transcriptions.create(model="en-fa", file=open("voice.ogg", "rb"))
```

```js
const res = await fetch("http://localhost:8080/v1/audio/transcriptions", {
  method: "POST",
  headers: { Authorization: "Bearer my-token" },
  body: formDataWithFile,
});
const { text } = await res.json();
```

```sh
curl -F file=@voice.ogg http://localhost:8080/v1/audio/transcriptions
```

If the server runs with `--token`, add `-H "Authorization: Bearer my-secret"`.

See [docs/server.md](docs/server.md) for flags, authentication, and a systemd unit.

**Use the `tinyasr` crate directly in Rust** (Anchoochak's [kit crate](kit/crates/kit/src/transcribe.rs) is a complete example):

```rust
use tinyasr::{Files, Models};

let mut models = Models::load(Files { asr: &asr_bytes, vad: &vad_bytes })?;
let mut t = tinyasr::Transcription::new(&models, &pcm, &[], beam);
while let Some(words) = t.next() { /* consume words */ }
```

A C API is available via `tinyasr.h` (`cargo build --release --features c-api` in the upstream repo).

**In the browser:** try the upstream [WASM demo](https://dkaraush.github.io/tinyasr/web/) — tinyasr compiles to WebAssembly for fully client-side transcription.

## Build from source

You need only a Rust toolchain; ffmpeg is optional (without it, only PCM16-LE 16 kHz mono WAV input works).

```sh
git clone https://github.com/MMTE/anchoochak
cd anchoochak
cargo build --release --manifest-path kit/Cargo.toml
```

Binaries land in `kit/target/release/`. Per-OS prerequisites and smoke tests: [docs/build.md](docs/build.md).

## The macOS assistant

A macOS dictation assistant — double-press the right ⌘ key to dictate, Persian-first — is planned in this repository under `mac/`. Until it lands, [docs/cli.md](docs/cli.md) and the server cover scripted and programmatic dictation.

## License

GPL-3.0 — see [LICENSE](LICENSE). The tinyasr models are also GPL-3.0.
