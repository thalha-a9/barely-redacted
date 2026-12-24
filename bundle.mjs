// One script that carries the PDF reader inside it as text, for the build and the tests.
import { build } from "esbuild";

const common = {
  bundle: true, minify: true, write: false, format: "iife", legalComments: "none", logLevel: "error",
  target: ["chrome109", "safari16", "firefox115"], define: { "import.meta.url": '"https://localhost/"' },
  external: ["canvas", "path2d", "fs", "http", "https", "url", "module"],
};

export async function bundle(options) {
  const reader = {
    name: "reader",
    setup(b) {
      b.onResolve({ filter: /^reader-source$/ }, () => ({ path: "reader", namespace: "reader" }));
      b.onLoad({ filter: /.*/, namespace: "reader" }, async () => {
        const out = await build({ ...common, entryPoints: ["node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"] });
        return { contents: out.outputFiles[0].text, loader: "text" };
      });
    },
  };
  return (await build({ ...common, ...options, plugins: [reader] })).outputFiles[0].text;
}
