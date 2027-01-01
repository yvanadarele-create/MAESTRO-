// Records the 3D scene for browsers that can't draw it (components/site/film.ts): one picture for each small move of the story,
// and a seamless loop for each place where it can come to rest, light and dark.
// Needs ffmpeg and Chromium. Run it again after changing components/site/scene.ts. Each name is one recording, and without names it makes all:
//   node scripts/film.mjs [light] [light-0] [light-1] …
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { build } from "rolldown";

const FPS = 24;
const out = await mkdtemp(join(tmpdir(), "film-"));
for (const name of ["scene", "film"]) await build({ input: `components/site/${name}.ts`, output: { file: join(out, `${name}.mjs`), format: "esm" }, logLevel: "silent" });
const { WIDTH, HEIGHT, FRAMES, STOPS } = await import(join(out, "film.mjs"));
const files = { "/": ["text/html", `<body style="margin:0"><canvas width="${WIDTH}" height="${HEIGHT}"></canvas>`], "/scene.js": ["text/javascript", await readFile(join(out, "scene.mjs"))], "/brain.bin.gz": ["application/gzip", await readFile("public/brain.bin.gz")] };
const server = createServer((q, r) => { const [type, body] = files[q.url] ?? ["text/plain", ""]; r.setHeader("content-type", type); r.end(body); }).listen(0);
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
await mkdir("public/film", { recursive: true });

async function open(theme) {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
  await page.goto(`http://localhost:${server.address().port}/`);
  const loop = await page.evaluate(async ([w, h, dark]) => {
    const { createScene, LOOP } = await import("/scene.js");
    window.scene = await createScene(document.querySelector("canvas"), true);
    window.scene.size(w, h);
    window.scene.theme(dark);
    return LOOP;
  }, [WIDTH, HEIGHT, theme === "dark"]);
  const shoot = async (progress, time, type, quality) => Buffer.from(await page.evaluate(([progress, time, type, quality]) => {
    window.scene.draw(progress, time, { x: 0, y: 0 });
    return document.querySelector("canvas").toDataURL(type, quality).split(",")[1];
  }, [progress, time, type, quality]), "base64");
  return { page, loop, shoot };
}

async function pictures(theme) {
  const { page, shoot } = await open(theme), order = new Set();
  for (const step of [FRAMES / 3, FRAMES / STOPS, 4, 1]) for (let i = 0; i <= FRAMES; i += step) order.add(i);
  const parts = [];
  for (const i of order) {
    const picture = await shoot((i / FRAMES) * 3, 0, "image/webp", 0.6), head = Buffer.alloc(8);
    head.writeUInt32LE(i, 0); head.writeUInt32LE(picture.length, 4);
    parts.push(head, picture);
  }
  await writeFile(`public/film/${theme}.bin`, Buffer.concat(parts));
  await page.close();
}

async function loop(theme, stop) {
  const { page, loop, shoot } = await open(theme);
  const ffmpeg = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", `${FPS}`, "-c:v", "png", "-i", "-", "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-crf", "38", "-b:v", "0", "-row-mt", "1", "-an", `public/film/${theme}-${stop}.webm`], { stdio: ["pipe", "inherit", "inherit"] });
  for (let i = 0; i < loop * FPS; i++) if (!ffmpeg.stdin.write(await shoot((stop / STOPS) * 3, i / FPS, "image/png"))) await new Promise((go) => ffmpeg.stdin.once("drain", go));
  ffmpeg.stdin.end();
  await new Promise((go, stop) => ffmpeg.on("close", (code) => (code ? stop(new Error(`ffmpeg ${code}`)) : go())));
  await page.close();
}

const all = ["light", "dark"].flatMap((theme) => [theme, ...Array.from({ length: STOPS + 1 }, (_, i) => `${theme}-${i}`)]);
for (const name of process.argv.length > 2 ? process.argv.slice(2) : all) {
  const [theme, stop] = name.split("-");
  await (stop ? loop(theme, Number(stop)) : pictures(theme));
  console.log(name);
}
await browser.close();
server.close();
