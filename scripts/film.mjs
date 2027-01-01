// Records the 3D scene for computers that can't draw it: one seamless loop for each step of the story, light and dark.
// Needs ffmpeg and Chromium. Run it again after changing components/site/scene.ts: node scripts/film.mjs
import { spawn } from "node:child_process";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { build } from "rolldown";

const FPS = 24, WIDTH = 1280, HEIGHT = 720;
const out = await mkdtemp(join(tmpdir(), "film-"));
await build({ input: "components/site/scene.ts", output: { file: join(out, "scene.js"), format: "esm" }, logLevel: "silent" });
const files = { "/": ["text/html", `<body style="margin:0"><canvas width="${WIDTH}" height="${HEIGHT}"></canvas>`], "/scene.js": ["text/javascript", await readFile(join(out, "scene.js"))], "/brain.bin.gz": ["application/gzip", await readFile("public/brain.bin.gz")] };
const server = createServer((q, r) => { const [type, body] = files[q.url] ?? ["text/plain", ""]; r.setHeader("content-type", type); r.end(body); }).listen(0);
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });

async function film(step, theme) {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
  await page.goto(`http://localhost:${server.address().port}/`);
  const loop = await page.evaluate(async ([w, h, dark]) => {
    const { createScene, LOOP } = await import("/scene.js");
    window.scene = await createScene(document.querySelector("canvas"));
    window.scene.size(w, h);
    window.scene.theme(dark);
    return LOOP;
  }, [WIDTH, HEIGHT, theme === "dark"]);
  const ffmpeg = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", `${FPS}`, "-c:v", "png", "-i", "-", "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-crf", "40", "-b:v", "0", "-row-mt", "1", "-an", `public/film/${theme}-${step}.webm`], { stdio: ["pipe", "inherit", "inherit"] });
  for (let i = 0; i < loop * FPS; i++) {
    const png = await page.evaluate(async ([step, time]) => {
      const canvas = document.querySelector("canvas");
      window.scene.draw(step, time, { x: 0, y: 0 });
      return canvas.toDataURL("image/png").split(",")[1];
    }, [step, i / FPS]);
    if (i === 0) await writeFile(join(out, `${theme}-${step}.png`), png, "base64");
    if (!ffmpeg.stdin.write(Buffer.from(png, "base64"))) await new Promise((go) => ffmpeg.stdin.once("drain", go));
  }
  ffmpeg.stdin.end();
  await new Promise((go, stop) => ffmpeg.on("close", (code) => (code ? stop(new Error(`ffmpeg ${code}`)) : go())));
  await page.close();
  console.log(theme, step);
}

const wanted = process.argv.slice(2);
for (const theme of ["light", "dark"]) for (const step of [0, 1, 2, 3]) if (!wanted.length || wanted.includes(`${theme}-${step}`)) await film(step, theme);
console.log("First frames:", out);
await browser.close();
server.close();
