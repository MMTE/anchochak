/*
 * anchochak web — main thread: file decode, 16 kHz resample, worker
 * orchestration, exports (txt/srt/vtt), fa/en UI strings.
 * Part of anchochak — GPL-3.0-or-later.
 */
"use strict";

const $ = (id) => document.getElementById(id);
const ASSETS = "assets";

/* ---------- i18n (Farsi first) ---------- */

const STRINGS = {
  fa: {
    tagline: "تبدیل گفتار به متن، کاملاً داخل مرورگر شما",
    privacy: "فایل صوتی شما هیچ‌وقت از این صفحه بیرون نمی‌رود؛ همه‌چیز آفلاین و روی دستگاه خودتان پردازش می‌شود. مدل (~۳۳ مگابایت) فقط یک بار دانلود و در مرورگر ذخیره می‌شود.",
    drop: "فایل صوتی را اینجا رها کنید",
    or: "یا",
    choose: "انتخاب فایل",
    formats: "ogg / mp3 / m4a / wav / flac / opus — بهترین پشتیبانی در کروم و فایرفاکس",
    working: "در حال پردازش…",
    preparing: "در حال آماده‌سازی مدل (فقط بار اول)…",
    recognizing: "در حال تشخیص گفتار…",
    result: "نتیجه",
    copy: "کپی متن",
    copied: "کپی شد",
    downloadTxt: "دانلود متن (txt)",
    downloadSrt: "دانلود زیرنویس (srt)",
    downloadVtt: "دانلود زیرنویس (vtt)",
    newFile: "فایل جدید",
    cancel: "لغو",
    lang: "زبان تشخیص‌یافته",
    words: "واژه",
    duration: "مدت",
    errorDecode: "این فایل در مرورگر شما قابل خواندن نیست. اگر ویس تلگرام (ogg) است، با کروم یا فایرفاکس امتحان کنید.",
    error: "خطا",
    modelOk: "مدل دانلود شده است",
    modelMissing: "مدل دانلود نشده است",
    modelDownloading: "در حال دانلود مدل…",
    modelError: "دانلود مدل ناموفق بود",
    modelDownload: "دانلود مدل",
    modelRetry: "تلاش دوباره",
    footer: "عنچوچک روی موتور متن‌باز tinyasr کار می‌کند · GPL-3.0",
  },
  en: {
    tagline: "Speech to text, entirely inside your browser",
    privacy: "Your audio never leaves this page — everything is processed offline on your device. The model (~33 MB) downloads once and is cached by the browser.",
    drop: "Drop an audio file here",
    or: "or",
    choose: "Choose a file",
    formats: "ogg / mp3 / m4a / wav / flac / opus — best support in Chrome and Firefox",
    working: "Working…",
    preparing: "Preparing the model (first run only)…",
    recognizing: "Recognizing speech…",
    result: "Result",
    copy: "Copy text",
    copied: "Copied",
    downloadTxt: "Download text (txt)",
    downloadSrt: "Download subtitles (srt)",
    downloadVtt: "Download subtitles (vtt)",
    newFile: "New file",
    cancel: "Cancel",
    lang: "Detected language",
    words: "words",
    duration: "Duration",
    errorDecode: "This file can’t be decoded by your browser. For Telegram voice notes (ogg), try Chrome or Firefox.",
    error: "Error",
    modelOk: "Model downloaded",
    modelMissing: "Model not downloaded",
    modelDownloading: "Downloading model…",
    modelError: "Model download failed",
    modelDownload: "Download model",
    modelRetry: "Retry",
    footer: "anchoochak runs on the open-source tinyasr engine · GPL-3.0",
  },
};

let lang = localStorage.getItem("anchoochak-lang") || "fa";

function t(key) {
  return STRINGS[lang][key];
}

function applyLang() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "fa" ? "rtl" : "ltr";
  for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
  $("langToggle").textContent = lang === "fa" ? "English" : "فارسی";
  $("title").textContent = lang === "fa" ? "عنچوچک" : "Anchoochak";
  renderModelBadge();
  $("dropHint").textContent = t("drop");
}

/* ---------- assets: gzip-aware fetch + Cache Storage ---------- */

