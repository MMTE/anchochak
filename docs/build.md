# Building Anchoochak

You need the Rust toolchain for all platforms. ffmpeg is optional: without it, only PCM16-LE 16 kHz mono WAV input is supported.

All builds produce two binaries in `kit/target/release/`: `anchoochak` (CLI) and `anchoochak-server`.

## Debian / Ubuntu

**From a release binary (no toolchain needed):**

Prebuilt Linux binaries need glibc ≥ 2.39 (Ubuntu 24.04+, Debian 13+); on older systems build from source.

Download `anchoochak-linux-amd64.tar.gz` (or `linux-arm64`) from the [Releases](https://github.com/MMTE/anchochak/releases) page, then:

```sh
tar xzf anchoochak-linux-amd64.tar.gz
sudo apt install ffmpeg
```

**From source:**

On a small VM (≤ 512 MB RAM) add swap first (`fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile` as root) — rustc otherwise runs out of memory.

```sh
sudo apt install curl build-essential
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
source "$HOME/.cargo/env"
cargo build --release --manifest-path kit/Cargo.toml
strip kit/target/release/anchoochak kit/target/release/anchoochak-server   # optional
```

Smoke test (all platforms):

```sh
./anchoochak --list-models
```

## Windows

Install Rust from [rustup.rs](https://rustup.rs) (download and run `rustup-init.exe`), then install ffmpeg:

```sh
winget install Gyan.FFmpeg
```

Build:

```sh
cargo build --release --manifest-path kit/Cargo.toml
```

Smoke test:

```sh
.\kit\target\release\anchoochak.exe --list-models
```

## macOS

Install the Xcode command-line tools and Rust, then ffmpeg via Homebrew:

```sh
xcode-select --install
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
brew install ffmpeg
cargo build --release --manifest-path kit/Cargo.toml
```

Smoke test:

```sh
./anchoochak --list-models
```
