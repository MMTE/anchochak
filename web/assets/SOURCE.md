# web/assets — tinyasr engine files

- `tinyasr.wasm`, `tinyasr-relaxed.wasm` — single-thread WebAssembly builds of
  [tinyasr](https://github.com/dkaraush/tinyasr) (C API; the relaxed-SIMD build
  is preferred when the browser validates it)
- `en-fa.tzf.gz`, `silero_vad.onnx.gz`, `tinypar.tpar.gz` — the `en-fa`
  INT4 model, Silero VAD and tinypar paragraph model (gzipped; the page
  gunzips them in the browser and caches them in Cache Storage)

Pinned upstream commit for wasm **and** models together: `fcb04d3`
(source: https://github.com/dkaraush/tinyasr/tree/fcb04d3).
The Rust kit in this repo pins a different, independently verified revision
(`529f4b1`) — the two engine surfaces do not share binaries.

License: GPL-3.0-or-later, including the model files. Serving these files is
distribution under the GPL; keep this notice.

- `mascot.png` — project mascot (AI-generated, in-repo).
- `fonts/Vazirmatn-Variable.woff2` + `fonts/OFL.txt` — from https://github.com/rastikerdar/vazirmatn (SIL OFL 1.1).
