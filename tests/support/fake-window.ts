// Minimal window.location / window.history stand-in for app/search.ts `writeSearch`, so the
// URL keys and the pushState / replaceState choice can be observed without a browser.
export type HistoryOp = { method: "pushState" | "replaceState"; url: string };

export function installFakeWindow(initial = "/") {
  const url = new URL(initial, "https://autoplac.hr");
  const ops: HistoryOp[] = [];
  const location = {
    get pathname() { return url.pathname; },
    get search() { return url.search; },
    get hash() { return url.hash; },
  };
  const move = (method: HistoryOp["method"]) => (_state: unknown, _title: string, next: string) => {
    ops.push({ method, url: next });
    const target = new URL(next, url);
    url.pathname = target.pathname; url.search = target.search; url.hash = target.hash;
  };
  const fake = { location, history: { pushState: move("pushState"), replaceState: move("replaceState") } };
  (globalThis as { window?: unknown }).window = fake;
  return {
    ops,
    current: () => url.pathname + url.search + url.hash,
    restore: () => { delete (globalThis as { window?: unknown }).window; },
  };
}
