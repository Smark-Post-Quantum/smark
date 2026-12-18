// Capture smarkprotocol.xyz (dark theme) at 1920x1080, 2x, plus the banner PNG.
// usage: node capture.mjs <toolsDir> <outDir>
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import path from "node:path";

const [toolsDir, outDir] = process.argv.slice(2);
const require = createRequire(path.join(toolsDir, "package.json"));
const puppeteer = require("puppeteer-core");
mkdirSync(outDir, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  args: ["--hide-scrollbars", "--force-color-profile=srgb"],
});
const page = await browser.newPage();

// banner
await page.setViewport({ width: 1500, height: 500, deviceScaleFactor: 2 });
await page.goto(pathToFileURL(path.resolve(path.dirname(process.argv[1]), "banner.html")).href, { waitUntil: "networkidle0" });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: path.join(outDir, "banner@2x.png") });
await page.setViewport({ width: 1500, height: 500, deviceScaleFactor: 1 });
await page.screenshot({ path: path.join(outDir, "banner.png") });

// site, dark theme
await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 2 });
await page.evaluateOnNewDocument(() => { try { localStorage.setItem("theme", "dark"); } catch {} });
await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
await page.goto("https://smarkprotocol.xyz/", { waitUntil: "networkidle0", timeout: 60000 });
await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
// scroll once so reveals play, then back to top
await page.evaluate(async () => {
  for (let y = 0; y < document.body.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 120)); }
  window.scrollTo(0, 0); await new Promise(r => setTimeout(r, 800));
});
await page.evaluate(() => document.fonts.ready);

const layout = await page.evaluate(() => {
  const r = el => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y + scrollY, w: b.width, h: b.height, text: el.textContent.trim().slice(0, 60) }; };
  return {
    height: document.documentElement.scrollHeight,
    h1: r(document.querySelector("h1")),
    h2: [...document.querySelectorAll("h2")].map(r),
  };
});
writeFileSync(path.join(outDir, "layout.json"), JSON.stringify(layout, null, 2));

// full-page capture; the sticky header stays only in the first screen
await page.screenshot({ path: path.join(outDir, "top.png") });
await page.evaluate(() => { const t = document.querySelector(".top"); if (t) t.style.visibility = "hidden"; });
await page.screenshot({ path: path.join(outDir, "page.png"), fullPage: true, captureBeyondViewport: true });
await browser.close();
console.log(JSON.stringify(layout, null, 1));
