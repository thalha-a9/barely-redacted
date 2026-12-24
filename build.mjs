// Put everything in one file: dist/index.html works offline, from a USB stick.
import { bundle } from "./bundle.mjs";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const js = await bundle({ entryPoints: ["src/app.js"] });
const font = readFileSync("node_modules/@fontsource-variable/libre-franklin/files/libre-franklin-latin-wght-normal.woff2");
const fill = {
  STYLE: readFileSync("src/style.css", "utf8").replace("FONT", `data:font/woff2;base64,${font.toString("base64")}`),
  SCRIPT: js.replaceAll("</script", "<\\/script").replaceAll("<!--", "<\\!--"),
};
const page = readFileSync("src/index.html", "utf8").replace(/\/\*(STYLE|SCRIPT)\*\//g, (_, key) => fill[key]);
mkdirSync("dist", { recursive: true });
writeFileSync("dist/index.html", page);
console.log(`dist/index.html ${(page.length / 1e6).toFixed(2)} MB`);
