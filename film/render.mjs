// Draw the film one frame at a time.
//   node render.mjs 1920 1080 out.mp4       the film, without sound
//   node render.mjs 1920 1080 still 3 12.4  single frames to look at
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "playwright";

const [w, h, target, ...times] = process.argv.slice(2);
const from = createRequire(import.meta.url);
const font = (p) => `data:font/woff2;base64,${readFileSync(from.resolve(p)).toString("base64")}`;
const html = readFileSync(new URL("film.html", import.meta.url), "utf8")
  .replace("url(FRANKLIN)", `url(${font("@fontsource-variable/libre-franklin/files/libre-franklin-latin-wght-normal.woff2")})`)
  .replace("url(TYPEDBOLD)", `url(${font("@fontsource/courier-prime/files/courier-prime-latin-700-normal.woff2")})`)
  .replace("url(TYPED)", `url(${font("@fontsource/courier-prime/files/courier-prime-latin-400-normal.woff2")})`);

const FPS = 60, SUB = Number(process.env.SUB ?? 4), TABS = 4; // SUB pictures blend into one frame, like a shutter
const browsers = [];
const tab = async () => {
  // A browser only draws the tab in front, so each worker gets a browser of its own.
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/opt/pw-browsers/chromium" });
  browsers.push(browser);
  const page = await browser.newPage({ viewport: { width: +w, height: +h } });
  page.on("pageerror", (e) => { console.error(e.message); process.exit(1); });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  return async (t, format = "jpeg") => {
    await page.evaluate((t) => render(t), t);
    const { data } = await cdp.send("Page.captureScreenshot", format === "png" ? { format } : { format, quality: 93, optimizeForSpeed: true });
    return Buffer.from(data, "base64");
  };
};

if (target === "still") {
  const { writeFileSync } = await import("node:fs");
  const shoot = await tab();
  for (const t of times) writeFileSync(`${process.env.OUT ?? "."}/${w}_${t}.jpg`, await shoot(+t));
} else {
  const length = Number(process.env.SECONDS_LONG ?? 34), total = length * FPS * SUB, tabs = await Promise.all(Array.from({ length: TABS }, tab));
  const blend = SUB > 1 ? `tmix=frames=${SUB},select='eq(mod(n\\,${SUB})\\,${SUB - 1})',setpts=N/${FPS}/TB,` : "";
  const ff = spawn(process.env.FFMPEG, ["-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", FPS * SUB, "-i", "-",
    "-vf", `${blend}scale=in_range=pc:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709,format=yuv420p`,
    "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-r", FPS, "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-movflags", "+faststart", target].map(String),
    { stdio: ["pipe", "inherit", "inherit"] });
  const ready = new Map();
  let next = 0, written = 0;
  // Half of each frame is exposed, the other half is dark, as in a film camera.
  const time = (n) => (Math.floor(n / SUB) + (n % SUB) / SUB * .5) / FPS;
  await Promise.all(tabs.map(async (shoot) => {
    while (next < total) {
      const n = next++;
      while (n - written > 60) await new Promise((r) => setTimeout(r, 4));
      ready.set(n, await shoot(time(n)));
      while (ready.has(written)) {
        const frame = ready.get(written);
        ready.delete(written++);
        if (!ff.stdin.write(frame)) await new Promise((r) => ff.stdin.once("drain", r));
      }
    }
  }));
  ff.stdin.end();
  await new Promise((r) => ff.on("close", r));
}
await Promise.all(browsers.map((b) => b.close()));
