"""Films a live run of the app for as long as it takes, while you drive it one command at a time; cut.py then makes the
video from that film. For what a scenario file cannot replay: a real AI run, which takes an hour and happens once.

  python3 record.py --url http://127.0.0.1:PORT/ --out <new folder> [--port 8765] [--zone Asia/Ho_Chi_Minh]
  curl -s 127.0.0.1:8765 -d '{"do": "click", "target": "text:Board"}'
  curl -s 127.0.0.1:8765 -d '{"do": "stop"}'     # then wait for the recorder to exit: it writes raw.mp4 last

The browser is the app's part of the video (1280x640 at 1.5, so frames of 1920x960). A frame is kept when the screen
changes: up to 30 a second around your commands, one a second while you wait. The folder gets `frames/`, `frames.jsonl`
(the time of each frame), `events.jsonl` (each command: its time, where the pointer went, how long the typing took;
never the typed text), `film.json` (the time zone) and, at `stop`, `raw.mp4`, the whole film at its real pace. When
the page or the browser dies, every later command fails and says so; `stop` still writes raw.mp4 and exits 1.

Commands (`do`), with targets as in a scenario (testid:, text:, exact:, re:, css:, and role:<role>=<name>):
  click, hover (target, settle s)   type (target, text, delay ms)   key (key)   select (target, value)
  scroll (dy px, target)            wait_for (target, state, timeout s)         goto (url)
  note (name, target): keeps the place of a thing on screen, for the camera and the spotlight of cut.py
  mark (name): a moment the edit can name
  look (target): the screen as an accessibility tree, to choose the next target   shot (path): a screenshot
  stop: ends the film
"""
import argparse, asyncio, base64, json, re, shutil, subprocess, sys, time
from pathlib import Path
import common
common.ensure_deps()
from playwright.async_api import TimeoutError as PlaywrightTimeout, async_playwright

W, H, SCALE = 1280, 640, 1.5
BUSY_GAP, IDLE_GAP = 1 / 30, 1.0   # the least time between two kept frames
# the screencast ignores the context's device_scale_factor: only the browser's own flag gives 1920x960 frames
SHARP = f"--force-device-scale-factor={SCALE}"

def locate(page, spec: str):
    """The first element a target names."""
    kind, _, value = spec.partition(":")
    if kind == "testid": return page.get_by_test_id(value).first
    if kind == "text": return page.get_by_text(value).first
    if kind == "exact": return page.get_by_text(value, exact=True).first
    if kind == "re": return page.get_by_text(re.compile(value, re.I)).first
    if kind == "css": return page.locator(value).first
    if kind == "role":
        role, _, name = value.partition("=")
        return page.get_by_role(role, name=name, exact=True).first
    raise ValueError(f"unknown target {spec!r}: use testid:, text:, exact:, re:, css: or role:<role>=<name>")

class Film:
    """The frames and the log of one run, in one folder."""
    def __init__(self, out: Path):
        self.out = out
        (out / "frames").mkdir(parents=True)
        self.index = open(out / "frames.jsonl", "a", buffering=1)
        self.log = open(out / "events.jsonl", "a", buffering=1)
        self.count, self.kept_at, self.waiting, self.busy_until = 0, 0.0, None, 0.0
        self.dead = None   # why nothing more can be filmed

    def busy(self, seconds: float = 2.0):
        self.busy_until = max(self.busy_until, time.monotonic() + seconds)

    def gap(self) -> float:
        return BUSY_GAP if time.monotonic() < self.busy_until else IDLE_GAP

    def frame(self, stamp: float, data: str):
        self.waiting = (stamp, data)
        self.flush()

    def flush(self, last: bool = False):
        """Keeps the newest frame once enough time passed: the screen a burst of changes ends on is never lost."""
        if not self.waiting: return
        # by the frame's own time, or by the clock when nothing newer came to push it out
        if not last and max(self.waiting[0], time.time()) - self.kept_at < self.gap(): return
        stamp, data = self.waiting
        self.waiting, self.kept_at = None, stamp
        (self.out / "frames" / f"{self.count:06d}.jpg").write_bytes(base64.b64decode(data))
        self.index.write(json.dumps({"n": self.count, "t": round(stamp, 3)}) + "\n")
        self.count += 1

    def event(self, **fields):
        self.log.write(json.dumps({"t": round(time.time(), 3), **fields}, ensure_ascii=False) + "\n")

