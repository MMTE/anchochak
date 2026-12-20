/*
 * anchoochak web — main thread: the file queue (kept in IndexedDB, so it survives a reload),
 * a resumable model download, worker orchestration, the live transcript, txt/srt/vtt exports
 * and the fa/en UI strings.
 * Part of anchoochak — GPL-3.0-or-later.
 */
"use strict";

const $ = (id) => document.getElementById(id);
const ASSETS = "assets";
const RATE = 16000;
const DB_NAME = "anchoochak";
const CACHE = "anchoochak-web";
const MODEL_URL = `${ASSETS}/en-fa.tzf.gz`;
const MODEL_FILES = [MODEL_URL, `${ASSETS}/silero_vad.onnx.gz`, `${ASSETS}/tinypar.tpar.gz`];

/* ---------- i18n (Farsi first) ---------- */

const STRINGS = {
  fa: {
    brand: "عنچوچک",
    lede: "تبدیل گفتار به متن",
    navAbout: "توضیحات",
    navGithub: "گیت‌هاب",
    drop: "فایل صوتی را اینجا رها کنید",
    choose: "انتخاب فایل",
    formats: "ogg / mp3 / m4a / wav / flac / opus — پشتیبانی چند فایل با هم؛ بهترین پشتیبانی در کروم و فایرفاکس",
    queueTitle: "صف فایل‌ها",
    transcriptTitle: "متن",
    emptyQueue: "هنوز فایلی اضافه نشده است",
    emptyTitle: "متن اینجا نوشته می‌شود",
    emptyBody: "یک فایل انتخاب کنید؛ همان‌طور که گفتار تشخیص داده می‌شود، متن همین‌جا نوشته می‌شود.",
    writing: "در حال نوشتن…",
    queued: "در انتظار",
    preparing: "در حال آماده‌سازی مدل…",
    stopping: "در حال توقف…",
    decoding: "در حال خواندن فایل…",
    done: "پایان یافته",
    stopped: "متوقف شد",
    failed: "خطا",
    resume: "ادامه",
    cancel: "لغو",
    remove: "حذف",
    copy: "کپی متن",
    copied: "کپی شد",
    downloadTxt: "متن (txt)",
    downloadSrt: "زیرنویس (srt)",
    downloadVtt: "زیرنویس (vtt)",
    download: "دانلود",
    removeConfirm: "مطمئنی؟ حذف کن",
    pageTitle: "تبدیل گفتار به متن، آفلاین و در مرورگر",
    fullPage: "تمام‌صفحه",
    exitFullPage: "بازگشت از تمام‌صفحه",
    words: "واژه",
    fileCount: "فایل",
    errorDecode: "این فایل در مرورگر شما قابل خواندن نیست. اگر ویس تلگرام (ogg) است، با کروم یا فایرفاکس امتحان کنید.",
    errorEngine: "موتور تشخیص گفتار کار نکرد. صفحه را تازه کنید و دوباره امتحان کنید.",
    modelOk: "مدل دانلود شده است",
    modelMissing: "مدل دانلود نشده است",
    modelDownloading: "در حال دانلود مدل…",
    modelError: "دانلود مدل قطع شد",
    modelDownload: "دانلود مدل",
    modelRetry: "تلاش دوباره",
    modelRedownload: "ریفرش و دانلود دوباره",
    play: "پخش",
    pause: "مکث",
    edit: "ویرایش",
    editDone: "پایان ویرایش",
    pauseOnEdit: "هنگام ویرایش، پخش متوقف شود",
    resumeAfterEdit: "وقتی ویرایش تمام شد، پخش ادامه یابد",
    jumpBack: "موقع ادامه بعد از ادیت، به عقب برگردد",
    secs: "ثانیه",
    privacy: "فایل صوتی شما هیچ‌وقت از این صفحه بیرون نمی‌رود؛ همه‌چیز آفلاین و روی دستگاه خودتان پردازش می‌شود. مدل (~۳۳ مگابایت) فقط یک بار دانلود و در مرورگر ذخیره می‌شود.",
    credits: 'عنچوچک روی موتور متن‌باز <a href="https://github.com/dkaraush/tinyasr" target="_blank" rel="noopener">tinyasr</a> کار می‌کند · <a href="https://github.com/MMTE/anchochak/blob/main/LICENSE" target="_blank" rel="noopener">GPL-3.0</a> · <a href="https://github.com/MMTE/anchochak" target="_blank" rel="noopener">GitHub</a>',
  },
  en: {
    brand: "Anchoochak",
    lede: "Speech to text, entirely inside your browser",
    navAbout: "About",
    navGithub: "GitHub",
    drop: "Drop audio files here",
    choose: "Choose files",
    formats: "ogg / mp3 / m4a / wav / flac / opus — several at a time; best support in Chrome and Firefox",
    queueTitle: "Queue",
    transcriptTitle: "Transcript",
    emptyQueue: "Nothing queued yet",
    emptyTitle: "Your transcript appears here",
    emptyBody: "Choose a file — text is written here as speech is recognised.",
    writing: "Writing…",
    queued: "Queued",
    preparing: "Preparing the model…",
    stopping: "Stopping…",
    decoding: "Reading the file…",
    done: "Done",
    stopped: "Stopped",
    failed: "Failed",
    resume: "Resume",
    cancel: "Cancel",
    remove: "Remove",
    copy: "Copy text",
    copied: "Copied",
    downloadTxt: "Text (txt)",
    downloadSrt: "Subtitles (srt)",
    downloadVtt: "Subtitles (vtt)",
    download: "Download",
    removeConfirm: "Sure? Remove",
    pageTitle: "Speech to text, offline in your browser",
    fullPage: "Full page",
    exitFullPage: "Exit full page",
    words: "words",
    fileCount: "files",
    errorDecode: "This file can’t be decoded by your browser. For Telegram voice notes (ogg), try Chrome or Firefox.",
    errorEngine: "The speech engine did not run. Reload the page and try again.",
    modelOk: "Model downloaded",
    modelMissing: "Model not downloaded",
    modelDownloading: "Downloading model…",
    modelError: "Model download interrupted",
    modelDownload: "Download model",
    modelRetry: "Retry",
    modelRedownload: "Refresh & re-download",
    play: "Play",
    pause: "Pause",
    edit: "Edit",
    editDone: "Done editing",
    pauseOnEdit: "Pause playback while I edit",
    resumeAfterEdit: "Resume automatically when editing stops",
    jumpBack: "Jump back on resume",
    secs: "s",
    privacy: "Your audio never leaves this page — everything is processed offline on your device. The model (~33 MB) downloads once and is stored by your browser.",
    credits: 'anchoochak runs on the open-source <a href="https://github.com/dkaraush/tinyasr" target="_blank" rel="noopener">tinyasr</a> engine · <a href="https://github.com/MMTE/anchochak/blob/main/LICENSE" target="_blank" rel="noopener">GPL-3.0</a> · <a href="https://github.com/MMTE/anchochak" target="_blank" rel="noopener">GitHub</a>',
  },
};