async function gunzipIfMagic(buffer) {
  const head = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
  if (head[0] !== 0x1f || head[1] !== 0x8b) return buffer;
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}

async function fetchAsset(url, onProgress) {
  const cache = await caches.open("anchoochak-web");
  const cached = await cache.match(url);
  if (cached) return cached.arrayBuffer();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const total = Number(res.headers.get("content-length")) || 0;
  const reader = res.body.getReader();
  const parts = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    loaded += value.length;
    onProgress?.(loaded, total);
  }
  const joined = new Uint8Array(loaded);
  let o = 0;
  for (const p of parts) {
    joined.set(p, o);
    o += p.length;
  }
  const out = await gunzipIfMagic(joined.buffer);
  await cache.put(url, new Response(out));
  return out;
}

async function pickWasm() {
  try {
    const bytes = await fetchAsset(`${ASSETS}/tinyasr-relaxed.wasm`);
    if (WebAssembly.validate(bytes)) return bytes;
  } catch {
    /* fall through */
  }
  return fetchAsset(`${ASSETS}/tinyasr.wasm`);
}

/* ---------- audio decode + 16 kHz mono resample ---------- */

const TARGET_RATE = 16000;

async function decodeFile(file) {
  const buf = await file.arrayBuffer();
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  try {
    return await ctx.decodeAudioData(buf);
  } finally {
    ctx.close();
  }
}

/** Resample an AudioBuffer to mono 16 kHz: mix channels, then linear
 *  interpolation onto the 16 kHz grid (3-tap average at ≥2× rates). */
function resample16kMono(audio) {
  const n = audio.length;
  const mono = new Float32Array(n);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const ch = audio.getChannelData(c);
    for (let i = 0; i < n; i++) mono[i] += ch[i] / audio.numberOfChannels;
  }
  const ratio = audio.sampleRate / TARGET_RATE;
  const outLen = Math.max(0, Math.floor(n / ratio));
  const out = new Float32Array(outLen);
  const at = (i) => mono[i < 0 ? 0 : i >= n ? n - 1 : i];
  const avg3 = ratio >= 2 ? (i) => (at(i - 1) + 2 * at(i) + at(i + 1)) / 4 : null;
  for (let i = 0; i < outLen; i++) {
    const t = i * ratio;
    const k = Math.floor(t);
    const f = t - k;
    out[i] = avg3
      ? (avg3(k) * (1 - f) + avg3(k + 1) * f)
      : at(k) + (at(k + 1) - at(k)) * f;
  }
  return out;
}

/* ---------- words → text / srt / vtt ---------- */

function wordsToText(words) {
  let out = "";
  for (const w of words) {
    if (w.text === "\n" || w.text === "\n\n" || out === "" || out.endsWith("\n")) out += w.text;
    else out += ` ${w.text}`;
  }
  return out.trim();
}

const isBreak = (w) => w.text === "\n" || w.text === "\n\n";

/** Group into caption cues: ≤7 words, ≤3.5 s, split at paragraph marks. */
function toCues(words) {
  const cues = [];
  let cur = [];
  const flush = () => {
    if (cur.length) {
      cues.push({ start: cur[0].start, end: cur[cur.length - 1].end, words: cur });
      cur = [];
    }
  };
  for (const w of words) {
    if (isBreak(w)) {
      flush();
      continue;
    }
    cur.push(w);
    if (cur.length >= 7 || (cur.length && w.end - cur[0].start >= 3.5)) flush();
  }
  flush();
  return cues;
}

const pad = (n, w) => String(n).padStart(w, "0");
const clock = (s, sep) =>
  `${pad(Math.floor(s / 3600), 2)}:${pad(Math.floor((s % 3600) / 60), 2)}:${pad(Math.floor(s % 60), 2)}${sep}${pad(Math.round((s % 1) * 1000), 3)}`;

function toSRT(words) {
  return toCues(words)
    .map((c, i) => `${i + 1}\n${clock(c.start, ",")} --> ${clock(c.end, ",")}\n${c.words.map((w) => w.text).join(" ")}\n`)
    .join("\n");
}

