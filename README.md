<p align="center">
  <img src="assets/mascot.png" width="132" alt="Anchoochak mascot — the waving baboon">
</p>

<h1 align="center">Anchoochak (عنچوچک)</h1>

<p align="center">
  <strong>Offline speech-to-text — a CLI, an OpenAI-compatible server, and prebuilt binaries.</strong><br>
  No cloud, no accounts: audio never leaves your machine.
</p>

<p align="center">
  Language: <strong>English</strong> | <a href="#فارسی">فارسی</a>
</p>

<p align="center">
  <a href="https://github.com/MMTE/anchochak/releases"><img src="https://img.shields.io/github/v/release/MMTE/anchochak?style=flat&colorA=222222&colorB=1F6FEB" alt="release"></a>
  <a href="https://github.com/MMTE/anchochak/actions/workflows/release.yml"><img src="https://img.shields.io/github/actions/workflow/status/MMTE/anchochak/release.yml?style=flat&colorA=222222&colorB=3FB950" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/MMTE/anchochak?style=flat&colorA=222222&colorB=58A6FF" alt="License"></a>
  <a href="https://www.rust-lang.org"><img src="https://img.shields.io/badge/Rust-DEA584?style=flat&colorA=222222&logo=rust&logoColor=white" alt="Rust"></a>
  <a href="https://github.com/MMTE/anchochak/releases"><img src="https://img.shields.io/badge/platforms-linux%20%C2%B7%20macos%20%C2%B7%20windows-8B949E?style=flat&colorA=222222" alt="platforms"></a>
</p>

<p align="center">
  Built around <a href="https://github.com/dkaraush/tinyasr">tinyasr</a> by <a href="https://github.com/dkaraush">@dkaraush</a>
</p>

**75** languages · **~37 MB** per model · **0** network calls after first download · **1** worker, queue-ordered.

## Install