async def point_at(page, film: Film, spec: str):
    """Moves the pointer to the middle of a target, as a person does before a click; returns the point and the box."""
    element = locate(page, spec)
    await element.wait_for(state="visible", timeout=15000)
    await element.scroll_into_view_if_needed()
    await page.wait_for_timeout(300)
    box = await element.bounding_box()
    x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    film.busy(3)
    await page.mouse.move(x, y, steps=8)
    return x, y, [round(box[k], 1) for k in ("x", "y", "width", "height")]

async def pointer_step(page, film: Film, cmd: dict) -> dict:
    x, y, box = await point_at(page, film, cmd["target"])
    if cmd["do"] == "hover":
        film.event(do="hover", x=x, y=y, box=box, target=cmd["target"])
        return {"box": box}
    element = locate(page, cmd["target"])
    if not await element.is_enabled(): raise ValueError(f"{cmd['target']} is disabled: a click would do nothing")
    await page.wait_for_timeout(500)
    if (now := await element.bounding_box()) and abs(now["x"] - box[0]) + abs(now["y"] - box[1]) > 2:
        x, y, box = await point_at(page, film, cmd["target"])   # the page moved it while the hand travelled
    # the click below goes to a point: Playwright's own trial click checks that the target is what lies there
    try: await element.click(trial=True, timeout=5000)
    except PlaywrightTimeout: raise ValueError(f"{cmd['target']} is covered: the click would press what lies on it") from None
    film.event(do="click", x=x, y=y, box=box, target=cmd["target"])
    await page.mouse.down()
    await page.wait_for_timeout(90)
    await page.mouse.up()
    film.busy(float(cmd.get("settle", 1.5)) + 1)
    await page.wait_for_timeout(int(float(cmd.get("settle", 1.5)) * 1000))
    return {"box": box}

async def run(page, film: Film, cmd: dict) -> dict:
    do = cmd["do"]
    film.busy()
    if do in ("click", "hover"): return await pointer_step(page, film, cmd)
    if do == "type":
        if cmd.get("target"): await pointer_step(page, film, {"do": "click", "target": cmd["target"], "settle": 0.4})
        start = time.time()
        film.busy(len(cmd["text"]) * cmd.get("delay", 55) / 1000 + 3)
        await page.keyboard.type(cmd["text"], delay=cmd.get("delay", 55))
        film.event(do="type", start=round(start, 3), chars=len(cmd["text"]))
    elif do == "key":
        await page.keyboard.press(cmd["key"])
        film.event(do="key", key=cmd["key"])
    elif do == "select":
        x, y, box = await point_at(page, film, cmd["target"])
        await page.wait_for_timeout(400)
        film.event(do="click", x=x, y=y, box=box, target=cmd["target"])
        await locate(page, cmd["target"]).select_option(cmd["value"])
        await page.wait_for_timeout(800)
    elif do == "scroll":
        if cmd.get("target"): await point_at(page, film, cmd["target"])
        else: await page.mouse.move(W / 2, H / 2)
        film.event(do="scroll", dy=cmd["dy"])
        for _ in range(24):
            film.busy()
            await page.mouse.wheel(0, cmd["dy"] / 24)
            await page.wait_for_timeout(33)
        await page.wait_for_timeout(500)
    elif do == "wait_for":
        await locate(page, cmd["target"]).wait_for(state=cmd.get("state", "visible"), timeout=cmd.get("timeout", 60) * 1000)
        film.busy()
    elif do == "goto": await page.goto(cmd["url"])
    elif do == "note":
        element = locate(page, cmd["target"])
        await element.wait_for(state="visible", timeout=15000)
        box = await element.bounding_box()
        film.event(do="note", name=cmd["name"], box=[round(box[k], 1) for k in ("x", "y", "width", "height")])
        return {"box": box}
    elif do == "mark": film.event(do="mark", name=cmd["name"])
    elif do == "look": return {"tree": await locate(page, cmd.get("target", "css:body")).aria_snapshot()}
    elif do == "shot":
        await page.screenshot(path=cmd["path"])
        return {"path": cmd["path"]}
    else: raise ValueError(f"unknown command {do!r}")
    return {}

def raw_film(folder: Path):
    """The kept frames at their real pace, as raw.mp4 (each frame lasts until the next one)."""
    frames = [json.loads(line) for line in (folder / "frames.jsonl").read_text().splitlines()]
    if not frames: return
    lines = []
    for this, after in zip(frames, frames[1:] + [{"t": frames[-1]["t"] + 1}]):
        lines.append(f"file 'frames/{this['n']:06d}.jpg'\nduration {max(after['t'] - this['t'], 0.001):.3f}")
    (folder / "raw.txt").write_text("\n".join(lines) + "\n")
    subprocess.run([common.ffmpeg_exe(), "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", "raw.txt",
                    "-fps_mode", "vfr", "-vf", "scale=1280:-2,format=yuv420p", "-c:v", "libx264", "-crf", "30",
                    "-preset", "veryfast", "raw.mp4"], cwd=folder, check=True)

