/*
 * anchoochak web — service-worker registration.
 * Part of anchoochak — GPL-3.0-or-later.
 */
if ("serviceWorker" in navigator) {
  addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}