let lang = localStorage.getItem("anchoochak-lang") || "fa";
const t = (key) => STRINGS[lang][key];

const ZOOM_IN = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"></path><path d="M9 21H3v-6"></path><path d="M21 3l-7 7"></path><path d="M3 21l7-7"></path></svg>';
const ZOOM_OUT = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14h6v6"></path><path d="M20 10h-6V4"></path><path d="M14 10l7-7"></path><path d="M3 21l7-7"></path></svg>';

function updateZoomBtn() {
  const on = document.querySelector(".out-panel").classList.contains("full");
  const btn = $("zoomBtn");
  btn.setAttribute("aria-pressed", on);
  btn.innerHTML = on ? ZOOM_OUT : ZOOM_IN;
  btn.title = t(on ? "exitFullPage" : "fullPage");
  btn.setAttribute("aria-label", btn.title);
}

function applyLang() {
  const fa = lang === "fa";
  const root = document.documentElement;
  root.lang = lang;
  root.dir = fa ? "rtl" : "ltr";
  for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll("[data-i18n-html]")) el.innerHTML = STRINGS[lang][el.dataset.i18nHtml];
  $("langToggle").textContent = fa ? "English" : "فارسی";
  $("langToggle").lang = fa ? "en" : "fa";
  $("title").textContent = t("brand");
  document.title = `${t("brand")} — ${t("pageTitle")}`;
  updateZoomBtn();
  renderModel();
  for (const job of jobs) buildRow(job);
  renderQueueMeta();
  renderOut();
}

/* ---------- IndexedDB: the queue survives a reload ---------- */

let dbPromise = null;
function db() {
  dbPromise ??= new Promise((resolve) => {
    if (!("indexedDB" in window)) return resolve(null);
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("jobs", { keyPath: "id" });
      req.result.createObjectStore("kv");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null); // no storage available: the queue then lives in memory only
    req.onblocked = () => resolve(null);
  });
  return dbPromise;
}

