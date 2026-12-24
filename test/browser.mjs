// Run the engine in a real browser, on many files at once.
import { existsSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { bundle } from "../bundle.mjs";

const local = "/opt/pw-browsers/chromium";

export async function start(tabs = 4) {
  const js = await bundle({
    stdin: { contents: 'export * from "./src/engine.js"; export * from "./src/sample.js";', resolveDir: "." },
    globalName: "T",
  });
  const browser = await chromium.launch(existsSync(local) ? { executablePath: local } : {});
  const fresh = async () => {
    const page = await browser.newPage();
    await page.setContent("<!DOCTYPE html><p>test</p>");
    await page.addScriptTag({ content: js });
    return page;
  };
  const free = await Promise.all(Array.from({ length: tabs }, fresh));
  const queue = [];

  /** Inspect bytes, or a path. Gives plain data, or {error}. */
  async function inspect(input, { safe = false, limit = 30000, patience = 10000 } = {}) {
    while (!free.length) await new Promise((go) => queue.push(go));
    let page = free.pop(), clock;
    const bytes = typeof input === "string" ? readFileSync(input) : Buffer.from(input);
    const late = new Promise((done) => { clock = setTimeout(() => done({ error: "timeout" }), limit); });
    const work = page.evaluate(async ([base64, safe, patience]) => {
      const raw = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const plain = (r) => ({ ...r, total: T.countHidden(r), pages: r.pages.map(({ canvas, ...p }) => p),
        texts: r.pages.flatMap((p) => p.hidden.map((h) => h.text)) });
      try {
        const result = await T.inspect(raw, undefined, patience);
        if (!safe) return plain(result);
        return { ...plain(result), copy: plain(await T.inspect(await T.safeCopy(result.pages))) };
      } catch (e) { return { error: `${e.name}: ${e.message}` }; }
    }, [bytes.toString("base64"), safe, patience]).catch((e) => ({ error: `page: ${e.message}` }));
    const answer = await Promise.race([work, late]);
    clearTimeout(clock);
    if (answer.error === "timeout") { await page.close(); page = await fresh(); }
    free.push(page);
    queue.shift()?.();
    return answer;
  }
  return { browser, inspect, page: () => free[0], close: () => browser.close() };
}
