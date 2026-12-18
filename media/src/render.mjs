// Render film.html frame by frame.
// node render.mjs <toolsDir> <capDir> <out> [preview]
//   preview: start/end frame of each shot -> contact sheet PNG
//   otherwise: every frame -> H.264 MP4 via ffmpeg
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import path from "node:path";

const [toolsDir, capDir, out, mode] = process.argv.slice(2);
const require = createRequire(path.join(toolsDir, "package.json"));
const puppeteer = require("puppeteer-core");
const FF = path.join(toolsDir, "node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe");

const browser = await puppeteer.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  args: ["--hide-scrollbars", "--force-color-profile=srgb", "--allow-file-access-from-files"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(path.join(path.dirname(process.argv[1]), "film.html")).href, { waitUntil: "networkidle0" });
const pageUrl = pathToFileURL(path.join(capDir, "page.png")).href;
const headUrl = pathToFileURL(path.join(capDir, "top.png")).href;
await page.evaluate(async (a, b) => {
  await Promise.all([a, b].map(src => { const i = new Image(); i.src = src; return i.decode(); }));
  FILM.setImages(a, b);
  await document.fonts.ready;
}, pageUrl, headUrl);

const info = await page.evaluate(() => ({ frames: FILM.frames, fps: FILM.FPS, starts: FILM.starts, lens: FILM.SHOTS.map(s => s.len) }));
const shoot = async n => {
  await page.evaluate(n => FILM.render(n), n);
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  return page.screenshot({ type: "jpeg", quality: 95 });
};

if (mode === "preview") {
  const list = [];
  info.starts.forEach((s, i) => {
    list.push(Math.round(s * info.fps) + 2);
    list.push(Math.round((s + info.lens[i]) * info.fps) - 2);
  });
  const ff = spawn(FF, ["-v", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-i", "-",
    "-vf", "scale=640:-1,tile=2x" + info.starts.length, "-frames:v", "1", out], { stdio: ["pipe", "inherit", "inherit"] });
  for (const n of list) ff.stdin.write(await shoot(n));
  ff.stdin.end();
  await new Promise(r => ff.on("close", r));
} else {
  const ff = spawn(FF, ["-v", "error", "-y", "-f", "image2pipe", "-framerate", String(info.fps), "-c:v", "mjpeg", "-i", "-",
    "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out],
    { stdio: ["pipe", "inherit", "inherit"] });
  const t0 = Date.now();
  for (let n = 0; n < info.frames; n++) {
    const buf = await shoot(n);
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once("drain", r));
    if (n % 60 === 0) console.log(`frame ${n}/${info.frames} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  ff.stdin.end();
  await new Promise(r => ff.on("close", r));
}
await browser.close();
console.log("done", out, info.frames, "frames");