function toVTT(words) {
  return (
    "WEBVTT\n\n" +
    toCues(words)
      .map((c) => `${clock(c.start, ".")} --> ${clock(c.end, ".")}\n${c.words.map((w) => w.text).join(" ")}\n`)
      .join("\n")
  );
}

/* ---------- model status badge ---------- */

let modelState = { state: "missing", pct: 0 };

function renderModelBadge() {
  const badge = $("modelBadge");
  badge.className = `badge ${modelState.state}`;
  const pct = modelState.pct ? ` · ${modelState.pct}%` : "";
  $("modelBadgeText").textContent =
    modelState.state === "ok" ? t("modelOk")
    : modelState.state === "downloading" ? t("modelDownloading") + pct
    : modelState.state === "error" ? t("modelError")
    : t("modelMissing");
  $("modelBtn").hidden = !(modelState.state === "missing" || modelState.state === "error");
  $("modelBtn").textContent = modelState.state === "error" ? t("modelRetry") : t("modelDownload");
  $("modelBarWrap").hidden = modelState.state !== "downloading";
  $("modelBar").style.width = modelState.pct ? `${modelState.pct}%` : "100%";
  $("modelBar").classList.toggle("indeterminate", modelState.state === "downloading" && !modelState.pct);
}

const setModelState = (state, pct = 0) => {
  modelState = { state, pct };
  renderModelBadge();
};

async function checkModelCached() {
  const cache = await caches.open("anchoochak-web");
  const urls = [`${ASSETS}/en-fa.tzf.gz`, `${ASSETS}/silero_vad.onnx.gz`, `${ASSETS}/tinypar.tpar.gz`];
  const have = await Promise.all(urls.map((u) => cache.match(u)));
  const wasm = (await cache.match(`${ASSETS}/tinyasr-relaxed.wasm`)) || (await cache.match(`${ASSETS}/tinyasr.wasm`));
  setModelState(have.every(Boolean) && wasm ? "ok" : "missing");
}

async function downloadModel() {
  setModelState("downloading");
  try {
    await loadModel((l, tot) => {
      if (tot) setModelState("downloading", Math.round((l / tot) * 100));
    });
    setModelState("ok");
  } catch {
    setModelState("error");
  }
}

/* ---------- orchestration ---------- */

const worker = new Worker("worker.js");
let workerReady = false;
let currentWords = null;
let currentLanguage = "";
let currentDuration = 0;
let currentName = "transcript";
let modelPromise = null;

function loadModel(onProgress) {
  if (!modelPromise) {
    modelPromise = (async () => {
      const [wasm, asr, vad, para] = await Promise.all([
        pickWasm(),
        fetchAsset(`${ASSETS}/en-fa.tzf.gz`, (l, tot) => onProgress?.(l, tot, "asr")),
        fetchAsset(`${ASSETS}/silero_vad.onnx.gz`),
        fetchAsset(`${ASSETS}/tinypar.tpar.gz`),
      ]);
      worker.postMessage({ type: "load", wasm, asr, vad, para }, [wasm, asr, vad, para]);
    })().catch((e) => {
      modelPromise = null; // a failed download must not poison every later attempt
      throw e;
    });
  }
  return modelPromise;
}

worker.onmessage = (ev) => {
  const m = ev.data;
  if (m.type === "ready") {
    workerReady = true;
  } else if (m.type === "progress") {
    const pct = m.total ? Math.round((m.seconds / m.total) * 100) : 0;
    setStatus(`${t("recognizing")} ${pct}% · ${m.words} ${t("words")}`);
    bar(pct);
  } else if (m.type === "done") {
    hideProgress();
    if (!m.words) return; // aborted
    currentWords = m.words;
    currentLanguage = m.language;
    showResult();
  } else if (m.type === "error") {
    hideProgress();
    showError(m.message);
  }
};

