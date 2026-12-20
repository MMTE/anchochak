/*
 * anchochak web — recognition worker (owns the tinyasr wasm instance).
 * Part of anchochak — GPL-3.0-or-later.
 *
 * Single-thread wasm build: instantiated with just the `now` clock import.
 * Commands: load (wasm+models), run (whole file as Float32 @16k), abort.
 * Reports: ready, progress (audio seconds), events (commits/replaces/language),
 * done (words + language), error.
 */

const OUT = (m) => self.postMessage(m);

/** C API subset the file-transcription flow touches. */
const API = {
  memory: undefined,
  tinyasr_load: undefined,
};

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

/** One push/finish JSON reply → raw event objects (tolerant). */
function eventsOf(json) {
  try {
    const a = JSON.parse(json);
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
}

function run(cmd) {
  aborted = false;
  const pcm = cmd.samples; // Float32Array @16k mono, transferred
  const langs = put(new TextEncoder().encode(""));
  const session = x.tinyasr_session_new(models, langs[0], 0, x.tinyasr_clock(), 0, 0);
  x.tinyasr_dealloc(langs[0], langs[1]);
  if (!session) throw new Error("tinyasr_session_new failed");

  const words = [];
  let language = "";
  const STEP = 16000; // 1 s per push
  try {
    const n = pcm.length;
    for (let off = 0; off < n; off += STEP) {
      if (aborted) break;
      const len = Math.min(STEP, n - off);
      const p = x.tinyasr_alloc(len * 4);
      new Float32Array(x.memory.buffer, p, len).set(pcm.subarray(off, off + len));
      let reply;
      try {
        reply = cstr(x.tinyasr_session_push(session, p, len));
      } finally {
        x.tinyasr_dealloc(p, len * 4);
      }
      for (const ev of eventsOf(reply)) {
        if (ev.type === "commit" || ev.type === "replace") pushWords(words, ev);
        else if (ev.type === "language" && typeof ev.lang === "string") language = ev.lang;
      }
      if ((off / STEP) % 5 === 0) {
        OUT({ type: "progress", seconds: (off + len) / 16000, total: n / 16000, words: words.length });
      }
    }
    if (!aborted) {
      const fin = cstr(x.tinyasr_session_finish(session));
      for (const ev of eventsOf(fin)) {
        if (ev.type === "commit" || ev.type === "replace") pushWords(words, ev);
      }
      language = cstr(x.tinyasr_session_lang(session)) || language;
    }
  } finally {
    x.tinyasr_session_free(session);
  }
  OUT({ type: "done", words: aborted ? null : words, language, seconds: n_or(pcm.length, 16000) });
}

const n_or = (a, b) => a / b;

function pushWords(words, ev) {
  if (!Array.isArray(ev.words)) return;
  const mapped = [];
  for (const w of ev.words) {
    if (w && typeof w.text === "string") {
      mapped.push({ text: w.text, start: num(w.start), end: num(w.end) });
    }
  }
  if (ev.type === "replace") words.length = 0; // paragraph model rewrote the session
  words.push(...mapped);
}

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

self.onmessage = async (ev) => {
  const cmd = ev.data;
  try {
    if (cmd.type === "load") await load(cmd);
    else if (cmd.type === "run") run(cmd);
    else if (cmd.type === "abort") aborted = true;
  } catch (err) {
    OUT({ type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};
