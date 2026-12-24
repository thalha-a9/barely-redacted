import { countHidden, inspect, safeCopy } from "./engine.js";
import { samplePdf } from "./sample.js";

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
let current = null, turn = 0, name = "";

function drawPage(page) {
  const sheet = document.createElement("div");
  sheet.className = "page";
  if (page.failed) {
    sheet.append(Object.assign(document.createElement("p"), { textContent: `Page ${page.number} could not be drawn, so it was not checked.` }));
    $("pages").append(sheet);
    return;
  }
  page.canvas.setAttribute("role", "img");
  page.canvas.setAttribute("aria-label", `Page ${page.number} of ${page.count}`);
  sheet.append(page.canvas);
  $("pages").append(sheet);
  page.hidden.forEach((item, n) => {
    if (item.kind === "off") return; // it has no place on the page
    const mark = document.createElement("button"), text = document.createElement("span"), bar = document.createElement("i");
    const [x, y, w, h] = item.box;
    mark.type = "button";
    mark.className = "find";
    mark.style.cssText = `left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%;--n:${Math.min(n, 12)}`;
    mark.style.setProperty("--was", item.color);
    mark.title = `Hidden ${item.reason}`;
    mark.setAttribute("aria-label", `${item.text}, hidden ${item.reason}`);
    text.textContent = item.text;
    mark.append(text, bar);
    mark.onclick = () => mark.classList.toggle("off");
    sheet.append(mark);
    // Fit the words to the space they had. cqw keeps the fit when the page resizes.
    const high = h * page.canvas.height / page.canvas.width * 100;
    text.style.fontSize = `${high * 0.78}cqw`;
    const fit = Math.min(1.5, mark.clientWidth / (text.offsetWidth || 1));
    text.style.transform = `translateY(-50%) scaleX(${fit})`;
  });
}

function section(title, lines) {
  if (!lines.length) return;
  const head = document.createElement("h3"), list = document.createElement("ul");
  head.textContent = title;
  for (const line of lines) list.append(Object.assign(document.createElement("li"), { textContent: line }));
  $("list").append(head, list);
}

function report(result, sample) {
  const total = countHidden(result), hidden = result.pages.flatMap((p) => p.hidden);
  const letters = result.pages.reduce((n, p) => n + p.letters, 0);
  const failed = result.pages.filter((p) => p.failed).length;
  $("verdict").textContent = total ? `${plural(total, "thing")} not hidden after all`
    : failed ? "Not fully checked" : "Nothing hidden found";
  $("about").textContent = sample ? "This is a made-up memo with real mistakes in it. Tap a box to put it back, or try your own PDF."
    : total ? `Anyone who has ${name} can read this.`
    : failed ? `${plural(failed, "page")} could not be drawn. The rest looks clean.`
    : letters ? `Every letter in ${name} can be seen on the page.`
    : `${name} has no text in it, only pictures. There is nothing under them.`;
  $("list").textContent = "";
  for (const reason of new Set(hidden.map((h) => h.reason))) {
    section(reason[0].toUpperCase() + reason.slice(1), hidden.filter((h) => h.reason === reason).map((h) => h.text));
  }
  result.versions.forEach((v, i) => section(result.versions.length > 1 ? `Only in older version ${i + 1}, still in the file`
    : "In an older version, still in the file", v.lines));
  section("In comments", result.notes);
  section("Attached files", result.files);
  if (result.author) section("Author saved in the file", [result.author]);
  $("actions").hidden = false;
  $("toggle").hidden = !document.querySelector(".find");
  $("copy").hidden = !$("list").textContent;
  $("toggle").textContent = "Put the boxes back";
}

async function run(bytes, sample) {
  const mine = ++turn;
  current = null;
  $("pages").textContent = $("list").textContent = $("status").textContent = $("about").textContent = "";
  $("actions").hidden = true;
  $("verdict").textContent = sample ? "Opening the sample" : `Opening ${name}`;
  try {
    const result = await inspect(bytes, (page) => {
      if (mine !== turn) throw new Error("stopped");
      drawPage(page);
      if (page.count > 1) $("verdict").textContent = `Checking page ${page.number} of ${page.count}`;
    });
    if (mine !== turn) return;
    current = result;
    await wait(sample ? 900 : 250);
    if (mine !== turn) return;
    peel(true);
    report(result, sample);
  } catch (error) {
    if (mine !== turn) return;
    $("pages").textContent = "";
    $("verdict").textContent = "Could not check this file";
    $("about").textContent = error?.name === "PasswordException" ? "It needs a password. Save a copy without one, then try again."
      : error?.name === "InvalidPDFException" ? "It is not a PDF, or it is damaged." : `The reader stopped: ${error?.message ?? error}`;
  }
}

const peel = (off) => document.querySelectorAll(".find").forEach((f) => f.classList.toggle("off", off));

async function choose(file) {
  if (!file) return;
  name = file.name;
  await run(new Uint8Array(await file.arrayBuffer()), false);
}

$("file").onchange = (e) => { choose(e.target.files[0]); e.target.value = ""; };
document.querySelector(".pick").onkeydown = (e) => {
  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("file").click(); }
};
addEventListener("dragover", (e) => { e.preventDefault(); document.body.classList.add("over"); });
addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("over"); });
addEventListener("drop", (e) => { e.preventDefault(); document.body.classList.remove("over"); choose(e.dataTransfer.files[0]); });

$("toggle").onclick = () => {
  const off = !document.querySelector(".find.off");
  peel(off);
  $("toggle").textContent = off ? "Put the boxes back" : "Take the boxes off";
};
$("copy").onclick = async () => {
  const text = [...$("list").querySelectorAll("h3, li")].map((e) => (e.tagName === "H3" ? `\n${e.textContent}:` : `  ${e.textContent}`)).join("\n").trim();
  try { await navigator.clipboard.writeText(text); $("status").textContent = "Copied."; }
  catch { $("status").textContent = "The browser did not allow copying. Select the list and copy it."; }
};
$("safe").onclick = async () => {
  const mine = turn;
  $("safe").disabled = true;
  $("status").textContent = "Turning the pages into pictures";
  try {
    const bytes = await safeCopy(current.pages);
    $("status").textContent = "Checking the copy";
    const again = await inspect(bytes); // do not hand over a copy that was not checked
    if (mine !== turn) return;
    if (countHidden(again) || again.pages.some((p) => p.letters)) throw new Error("the copy still holds text");
    const link = Object.assign(document.createElement("a"), {
      href: URL.createObjectURL(new Blob([bytes], { type: "application/pdf" })),
      download: `${(name || "sample.pdf").replace(/\.pdf$/i, "")}-safe.pdf`,
    });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    $("status").textContent = "Saved a safe copy. I checked it too: no text, no older versions. Read it once before you send it.";
  } catch (error) {
    $("status").textContent = `No copy was made: ${error.message}`;
  } finally {
    $("safe").disabled = false;
  }
};

name = "sample.pdf";
run(samplePdf(), true);
