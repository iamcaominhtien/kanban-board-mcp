// node render.js WORK_DIR OUT.mp4            the whole loop, sent straight to ffmpeg (no folder of frames); CRF=24 for a smaller file
// node render.js WORK_DIR OUT_DIR 0 24 120   only those frames, as PNG files
const { chromium } = require("playwright"), { spawn } = require("child_process");
const fs = require("fs"), path = require("path"), http = require("http");
(async () => {
  const [work, out, ...only] = process.argv.slice(2);
  const files = { "/work/": path.resolve(work), "/": __dirname };
  const server = http.createServer((ask, answer) => {
    const url = ask.url.split("?")[0], root = url.startsWith("/work/") ? "/work/" : "/";
    const file = path.join(files[root], path.basename(url));
    if (!fs.existsSync(file)) { answer.writeHead(404); return answer.end(); }
    answer.writeHead(200, { "Content-Type": { ".html": "text/html", ".js": "text/javascript", ".png": "image/png" }[path.extname(file)] || "application/json" });
    fs.createReadStream(file).pipe(answer);
  });
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const browser = await chromium.launch(), page = await browser.newPage();
  page.on("pageerror", e => { console.error("page error:", e.message); process.exit(1); });
  await page.goto(`http://127.0.0.1:${server.address().port}/garden.html`);
  await page.evaluate(() => window.ready);
  const [frames, [w, h], fps] = await page.evaluate(() => [window.FRAMES, window.OUT, window.FPS]);
  const pixels = async n => Buffer.from(await page.evaluate(async ([n, w, h]) => {
    window.frame(n / window.FRAMES);
    const g = document.getElementById("c").getContext("webgl2"), raw = new Uint8Array(w * h * 4);
    g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, raw);
    return await new Promise(done => { const r = new FileReader(); r.onload = () => done(r.result.split(",")[1]); r.readAsDataURL(new Blob([raw])); });
  }, [n, w, h]), "base64");
  const raw = ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${w}x${h}`, "-r", String(fps), "-i", "-"];
  const ffmpeg = args => { const p = spawn("ffmpeg", [...raw, ...args], { stdio: ["pipe", "inherit", "inherit"] });
    return { write: b => new Promise(done => p.stdin.write(b, done)), end: () => new Promise(done => { p.on("close", done); p.stdin.end(); }) }; };
  if (only.length) {
    fs.mkdirSync(out, { recursive: true });
    for (const n of only.map(Number)) { const p = ffmpeg(["-vf", "vflip", "-frames:v", "1", path.join(out, `f${String(n).padStart(4, "0")}.png`)]); await p.write(await pixels(n)); await p.end(); }
  } else {
    const p = ffmpeg(["-vf", "vflip,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-crf", process.env.CRF || "22",
      // one keyframe, very fine: still paint is copied from it to the end, so its grain does not jump at the loop
      "-x264-params", "keyint=infinite:scenecut=0:ipratio=4",
      "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", out]);
    for (let n = 0; n < frames; n++) { await p.write(await pixels(n)); if (n % 24 === 0) console.log(`${n}/${frames}`); }
    if (await p.end()) process.exit(1);
  }
  await browser.close(); server.close();
})();