async function handleFile(file) {
  reset();
  currentName = file.name.replace(/\.[^.]+$/, "") || "transcript";
  setStatus(t("preparing"));
  bar(0, true);
  try {
    await loadModel((l, tot, which) => {
      if (which === "asr" && tot) {
        bar(Math.round((l / tot) * 100), false, t("preparing"));
        setModelState("downloading", Math.round((l / tot) * 100));
      }
    });
    setModelState("ok");
    // wait for worker ready
    await waitFor(() => workerReady);
    const audio = await decodeFile(file);
    currentDuration = audio.duration;
    const pcm = resample16kMono(audio);
    setStatus(`${t("recognizing")} 0%`);
    bar(0);
    worker.postMessage({ type: "run", samples: pcm }, [pcm.buffer]);
  } catch (err) {
    hideProgress();
    showError(err.name === "EncodingError" ? t("errorDecode") : `${t("error")}: ${err.message}`);
  }
}

function waitFor(cond) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const iv = setInterval(() => {
      if (cond()) {
        clearInterval(iv);
        resolve();
      } else if (Date.now() - t0 > 120000) {
        clearInterval(iv);
        reject(new Error("model load timeout"));
      }
    }, 100);
  });
}

/* ---------- UI helpers ---------- */

const setStatus = (s) => ($("status").textContent = s);
const bar = (pct, indeterminate = false, label) => {
  $("progressWrap").hidden = false;
  $("progressBar").style.width = indeterminate ? "100%" : `${pct}%`;
  $("progressBar").classList.toggle("indeterminate", indeterminate);
  if (label) setStatus(label);
};
const hideProgress = () => ($("progressWrap").hidden = true);
const showError = (msg) => {
  $("error").textContent = msg;
  $("error").hidden = false;
};

function reset() {
  $("error").hidden = true;
  $("result").hidden = true;
  $("progressWrap").hidden = false;
  currentWords = null;
}

function showResult() {
  $("result").hidden = false;
  $("transcript").value = wordsToText(currentWords);
  const mins = Math.round(currentDuration / 60);
  $("meta").textContent = `${t("lang")}: ${currentLanguage || "—"} · ${currentWords.length} ${t("words")} · ${t("duration")}: ${mins} min`;
  $("transcript").focus();
}

function download(content, name, type) {
  const blob = new Blob([content], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ---------- wire up ---------- */

window.addEventListener("DOMContentLoaded", () => {
  applyLang();
  $("modelBtn").addEventListener("click", downloadModel);
  checkModelCached().catch(() => setModelState("missing"));
  $("langToggle").addEventListener("click", () => {
    lang = lang === "fa" ? "en" : "fa";
    localStorage.setItem("anchoochak-lang", lang);
    applyLang();
  });

  const input = $("fileInput");
  input.addEventListener("change", () => input.files[0] && handleFile(input.files[0]));
  $("chooseBtn").addEventListener("click", () => input.click());
  $("drop").addEventListener("click", (e) => {
    if (e.target === $("dropHint") || e.target.closest("svg") || e.target === $("drop")) input.click();
  });

  const drop = $("drop");
  for (const evName of ["dragover", "dragenter"]) {
    drop.addEventListener(evName, (e) => {
      e.preventDefault();
      drop.classList.add("over");
    });
  }
  for (const evName of ["dragleave", "drop"]) {
    drop.addEventListener(evName, (e) => {
      e.preventDefault();
      drop.classList.remove("over");
    });
  }
  drop.addEventListener("drop", (e) => {
    const f = e.dataTransfer?.files?.[0];
    if (f) handleFile(f);
  });

  $("copyBtn").addEventListener("click", async () => {
    await navigator.clipboard.writeText($("transcript").value);
    const b = $("copyBtn");
    b.textContent = t("copied");
    setTimeout(() => (b.textContent = t("copy")), 1200);
  });
  $("txtBtn").addEventListener("click", () => download($("transcript").value, `${currentName}.txt`, "text/plain;charset=utf-8"));
  $("srtBtn").addEventListener("click", () => download(toSRT(currentWords), `${currentName}.srt`, "application/x-subrip"));
  $("vttBtn").addEventListener("click", () => download(toVTT(currentWords), `${currentName}.vtt`, "text/vtt"));
  $("newBtn").addEventListener("click", () => {
    $("result").hidden = true;
    $("progressWrap").hidden = true;
    $("status").textContent = "";
    input.value = "";
  });
});
