/*
 * anchoochak web — recognition worker (owns the tinyasr wasm instance).
 * Part of anchoochak — GPL-3.0-or-later.
 *
 * Single-thread wasm build: instantiated with just the `now` clock import.
 * Files go through tinyasr's file API: the full-context pass, piece by piece, so every
 * word the page receives is final and can be kept as a checkpoint.
 *
 * Commands: load (wasm + models) · run (id, samples Float32 @16 kHz mono, fromSample) · abort
 * Reports: ready · piece (final words + progress 0..1) · done · error
 */

const OUT = (m) => self.postMessage(m);
const RATE = 16000;
const tick = () => new Promise((r) => setTimeout(r, 0));

let x = null; // wasm exports
let models = 0;
let aborted = false;

function cstr(ptr) {
  const bytes = new Uint8Array(x.memory.buffer, ptr);
  let end = bytes.indexOf(0);
  if (end < 0) end = bytes.length;
  return new TextDecoder().decode(bytes.subarray(0, end));
}

function put(bytes) {
  const p = x.tinyasr_alloc(bytes.length);
  new Uint8Array(x.memory.buffer, p, bytes.length).set(bytes);
  return [p, bytes.length];
}

async function load(cmd) {
  const { instance } = await WebAssembly.instantiate(cmd.wasm, {
    env: { now: () => performance.now() / 1000 },
  });
  x = instance.exports;
  if (!x.memory || !x.tinyasr_load) throw new Error("not a single-thread tinyasr wasm build");

  const asr = put(new Uint8Array(cmd.asr));
  const vad = put(new Uint8Array(cmd.vad));
  const err = x.tinyasr_alloc(512);
  models = x.tinyasr_load(asr[0], asr[1], vad[0], vad[1], err, 512);
  const reason = cstr(err);
  x.tinyasr_dealloc(err, 512);
  x.tinyasr_dealloc(asr[0], asr[1]);
  x.tinyasr_dealloc(vad[0], vad[1]);
  if (!models) throw new Error(`tinyasr_load failed: ${reason}`);

  if (cmd.para) {
    const para = put(new Uint8Array(cmd.para));
    const perr = x.tinyasr_alloc(512);
    const ok = x.tinyasr_set_para(models, para[0], para[1], perr, 512);
    const why = cstr(perr);
    x.tinyasr_dealloc(perr, 512);
    x.tinyasr_dealloc(para[0], para[1]);
    if (!ok) throw new Error(`tinyasr_set_para failed: ${why}`);
  }

  const langs = [];
  for (let i = 0; i < x.tinyasr_lang_count(models); i++) {
    const p = x.tinyasr_lang(models, i);
    if (p) langs.push(cstr(p));
  }
  OUT({ type: "ready", languages: langs });
}

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** One JSON reply → [{text, start, end}] with times shifted back onto the whole recording. */
function wordsOf(json, offset) {
  let a;
  try {
    a = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(a)) return [];
  return a.flatMap((w) =>
    w && typeof w.text === "string" ? [{ text: w.text, start: num(w.start) + offset, end: num(w.end) + offset }] : [],
  );
}

async function run(cmd) {
  aborted = false;
  const from = cmd.fromSample | 0;
  const n = cmd.samples.byteLength / 4 - from;
  if (n <= 0) {
    OUT({ type: "done", id: cmd.id, words: [], language: "", seconds: from / RATE, aborted: false });
    return;
  }

  const ptr = x.tinyasr_alloc(n * 4);
  new Float32Array(x.memory.buffer, ptr, n).set(new Float32Array(cmd.samples, from * 4));
  cmd.samples = null; // tinyasr copies the audio; the transferred buffer can go
  const langs = x.tinyasr_alloc(1);
  new Uint8Array(x.memory.buffer, langs, 1)[0] = 0; // "" = every language the model knows
  let file = 0;
  try {
    file = x.tinyasr_file_new(models, ptr, n, langs, 0);
    x.tinyasr_dealloc(langs, 1); // the language list is copied; the audio stays alive until file_free
    if (!file) throw new Error("tinyasr_file_new failed");

    const offset = from / RATE;
    let lastEnd = offset;
    for (;;) {
      if (aborted) break;
      const p = x.tinyasr_file_next(file);
      if (p === 0) break;
      const words = wordsOf(cstr(p), offset);
      if (words.length) lastEnd = words[words.length - 1].end;
      OUT({ type: "piece", id: cmd.id, words, seconds: lastEnd, progress: x.tinyasr_file_progress(file) });
      await tick();
    }
    const language = aborted ? "" : cstr(x.tinyasr_file_lang(file));
    OUT({ type: "done", id: cmd.id, language, seconds: lastEnd, aborted });
  } finally {
    if (file) x.tinyasr_file_free(file);
    x.tinyasr_dealloc(ptr, n * 4);
  }
}

self.onmessage = async (ev) => {
  const cmd = ev.data;
  try {
    if (cmd.type === "load") await load(cmd);
    else if (cmd.type === "run") await run(cmd);
    else if (cmd.type === "abort") aborted = true;
  } catch (err) {
    OUT({ type: "error", id: cmd.id, message: err instanceof Error ? err.message : String(err) });
  }
};