async def main(a):
    out = Path(a.out).resolve()
    if out.exists() and any(out.iterdir()): sys.exit(f"{out} is not empty: a film is never written over")
    made = not out.exists()
    film = Film(out)
    (out / "film.json").write_text(json.dumps({"zone": a.zone}))
    stop = asyncio.Event()
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=common.chromium_exe(), args=[SHARP])
        context = await browser.new_context(viewport={"width": W, "height": H}, device_scale_factor=SCALE,
                                            **({"timezone_id": a.zone} if a.zone else {}))
        page = await context.new_page()
        cdp = await context.new_cdp_session(page)

        def on_frame(e):
            film.frame(e["metadata"]["timestamp"], e["data"])
            ack = asyncio.ensure_future(cdp.send("Page.screencastFrameAck", {"sessionId": e["sessionId"]}))
            ack.add_done_callback(lambda done: done.exception())   # one sent as the browser closes has nobody to reach
        cdp.on("Page.screencastFrame", on_frame)

        def died(why: str):
            if stop.is_set() or film.dead: return
            film.dead = why
            print(f"{why}: nothing more is filmed; send stop to keep what there is", flush=True)
        page.on("crash", lambda _: died("the page crashed"))
        page.on("close", lambda _: died("the page was closed"))
        browser.on("disconnected", lambda _: died("the browser is gone"))

        async def serve(reader, writer):
            try:
                head = await reader.readuntil(b"\r\n\r\n")
                # a web page open on this machine must not drive the browser: a browser names its origin, curl does not
                if re.search(rb"(?im)^origin:", head): raise ValueError("commands are not taken from a web page")
                length = int(re.search(rb"(?i)content-length:\s*(\d+)", head).group(1))
                cmd = json.loads(await reader.readexactly(length))
                if cmd["do"] == "stop":
                    stop.set()
                    answer = {"ok": True}
                elif film.dead: raise RuntimeError(film.dead)
                else: answer = {"ok": True, **await run(page, film, cmd)}
            except Exception as error:
                answer = {"ok": False, "error": str(error)[:800]}
            body = (answer["tree"] if "tree" in answer else json.dumps(answer, ensure_ascii=False)).encode()
            writer.write(b"HTTP/1.1 200 OK\r\ncontent-type: text/plain; charset=utf-8\r\nconnection: close\r\n"
                         + f"content-length: {len(body)}\r\n\r\n".encode() + body)
            await writer.drain()
            writer.close()

        try:
            server = await asyncio.start_server(serve, "127.0.0.1", a.port)
            await page.goto("about:blank")
            await cdp.send("Page.startScreencast", {"format": "jpeg", "quality": 90, "maxWidth": int(W * SCALE),
                                                    "maxHeight": int(H * SCALE), "everyNthFrame": 1})
            await page.goto(a.url)
            for _ in range(100):   # so that no command is older than the first frame
                if film.count: break
                await asyncio.sleep(0.05)
        except Exception as error:
            # nothing was filmed yet: leave no folder that would block the next try
            film.index.close(); film.log.close()
            if made: shutil.rmtree(out)
            else:
                for name in ("frames.jsonl", "events.jsonl", "film.json"): (out / name).unlink()
                shutil.rmtree(out / "frames")
            sys.exit(f"nothing was filmed: {str(error).splitlines()[0]}")
        print(f"filming {a.url} into {out}; commands on 127.0.0.1:{a.port}", flush=True)
        while not stop.is_set():
            film.flush()
            try: await asyncio.wait_for(stop.wait(), 0.25)
            except asyncio.TimeoutError: pass
        film.flush(last=True)
        server.close()
        try:
            await asyncio.wait_for(cdp.send("Page.stopScreencast"), 5)
            await asyncio.wait_for(browser.close(), 15)
        except Exception as error:
            print(f"the browser did not close cleanly: {str(error).splitlines()[0] if str(error) else type(error).__name__}", flush=True)
    raw_film(out)
    print(f"stopped: {film.count} frames, {out / 'raw.mp4'}", flush=True)
    if film.dead: sys.exit(f"the film ends early: {film.dead}")

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", required=True); ap.add_argument("--out", required=True)
    ap.add_argument("--port", type=int, default=8765); ap.add_argument("--zone", help="the browser's time zone")
    asyncio.run(main(ap.parse_args()))