async function store(name, mode, make) {
  const d = await db();
  if (!d) return undefined;
  return new Promise((resolve, reject) => {
    const r = make(d.transaction(name, mode).objectStore(name));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

const saveJob = (job) => store("jobs", "readwrite", (s) => s.put(job)).catch(() => {});
const dropJob = (id) => store("jobs", "readwrite", (s) => s.delete(id)).catch(() => {});
const setKv = (k, v) => store("kv", "readwrite", (s) => s.put(v, k)).catch(() => {});
const getKv = (k) => store("kv", "readonly", (s) => s.get(k)).catch(() => undefined);
const delKv = (k) => store("kv", "readwrite", (s) => s.delete(k)).catch(() => {});

/* ---------- assets: gzip-aware fetch + Cache Storage, resumable ---------- */

async function gunzipIfMagic(buffer) {
  const head = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
  if (head[0] !== 0x1f || head[1] !== 0x8b) return buffer;
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}

/** Streams `url` into cache. `key` marks the large file whose interrupted download continues from
 *  the bytes already saved (GitHub Pages honours Range requests; a server that answers 200 restarts it). */
async function fetchAsset(url, onProgress, key) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(url);
  if (cached) return cached.arrayBuffer();

  const partialKey = key ? `partial:${key}` : "";
  const saved = partialKey ? await getKv(partialKey) : null;
  const res = await fetch(url, saved?.byteLength ? { headers: { Range: `bytes=${saved.byteLength}-` } } : {});
  if (!res.ok && res.status !== 206) throw new Error(`${url}: ${res.status}`);
  const resumed = res.status === 206 && saved;
  const total = resumed ? saved.byteLength + (Number(res.headers.get("content-length")) || 0) : Number(res.headers.get("content-length")) || 0;
  const parts = resumed ? [saved] : [];
  let loaded = resumed ? saved.byteLength : 0;
  const reader = res.body.getReader();
  let lastKeep = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    loaded += value.length;
    if (partialKey && loaded - lastKeep >= 2 * 1024 * 1024) {
      // keep the bytes so far, so a reload or a dropped connection continues instead of restarting
      await setKv(partialKey, concat(parts, loaded));
      lastKeep = loaded;
    }
    onProgress?.(loaded, total);
  }
  const out = await gunzipIfMagic(concat(parts, loaded).buffer);
  await cache.put(url, new Response(out));
  if (partialKey) await store("kv", "readwrite", (s) => s.delete(partialKey)).catch(() => {});
  return out;
}

function concat(parts, length) {
  const out = new Uint8Array(length);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

async function pickWasm() {
  try {
    const bytes = await fetchAsset(`${ASSETS}/tinyasr-relaxed.wasm`);
    if (WebAssembly.validate(bytes)) return bytes;
    await caches.open(CACHE).then((c) => c.delete(`${ASSETS}/tinyasr-relaxed.wasm`));
  } catch {
    /* fall through */
  }
  return fetchAsset(`${ASSETS}/tinyasr.wasm`);
}

/* ---------- audio decode ---------- */

const decodeCtx = new OfflineAudioContext(1, 1, RATE); // kept for the page's life: WebKit invalidates AudioBuffers of a collected context

/** Decode to mono 16 kHz Float32 (decodeAudioData resamples for us). */
async function toPcm(blob) {
  let audio;
  try {
    audio = await decodeCtx.decodeAudioData(await blob.arrayBuffer());
  } catch {
    throw new Error(t("errorDecode"));
  }
  const ch = audio.numberOfChannels;
  if (ch === 1) return audio.getChannelData(0).slice(); // own copy, independent of the AudioBuffer
  const out = new Float32Array(audio.length);
  for (let c = 0; c < ch; c++) {
    const d = audio.getChannelData(c);
    for (let i = 0; i < out.length; i++) out[i] += d[i] / ch;
  }
  return out;
}

/* ---------- words → text / srt / vtt ---------- */

const isBreak = (w) => w.text === "\n" || w.text === "\n\n";
const PAUSE = 0.5; // s of silence that makes a resume point safe

function wordsToText(words) {
  let out = "";
  for (const w of words) {
    if (w.deleted) continue;
    if (isBreak(w) || out === "" || out.endsWith("\n")) out += w.text;
    else out += ` ${w.text}`;
  }
  return out.trim();
}

/** Group into caption cues: ≤7 words, ≤3.5 s, split at paragraph marks. */
function toCues(words) {
  const cues = [];
  let cur = [];
  const flush = () => {
    cur.length && cues.push({ start: cur[0].start, end: cur[cur.length - 1].end, words: cur });
    cur = [];
  }
  for (const w of words) {
    if (isBreak(w)) { flush(); continue; }
    if (w.deleted) continue;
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
  return toCues(words).map((c, i) => `${i + 1}\n${clock(c.start, ",")} --> ${clock(c.end, ",")}\n${c.words.map((w) => w.text).join(" ")}\n`).join("\n");
}

function toVTT(words) {
  return "WEBVTT\n\n" + toCues(words).map((c) => `${clock(c.start, ".")} --> ${clock(c.end, ".")}\n${c.words.map((w) => w.text).join(" ")}\n`).join("\n");
}

/* ---------- model state ---------- */

let modelState = { state: "checking", pct: 0 };
let modelPromise = null;
let readyResolve = null;

function renderModel() {
  const s = modelState.state;
  const pct = modelState.pct ? ` · ${modelState.pct}%` : "";
  const text =
    s === "ok" ? t("modelOk")
    : s === "checking" ? "" // the cache is being read: no claim yet
    : s === "downloading" || s === "error" ? (s === "error" ? t("modelError") : t("modelDownloading")) + pct
    : t("modelMissing");
  $("modelBadge").dataset.state = s;
  $("modelBadgeText").textContent = text;
  const btn = $("modelBtn");
  btn.hidden = !(s === "missing" || s === "error");
  $("modelBadge").hidden = s === "checking" || s === "ok";
  $("footModel").hidden = s === "checking";
  btn.textContent = s === "error" ? t("modelRetry") : t("modelDownload");
  $("footModel").dataset.state = s;
  $("footModelText").textContent = s === "error" ? t("modelError") : text;
  $("redlBtn").hidden = s !== "ok";
}

/** Clears the cached model and downloads it again — for when the stored copy went bad. */
async function redownloadModel() {
  const btn = $("redlBtn");
  btn.disabled = true;
  modelPromise = null;
  try {
    const cache = await caches.open(CACHE);
    await Promise.all([...MODEL_FILES, `${ASSETS}/tinyasr-relaxed.wasm`, `${ASSETS}/tinyasr.wasm`].map((u) => cache.delete(u)));
    await delKv(`partial:${MODEL_URL}`);
    setModelState("downloading");
    await loadModel();
    setModelState("ok");
  } catch {
    setModelState("error");
  }
  btn.disabled = false;
}

const setModelState = (state, pct = 0) => {
  modelState = { state, pct };
  renderModel();
};

let workerReady = false;
const worker = new Worker("worker.js");

async function checkModelCached() {
  try {
    const cache = await caches.open(CACHE);
    const have = await Promise.all(MODEL_FILES.map((u) => cache.match(u)));
    const wasm = (await cache.match(`${ASSETS}/tinyasr-relaxed.wasm`)) || (await cache.match(`${ASSETS}/tinyasr.wasm`));
    if (have.every(Boolean) && wasm) return setModelState("ok");
    const partial = await getKv(`partial:${MODEL_URL}`);
    if (partial?.byteLength) setModelState("error"); // an interrupted download can be continued
    else setModelState("missing");
  } catch {
    setModelState("missing");
  }
}

function loadModel() {
  modelPromise ??= (async () => {
    const [wasm, asr, vad, para] = await Promise.all([
      pickWasm(),
      fetchAsset(MODEL_URL, (l, tot) => setModelState("downloading", tot ? Math.round((l / tot) * 100) : 0), MODEL_URL),
      fetchAsset(`${ASSETS}/silero_vad.onnx.gz`),
      fetchAsset(`${ASSETS}/tinypar.tpar.gz`),
    ]);
    await new Promise((resolve, reject) => {
      const guard = setTimeout(() => { readyResolve = null; reject(new Error("engine silent")); }, 90000);
      readyResolve = () => { clearTimeout(guard); resolve(); };
      worker.postMessage({ type: "load", wasm, asr, vad, para }, [wasm, asr, vad, para]);
    });
    workerReady = true;
  })().catch((e) => {
    modelPromise = null; // a failed download must not poison every later attempt
    readyResolve = null;
    throw e;
  });
  return modelPromise;
}

/** Brings the model into the worker, downloading it first when it is not cached. */
async function ensureModel() {
  if (modelPromise) return modelPromise;
  setModelState("downloading");
  try {
    await loadModel();
    setModelState("ok");
  } catch {
    setModelState("error");
    throw new Error(t("modelError"));
  }
}

/* ---------- the queue ---------- */

const pending = new Map(); // job id → resolve
const rows = new Map(); // job id → rendered row parts
let jobs = []; // queue order
let selectedId = null; // the job shown in the transcript pane
let followActive = true; // follow the running job until the user picks another row
let pumping = false;

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);

async function addFiles(list) {
  for (const file of list) {
    const job = {
      id: uid(), name: file.name, size: file.size, blob: file, status: "queued", added: Date.now(),
      words: null, language: "", duration: 0, text: "", error: "", cp: null, progress: [0, 0], stage: "",
    };
    jobs.push(job);
    saveJob(job);
    buildRow(job);
  }
  renderQueueMeta();
  pump();
}

async function restoreJobs() {
  const saved = (await store("jobs", "readonly", (s) => s.getAll())) || [];
  saved.sort((a, b) => a.added - b.added);
  for (const job of saved) {
    if (!job.blob) continue; // audio can expire with the browser's storage: nothing to resume
    if (job.status === "running") job.status = job.error ? "failed" : "stopped"; // the worker died with the page
    job.stage = "";
    for (const w of job.words || []) delete w.changed; // legacy session marker, no longer persisted
    // edited only when the saved text really differs from the recognised words
    job.edited = !!job.text && job.text !== wordsToText(job.words || []);
    jobs.push(job);
    buildRow(job);
  }
  renderQueueMeta();
  // show the newest transcript at once, so the pane is not empty after a reload
  const last = jobs.findLast((j) => j.words?.length) || jobs.at(-1);
  if (last) select(last.id);
  pump();
}

/** Runs queued jobs one at a time, in order. */
async function pump() {
  if (pumping) return;
  pumping = true;
  try {
    for (let job; (job = jobs.find((j) => j.status === "queued")); ) {
      if (followActive) select(job.id);
      job.status = "running";
      job.stage = "preparing";
      job.error = "";
      job.stopping = false;
      buildRow(job);
      try {
        await ensureModel();
        await runJob(job);
      } catch (err) {
        if (job.status === "running") {
          job.status = job.cp ? "stopped" : "failed";
          job.error = messageFor(err);
        }
      }
      job.stage = "";
      buildRow(job);
      renderOut();
      saveJob(job);
    }
  } finally {
    pumping = false;
  }
}

function messageFor(err) {
  const msg = err instanceof Error ? err.message : String(err);
  return msg === t("errorDecode") || msg === t("modelError") ? msg : `${t("errorEngine")} (${msg})`;
}

/** Decodes the file and hands it to the worker from the last checkpoint (or the start). */
async function runJob(job) {
  job.stage = "decoding";
  updateRow(job);
  const pcm = await toPcm(job.blob);
  job.duration = pcm.length / RATE;
  const from = job.cp ? job.cp.at : 0;
  job.words = job.cp ? job.cp.words : [];
  job.progress = [from / RATE, job.duration];
  job.stage = "running";
  updateRow(job);
  renderOut();
  await new Promise((resolve) => {
    pending.set(job.id, resolve);
    worker.postMessage({ type: "run", id: job.id, samples: pcm.buffer, fromSample: from }, [pcm.buffer]);
  });
}

const activeJob = () => jobs.find((j) => j.status === "running");

worker.onmessage = (ev) => {
  const m = ev.data;
  if (m.type === "ready") return readyResolve?.();
  if (m.type === "error" && !m.id) return; // the model failed to load: loadModel's own promise reports it
  const job = jobs.find((j) => j.id === m.id);
  const finish = pending.get(m.id);
  if (!job || !finish) return;
  if (m.type === "piece") {
    job.words.push(...m.words);
    // the last sentence end so far (a pause of ≥ PAUSE s before the next word) is a safe place to resume from:
    // every word is final, and the next sentence is then decoded with its own full context
    let at = -1;
    for (let i = job.words.length - 2; i >= Math.max(0, job.words.length - m.words.length - 1); i--) {
      const a = job.words[i], b = job.words[i + 1];
      if (!isBreak(a) && !isBreak(b) && b.start - a.end >= PAUSE) { at = i; break; }
    }
    if (at >= 0 && (!job.cp || job.cp.words.length <= at)) job.cp = { at: Math.round(job.words[at].end * RATE), words: job.words.slice(0, at + 1) };
    job.progress = [m.seconds, job.duration];
    scheduleSave(job);
    updateRow(job);
    renderOut();
  } else if (m.type === "done") {
    pending.delete(m.id);
    if (m.aborted) {
      job.status = "stopped"; // resumes from the checkpoint, or from the start when none was kept yet
      job.words = job.cp ? job.cp.words : []; // words after the checkpoint were not preceded by their final context
      job.progress = [job.cp ? job.cp.at / RATE : 0, job.duration];
    } else {
      job.progress = [job.duration, job.duration];
      job.status = "done";
      job.language = m.language;
      job.cp = null;
    }
    buildRow(job);
    renderQueueMeta();
    renderOut();
    saveJob(job);
    finish();
  } else if (m.type === "error") {
    pending.delete(m.id);
    job.status = job.cp ? "stopped" : "failed";
    job.error = `${t("errorEngine")} (${m.message})`;
    buildRow(job);
    renderOut();
    saveJob(job);
    finish();
  }
};

/* ---------- rendering ---------- */

const ICONS = {
  queued: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  running: '<circle cx="12" cy="12" r="8.5" class="spin" stroke-dasharray="40 14"/>',
  done: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  stopped: '<path d="M9 5.5v13l10-6.5z"/>',
  failed: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v5M12 16v.5"/>',
};
const icon = (name) =>
  `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;

const fmtSize = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const mmss = (s) => `${pad(Math.floor(s / 60), 2)}:${pad(Math.floor(s % 60), 2)}`;
const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const removeArmed = new Map(); // job id -> timeout of the armed delete confirmation

const ACTIONS = {
  queued: [["remove", "remove"]],
  running: [["cancel", "cancel"]],
  stopped: [["resume", "resume"], ["remove", "remove"]],
  failed: [["remove", "remove"]],
};

const CARET = '<svg class="caret" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"></path></svg>';

/** Delete is two-step: the first click arms it, the second (within 3 s) removes. */
const removeBtnHTML = (job) =>
  `<button class="btn small${removeArmed.has(job.id) ? " danger" : ""}" type="button" data-act="remove">${removeArmed.has(job.id) ? t("removeConfirm") : t("remove")}</button>`;

/** Done jobs get the richer bar: copy, and a download dropdown. */
const doneActionsHTML = (job) => `
  <button class="btn small" type="button" data-act="copy">${t("copy")}</button>
  <div class="dl">
    <button class="btn small dl-toggle" type="button" aria-haspopup="menu" aria-expanded="false"><span>${t("download")}</span>${CARET}</button>
    <div class="dl-menu" hidden>
      <button type="button" data-act="txt">${t("downloadTxt")}</button>
      <button type="button" data-act="srt">${t("downloadSrt")}</button>
      <button type="button" data-act="vtt">${t("downloadVtt")}</button>
    </div>
  </div>
  ${removeBtnHTML(job)}`;

function buildRow(job) {
  let row = rows.get(job.id);
  if (!row) {
    const li = document.createElement("li");
    li.className = "job";
    li.innerHTML = `
      <button class="job-main" type="button">
        <span class="job-glyph" aria-hidden="true"></span>
        <span class="job-text"><span class="job-name"></span><span class="job-meta"></span></span>
        <span class="job-status"></span>
      </button>
      <div class="job-progress" aria-hidden="true"><i></i></div>
      <p class="job-error" hidden></p>
      <div class="job-actions"></div>`;
    li.querySelector(".job-main").addEventListener("click", () => {
      followActive = false;
      select(job.id);
    });
    li.querySelector(".job-actions").addEventListener("click", (e) => act(e.target.closest("button")?.dataset.act, job));
    $("queue").append(li);
    row = {
      li,
      glyph: li.querySelector(".job-glyph"),
      name: li.querySelector(".job-name"),
      meta: li.querySelector(".job-meta"),
      status: li.querySelector(".job-status"),
      err: li.querySelector(".job-error"),
      actions: li.querySelector(".job-actions"),
      fill: li.querySelector(".job-progress i"),
    };
    rows.set(job.id, row);
  }
  row.li.dataset.status = job.status;
  row.glyph.innerHTML = icon(job.status);
  row.name.textContent = job.name;
  row.name.title = job.name;
  row.err.hidden = !job.error;
  row.err.innerHTML = job.error ? `${icon("failed")}<span>${escapeHtml(job.error)}</span>` : "";
  row.actions.innerHTML = job.status === "done"
    ? doneActionsHTML(job)
    : ACTIONS[job.status]
      .map(([a, k]) => a === "remove"
        ? removeBtnHTML(job)
        : `<button class="btn small${a === "resume" ? " primary" : ""}" type="button" data-act="${a}"${a === "cancel" && job.stopping ? ' aria-disabled="true"' : ""}>${a === "cancel" && job.stopping ? t("stopping") : t(k)}</button>`)
      .join("");
  updateRow(job);
}

function updateRow(job) {
  const row = rows.get(job.id);
  if (!row) return;
  const [sec, total] = job.progress;
  const pct = total ? Math.min(100, Math.round((sec / total) * 100)) : 0;
  row.status.textContent =
    job.status === "running"
      ? job.stopping ? t("stopping")
      : job.stage === "running" ? `${pct}% · ${mmss(sec)} / ${mmss(total)}` : t(job.stage)
      : job.status === "done" ? mmss(total)
      : job.status === "queued" ? t("queued")
      : `${mmss(job.cp ? job.cp.at / RATE : 0)} / ${mmss(total)}`;
  row.meta.textContent = `${fmtSize(job.size)} · ${job.words?.length || 0} ${t("words")}`;
  row.fill.style.transform = `scaleX(${total ? Math.min(1, sec / total) : 0})`;
  row.li.setAttribute("aria-busy", job.status === "running" ? "true" : "false");
  row.li.dataset.selected = job.id === selectedId;
}

function renderQueueMeta() {
  $("queueCount").textContent = jobs.length ? `${jobs.length} ${t("fileCount")}` : "";
  $("queueEmpty").hidden = jobs.length > 0;
}

function select(id) {
  if (player.jobId && player.jobId !== id) stopPlayback();
  selectedId = id;
  for (const job of jobs) updateRow(job);
  renderOut();
}

function renderOut() {
  const job = jobs.find((j) => j.id === selectedId);
  const has = !!job && !!job.words?.length;
  const live = !!job && job.status === "running" && job.stage === "running";
  const wv = $("wordView");
  $("outEmpty").hidden = has || live;
  wv.hidden = !has;
  $("outActions").hidden = !has;
  $("playSettings").hidden = !has;
  $("runBar").hidden = !live;
  $("live").hidden = !live;
  // the word view is always the surface: read-only until Edit, and editable while the job is not running
  wv.contentEditable = editing && !!job && job.status !== "running" ? "true" : "false";
  if (job) buildWordView(job);
  renderPlayerUi();
  const [sec, total] = job ? job.progress : [0, 0];
  $("runFill").style.transform = `scaleX(${total ? Math.min(1, sec / total) : 0})`;
  $("outMeta").textContent = job ? `${job.language || ""} ${job.words?.length || 0} ${t("words")}`.trim() : "";
  $("outMeta").title = job?.name || "";
}

/* ---------- playback: word-exact highlight + edit-aware pausing ---------- */

const EDIT_IDLE = 2000; // ms of no typing that counts as "editing finished"
const settings = Object.assign(
  { pauseOnEdit: true, resumeAfterEdit: true, jumpBack: true, secs: 3 },
  JSON.parse(localStorage.getItem("anchoochak-play") || "{}"),
);
const saveSettings = () => localStorage.setItem("anchoochak-play", JSON.stringify(settings));
let editing = false;
const touched = new Set(); // `${jobId}:${wordIndex}` — words edited this session; styling only, never persisted
const player = { audio: null, url: "", jobId: null, raf: 0, idle: 0, editPaused: false };
const cur = () => jobs.find((j) => j.id === selectedId);
const playing = () => !!player.audio && !player.audio.paused;

function ensureAudio(job) {
  if (player.jobId === job.id && player.audio) return player.audio;
  stopPlayback();
  player.url = URL.createObjectURL(job.blob);
  player.audio = new Audio(player.url);
  player.jobId = job.id;
  player.audio.addEventListener("play", () => { renderPlayerUi(true); tick(); });
  player.audio.addEventListener("pause", () => renderPlayerUi(false));
  player.audio.addEventListener("ended", () => renderPlayerUi(false));
  return player.audio;
}

function stopPlayback() {
  clearTimeout(player.idle);
  cancelAnimationFrame(player.raf);
  if (player.audio) {
    player.audio.pause();
    player.audio.src = "";
  }
  if (player.url) URL.revokeObjectURL(player.url);
  player.audio = null; player.url = ""; player.jobId = null; player.editPaused = false;
}

function renderPlayerUi(playingNow) {
  const btn = $("playBtn");
  if (!btn) return;
  btn.textContent = (playingNow ?? playing()) ? t("pause") : t("play");
  $("editBtn").textContent = editing ? t("editDone") : t("edit");
}

/** Index of the word spoken at time t; -1 in silence or before the first word. */
function wordIndexAt(words, time) {
  let lo = 0, hi = words.length - 1, r = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (words[mid].start <= time) { r = mid; lo = mid + 1; } else hi = mid - 1;
  }
  while (r >= 0 && isBreak(words[r])) r--;
  return r >= 0 && time <= words[r].end + 0.02 ? r : -1;
}

function highlight(time) {
  const job = cur();
  if (!job) return;
  const wv = $("wordView");
  const idx = wordIndexAt(job.words || [], time);
  // the audio never shifts on a text edit, so the spoken word always highlights,
  // edited or not; a span the DOM mangled (lost data-i) simply won't be found
  const prev = wv.querySelector(".w.now");
  if (prev?.dataset.i !== String(idx)) prev?.classList.remove("now");
  if (idx < 0) return;
  const el = wv.querySelector(`.w[data-i="${idx}"]`);
  if (!el || el.classList.contains("now")) return;
  el.classList.add("now");
  const top = el.offsetTop - wv.clientHeight / 2;
  if (Math.abs(top - wv.scrollTop) > wv.clientHeight / 4) wv.scrollTo({ top, behavior: "smooth" }); // follow, without fighting manual scrolling
}

function tick() {
  cancelAnimationFrame(player.raf);
  const step = () => {
    if (playing()) {
      highlight(player.audio.currentTime);
      player.raf = requestAnimationFrame(step);
    }
  };
  player.raf = requestAnimationFrame(step);
}

function buildWordView(job) {
  const wv = $("wordView");
  if (document.activeElement === wv && wv.isContentEditable) return; // never rebuild under the caret
  const follow = wv.scrollHeight - wv.scrollTop - wv.clientHeight < 48;
  wv.innerHTML = (job.words || [])
    .map((w, i) =>
      isBreak(w)
        ? "<br>"
        : w.deleted
          ? ""
          : `<span class="w${touched.has(`${job.id}:${i}`) ? " changed" : ""}" data-i="${i}" data-s="${w.start}">${escapeHtml(w.text)}</span>`,
    )
    .join(" ");
  if (follow) wv.scrollTop = wv.scrollHeight;
  if (playing()) highlight(player.audio.currentTime);
}

/** Plain text of the word view, as it should be saved and exported. */
function wordViewText() {
  let out = "";
  for (const node of $("wordView").childNodes) {
    if (node.nodeName === "BR") out += "\n";
    else out += `${node.textContent} `;
  }
  return out.replace(/ +\n/g, "\n").replace(/ +/g, " ").trim();
}

function resumeAfterEdit() {
  const a = player.audio;
  if (!a || playing()) return;
  if (settings.jumpBack && settings.secs > 0) a.currentTime = Math.max(0, a.currentTime - settings.secs);
  player.editPaused = false;
  a.play().catch(() => {});
}

const savers = new Map();
function scheduleSave(job) {
  clearTimeout(savers.get(job.id));
  savers.set(job.id, setTimeout(() => saveJob(job), 1500));
}

/* ---------- actions ---------- */

let toastTimer;
/** A small transient confirmation pill at the bottom of the screen. */
function toast(msg) {
  let el = document.querySelector(".toast");
  if (!el) {
    el = document.createElement("div");
    el.className = "toast";
    el.setAttribute("role", "status");
    document.body.append(el);
  }
  el.textContent = msg;
  requestAnimationFrame(() => el.classList.add("on"));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("on"), 1600);
}

function download(content, name, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const baseName = (job) => job.name.replace(/\.[^.]+$/, "") || "transcript";

async function act(name, job) {
  if (name === "remove") {
    if (!removeArmed.has(job.id)) {
      removeArmed.set(job.id, setTimeout(() => {
        removeArmed.delete(job.id);
        if (rows.has(job.id)) buildRow(job);
      }, 3000));
      buildRow(job);
      return;
    }
    clearTimeout(removeArmed.get(job.id));
    removeArmed.delete(job.id);
    clearTimeout(savers.get(job.id));
    if (player.jobId === job.id) stopPlayback();
    if (job.status === "running") {
      // let the worker finish its abort, then forget the job
      jobs = jobs.filter((j) => j.id !== job.id);
      pending.delete(job.id);
      worker.postMessage({ type: "abort" });
    } else jobs = jobs.filter((j) => j.id !== job.id);
    dropJob(job.id);
    rows.get(job.id)?.li.remove();
    rows.delete(job.id);
    if (selectedId === job.id) {
      selectedId = null;
      followActive = true;
      const next = jobs.find((j) => j.words?.length) || jobs[0];
      if (next) select(next.id);
    }
    renderQueueMeta();
    renderOut();
  } else if (name === "cancel") {
    job.stopping = true; // shown at once; the worker stops at the end of the piece it is on
    buildRow(job);
    worker.postMessage({ type: "abort" });
  } else if (name === "resume") {
    job.status = "queued";
    job.error = "";
    followActive = true;
    buildRow(job);
    saveJob(job);
    pump();
  } else if (name === "copy") {
    await navigator.clipboard.writeText(job.text || wordsToText(job.words));
    toast(t("copied"));
  } else if (name === "txt") {
    download(job.text || wordsToText(job.words), `${baseName(job)}.txt`, "text/plain;charset=utf-8");
  } else if (name === "srt") {
    download(toSRT(job.words), `${baseName(job)}.srt`, "application/x-subrip");
  } else if (name === "vtt") {
    download(toVTT(job.words), `${baseName(job)}.vtt`, "text/vtt");
  }
}

/* ---------- wire up ---------- */

window.addEventListener("DOMContentLoaded", async () => {
  applyLang();
  await restoreJobs();
  checkModelCached();

  $("modelBtn").addEventListener("click", () => ensureModel().catch(() => {}));
  $("redlBtn").addEventListener("click", () => redownloadModel());
  $("langToggle").addEventListener("click", () => {
    lang = lang === "fa" ? "en" : "fa";
    localStorage.setItem("anchoochak-lang", lang);
    applyLang();
  });

  const input = $("fileInput");
  input.addEventListener("change", () => {
    input.files.length && addFiles([...input.files]);
    input.value = "";
  });
  $("chooseBtn").addEventListener("click", () => input.click());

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
  drop.addEventListener("drop", (e) => e.dataTransfer?.files?.length && addFiles([...e.dataTransfer.files]));

  $("wordView").addEventListener("input", () => {
    const job = cur();
    if (!job) return;
    // the DOM is the text of record while editing: sync each span back into its word, so a
    // rebuild (edit done, reselect, reload) renders what the user typed, and a span the user
    // deleted marks its word deleted — undo restores the span and clears the flag. Timing is
    // untouched: the audio slot of every word is unchanged by text edits.
    const seen = new Set();
    for (const span of $("wordView").querySelectorAll(".w[data-i]")) {
      const i = +span.dataset.i;
      const word = job.words?.[i];
      seen.add(i);
      if (!word || isBreak(word)) continue;
      if (span.textContent !== word.text) {
        word.text = span.textContent;
        touched.add(`${job.id}:${i}`);
      }
      span.classList.toggle("changed", touched.has(`${job.id}:${i}`));
    }
    job.words?.forEach((word, i) => { if (!isBreak(word)) word.deleted = !seen.has(i); });
    job.text = wordViewText();
    job.edited = true;
    scheduleSave(job);
    // pause-on-edit: stop the tape while the user types; resume a moment after typing stops
    if (playing() && settings.pauseOnEdit) {
      player.editPaused = true;
      player.audio.pause();
      clearTimeout(player.idle);
      if (settings.resumeAfterEdit) player.idle = setTimeout(resumeAfterEdit, EDIT_IDLE);
    }
  });

  /* full-page transcript: the panel covers the viewport so long text is easier to work on */
  const setZoom = (on) => {
    document.querySelector(".out-panel").classList.toggle("full", on);
    document.documentElement.classList.toggle("lock", on);
    updateZoomBtn();
  };
  updateZoomBtn();
  $("zoomBtn").addEventListener("click", () => setZoom(!document.querySelector(".out-panel").classList.contains("full")));

  /* download dropdowns: one delegated opener/closer covers the static menu and the job rows' */
  const closeMenus = () => {
    for (const menu of document.querySelectorAll(".dl-menu:not([hidden])")) {
      menu.hidden = true;
      menu.parentElement.querySelector(".dl-toggle")?.setAttribute("aria-expanded", "false");
    }
  };
  document.addEventListener("click", (e) => {
    const toggle = e.target.closest(".dl-toggle");
    closeMenus();
    if (!toggle) return;
    toggle.parentElement.querySelector(".dl-menu").hidden = false;
    toggle.setAttribute("aria-expanded", "true");
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (document.querySelector(".dl-menu:not([hidden])")) return closeMenus(); // first Escape only closes menus
    if (document.querySelector(".out-panel.full")) setZoom(false);
  });

  $("copyBtn").addEventListener("click", async () => {
    const job = jobs.find((j) => j.id === selectedId);
    if (!job) return;
    await navigator.clipboard.writeText(job.text || wordsToText(job.words));
    toast(t("copied"));
  });
  for (const [id, kind] of [["txtBtn", "txt"], ["srtBtn", "srt"], ["vttBtn", "vtt"]]) {
    $(id).addEventListener("click", () => {
      const job = jobs.find((j) => j.id === selectedId);
      if (job) act(kind, job);
    });
  }

  $("playBtn").addEventListener("click", () => {
    const job = cur();
    if (!job?.blob) return;
    const a = ensureAudio(job);
    if (playing()) { a.pause(); return; }
    if (player.editPaused && settings.jumpBack && settings.secs > 0) a.currentTime = Math.max(0, a.currentTime - settings.secs);
    player.editPaused = false;
    a.play().catch(() => {});
  });

  $("editBtn").addEventListener("click", () => {
    editing = !editing;
    renderOut();
  });

  // click a word: play from its exact start
  $("wordView").addEventListener("click", (e) => {
    const span = e.target.closest(".w");
    const job = cur();
    if (!span || !job?.blob) return;
    const at = +span.dataset.s;
    const a = ensureAudio(job);
    player.editPaused = false;
    if (a.readyState < 1) a.addEventListener("loadedmetadata", () => { a.currentTime = at; }, { once: true });
    else a.currentTime = at;
    a.play().catch(() => {});
  });

  const chk = (id, key) => {
    const el = $(id);
    el.checked = !!settings[key];
    el.addEventListener("change", () => {
      settings[key] = el.checked;
      if (key === "jumpBack") $("jumpBackSecs").disabled = !el.checked;
      saveSettings();
    });
  };
  chk("pauseOnEdit", "pauseOnEdit");
  chk("resumeAfterEdit", "resumeAfterEdit");
  chk("jumpBackChk", "jumpBack");
  const secs = $("jumpBackSecs");
  secs.value = settings.secs;
  secs.disabled = !settings.jumpBack;
  secs.addEventListener("change", () => {
    settings.secs = Math.max(0, Math.min(60, +secs.value || 0));
    secs.value = settings.secs;
    saveSettings();
  });
});