Download for your platform from the [Releases](https://github.com/MMTE/anchochak/releases) page, or copy-paste:

**Linux (x86_64)**

```sh
curl -fsSL https://github.com/MMTE/anchochak/releases/latest/download/anchoochak-linux-amd64.tar.gz | tar xz
sudo apt install ffmpeg        # for anything beyond raw WAV
./anchoochak voice.ogg
```

> Prebuilt Linux binaries need glibc ≥ 2.39 (Debian 13, Ubuntu 24.04+). On older releases, [build from source](docs/build.md) — two commands.

**Linux (arm64)**

```sh
curl -fsSL https://github.com/MMTE/anchochak/releases/latest/download/anchoochak-linux-arm64.tar.gz | tar xz
```

**macOS (Apple Silicon)**

```sh
curl -fsSL https://github.com/MMTE/anchochak/releases/latest/download/anchoochak-macos-arm64.tar.gz | tar xz
xattr -d com.apple.quarantine anchoochak anchoochak-server   # unsigned binaries
brew install ffmpeg
./anchoochak voice.ogg
```

**macOS (Intel)** — same, with [`anchoochak-macos-x86_64.tar.gz`](https://github.com/MMTE/anchochak/releases/latest/download/anchoochak-macos-x86_64.tar.gz).

**Windows (10/11 amd64)**

```powershell
irm https://github.com/MMTE/anchochak/releases/latest/download/anchoochak-windows-amd64.zip -OutFile anchoochak.zip
Expand-Archive anchoochak.zip
winget install Gyan.FFmpeg
.\anchoochak\anchoochak.exe voice.ogg
```

First use of a model id downloads it (~37 MB) into your OS cache directory; after that everything works offline.

## Convert a voice note

```sh
$ anchoochak voice.ogg
نوروز از ویکی‌پدیا دانشنامه‌ی آزاد بر اساس نسخه ۱۶ مارس ۲۰۱۲

$ anchoochak voice.ogg --model en-fa --json | jq -r .language
fa
```

- `--model` — 38 ids incl. `fa` (Persian) and `en-fa` (default, English+Persian)
- `--json` — word timestamps and detected language
- `--list-models` — enumerate ids

Batch your Telegram backlog: `for f in *.ogg; do anchoochak "$f" > "$f.txt"; done` · [full CLI guide](docs/cli.md)

## Run an OpenAI-compatible server

```sh
$ anchoochak-server --host 0.0.0.0 --port 8080 --token-file /run/secret/token
model ready: ~/.cache/anchoochak/en-fa.tzf
anchoochak-server on 0.0.0.0:8080
```

Any OpenAI SDK or webapp works by changing the base URL:

```python
from openai import OpenAI
client = OpenAI(base_url="http://your-server:8080/v1", api_key="your-token")
text = client.audio.transcriptions.create(model="en-fa", file=open("voice.ogg", "rb")).text
```

`POST /v1/audio/transcriptions` · `GET /health` · systemd unit with credential injection in [the server guide](docs/server.md).

## Embed it

```rust
use tinyasr::{Files, Models};

let models = Models::load(Files { asr: &asr_bytes, vad: &vad_bytes })?;
let mut t = tinyasr::Transcription::new(&models, &pcm, &[], beam); // [] = all languages
while let Some(words) = t.next() { /* final word pieces */ }
```

The [kit crate](kit/crates/kit/src/transcribe.rs) is a complete example: audio decode, model download/cache, transcription. A C API ships upstream (`tinyasr.h`). And for fully client-side use, tinyasr compiles to WebAssembly — see below.

**In the browser:** [mmte.github.io/anchochak](https://mmte.github.io/anchochak/) — a Farsi-first page that transcribes audio entirely client-side (nothing is uploaded anywhere). Drop several files at once: they queue up, text is written live as speech is recognised, and you get TXT, SRT and VTT per file. Stop a job and resume it from where it paused; reload the page and the queue is still there. The engine and model (~33 MB, once) are cached, and after the first visit the page works with no network at all — installable as an app. The page and its vendored engine files live in [`web/`](web/).

## What is tinyasr?

A Rust speech-recognition library with zero dependencies. INT4-quantized models (~30–38 MiB) cover 75 languages; streaming and file transcription run entirely on-device, with built-in Silero VAD and punctuation/paragraphing via `tinypar`. See the [benchmark](https://dkaraush.github.io/tinyasr/benchmark.html), the [models](https://github.com/dkaraush/tinyasr/tree/main/models) (GPL-3.0), and float32 training checkpoints on [HuggingFace](https://huggingface.co/TelegramMessenger/TinyASR).

## فارسی

**عنچوچک** یک ابزار گفتار-به-متن آفلاین است که روی کتابخانه [tinyasr](https://github.com/dkaraush/tinyasr) ساخته شده و از فارسی پشتیبانی می‌کند. برای استفاده، باینری آماده را از صفحه [Releases](https://github.com/MMTE/anchochak/releases) دانلود کنید؛ برای تبدیل ویس تلگرام کافی است فایل صوتی را ذخیره کنید و `./anchoochak voice.ogg` را اجرا کنید — متن روی صفحه چاپ می‌شود. سرور سازگار با API اوپن‌ای‌آی نیز با `anchoochak-server` اجرا می‌شود. راهنمای کامل: [CLI](docs/cli.md) · [سرور](docs/server.md) · [بیلد](docs/build.md).

## Build from source

Debian/Ubuntu, macOS, and Windows: `rustup` + `cargo build --release --manifest-path kit/Cargo.toml` — [per-OS walkthrough](docs/build.md).

## Roadmap

A macOS dictation assistant (double-press the right ⌘ key, speak, text lands at the cursor) will live in `mac/`.

## License

GPL-3.0-or-later — see [LICENSE](LICENSE). tinyasr and its models are GPL-3.0. The [test fixture](kit/crates/kit/tests/fixtures/README.md) is CC BY-SA 3.0 from Wikimedia.

Mascot art generated with AI; [full-resolution source](assets/mascot-full.png) is the app-icon source for the planned macOS assistant.
