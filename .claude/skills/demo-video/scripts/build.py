"""Builds a demo video from a scenario file: the app runs in a frame, a stage around it adds the caption band, camera,
spotlight, hand cursor, intro and outro; Playwright drives the app and the browser's screencast gives 1080p frames;
the voice, clicks, typing, whoosh and music are made by code and mixed; ffmpeg muxes it all into an MP4.

  python3 build.py scenarios/kanban-tour.json --url http://127.0.0.1:PORT/ --out /tmp/demo-out

A scenario or a scene may say what its board needs (`"needs": ["fake", "clock"]`, both flags of start_board.py). A
scenario whose board lacks one stops; a scene that lacks one is left out, and the build says so.
"""
import argparse, asyncio, base64, json, os, re, subprocess, sys, time
import urllib.error, urllib.request
from pathlib import Path
import common
import board_clock
common.ensure_deps()
import numpy as np
from playwright.async_api import async_playwright
import audio

W, H, BAND = 1280, 720, 80
VH = H - BAND

HOST = (Path(__file__).parent / "stage.html").read_text()

SCROLL_JS = """([to, ms]) => new Promise(res => {
  let best=null; document.querySelectorAll('*').forEach(e=>{const s=getComputedStyle(e); if((s.overflowY==='auto'||s.overflowY==='scroll') && e.scrollHeight>e.clientHeight+50 && e.clientHeight>200){ if(!best||e.scrollHeight>best.scrollHeight) best=e; }});
  if(!best) return res(0);
  const from=best.scrollTop, max=best.scrollHeight-best.clientHeight, target=Math.min(to,max), t0=performance.now();
  const step=(t)=>{ const k=Math.min((t-t0)/ms,1), e=k<.5?2*k*k:1-Math.pow(-2*k+2,2)/2; best.scrollTop=from+(target-from)*e; k<1?requestAnimationFrame(step):res(max); };
  requestAnimationFrame(step); })"""

def lacking(needs, board) -> str:
    """The flags of `start_board.py start` that `needs` asks for and the board was not started with, `""` for none."""
    return " and ".join(f"--{n}" for n in needs or [] if not board.get(n))

async def main(a):
    sc = json.loads(Path(a.scenario).read_text())
    board = common.board_of(a.url)
    a.clock = a.clock or board.get("clock")
    have = {**board, "clock": a.clock}
    try: urllib.request.urlopen(a.url, timeout=10).close()
    except urllib.error.HTTPError: pass   # something answers; the app itself says what is wrong
    except (OSError, ValueError) as e: sys.exit(f"nothing answers at {a.url} ({getattr(e, 'reason', e)}): start a board with `start_board.py start` and use the URL it prints")
    if lacking(sc.get("needs"), have):
        sys.exit(f"{Path(a.scenario).name} needs a board with {lacking(sc['needs'], have)}: start one with "
                 f"`start_board.py start --dir <empty folder> {' '.join('--' + n for n in sc['needs'])}`")
    for s in [s for s in sc["scenes"] if lacking(s.get("needs"), have)]:
        print(f"leaving out the scene “{s['cap']}”: its board was not started with {lacking(s['needs'], have)}", flush=True)
    sc["scenes"] = [s for s in sc["scenes"] if not lacking(s.get("needs"), have)]
    out_dir = Path(a.out).resolve(); work = out_dir / "work"; work.mkdir(parents=True, exist_ok=True)
    os.chdir(work)
    ff = common.ffmpeg_exe()
    intro, outro = sc["intro"], sc["outro"]
    host = (HOST.replace("__W__", str(W)).replace("__VH__", str(VH)).replace("__BAND__", str(BAND)).replace("__BASE__", a.url)
            .replace("__TITLE__", intro["title"]).replace("__SUBTITLE__", intro.get("subtitle", ""))
            .replace("__CHIPS__", "".join(f'<span class="chip">{c}</span>' for c in intro.get("chips", [])))
            .replace("__OUTRO_TITLE__", outro.get("title", intro["title"])).replace("__OUTRO_TAGLINE__", outro.get("tagline", "")))
    scenes = [dict(kind="intro", say=intro["say"], cap=intro.get("caption", "")), *sc["scenes"], dict(kind="outro", say=outro["say"], cap=outro.get("caption", ""))]
    nar = [audio.tts(s["say"], f"n_{i}", voice=sc.get("voice", "vi-VN-HoaiMyNeural"), tempo=sc.get("tempo", 1.08)) for i, s in enumerate(scenes)]
    dur = [len(x) / audio.SR for x in nar]
    print("narration seconds", [round(d, 1) for d in dur], "sum", round(sum(dur), 1), flush=True)
    voice_ev, sfx_ev, frames = [], [], []
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=common.chromium_exe())
        ctx = await b.new_context(viewport={"width": W, "height": H}, device_scale_factor=1.5,
                                  **({"timezone_id": board["zone"]} if board.get("zone") else {}))
        # a board whose time moves: the browser's clock is installed before any page loads, and runs by itself
        if a.clock:
            await ctx.clock.install()
            # the time the board says now: an earlier `forward` stays in its file
            await ctx.clock.set_system_time(board_clock.forward(a.clock, 0))
        pg = await ctx.new_page()
        cdp = await ctx.new_cdp_session(pg)
        cut = {"seconds": 0.0, "on": False}   # the time a `skip` step left out of the film
        def on_frame(e):
            if not cut["on"]: frames.append((e["metadata"]["timestamp"] - cut["seconds"], base64.b64decode(e["data"])))
            asyncio.ensure_future(cdp.send("Page.screencastFrameAck", {"sessionId": e["sessionId"]}))
        cdp.on("Page.screencastFrame", on_frame)
        T0 = time.monotonic(); WALL0 = time.time()
        screencast = {"format": "jpeg", "quality": 94, "maxWidth": 1920, "maxHeight": 1080, "everyNthFrame": 1}
        await cdp.send("Page.startScreencast", screencast)
        now = lambda: time.monotonic() - T0 - cut["seconds"]
        await pg.set_content(host)
        fl = pg.frame_locator("#app")
        app = lambda: next(f for f in pg.frames if f != pg.main_frame)
        js = lambda code: pg.evaluate(code)

        def inner(spec):
            """`in:<css of an iframe in the app> >> <target>`: the frame and the target inside it (an HTML embed's page)."""
            frame_css, _, target = spec[3:].partition(" >> ")
            return frame_css, target
        def loc(spec):
            if spec.startswith("in:"):
                frame_css, target = inner(spec)
                sub = fl.frame_locator(frame_css).first
                kind, _, val = target.partition(":")
                if kind == "text": return sub.get_by_text(val).first
                if kind == "exact": return sub.get_by_text(val, exact=True).first
                if kind == "css": return sub.locator(val).first
                raise SystemExit(f"unknown target inside a frame {target!r}: use text:, exact: or css:")
            kind, _, val = spec.partition(":")
            if kind == "testid": return fl.get_by_test_id(val).first
            if kind == "text": return fl.get_by_text(val).first
            if kind == "exact": return fl.get_by_text(val, exact=True).first
            if kind == "re": return fl.get_by_text(re.compile(val, re.I)).first
            if kind == "css": return fl.locator(val).first
            raise SystemExit(f"unknown target {spec!r}: use testid:, text:, exact:, re: or css:")
        RECT = "e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}"
        async def rect(spec):
            if spec.startswith("in:"):
                # a target inside an embed's frame: its box in the frame, moved by where the frame sits in the app
                frame_css, _ = inner(spec)
                # a frame drawn smaller or larger (a canvas board is scaled with a CSS transform): its page's boxes scale too
                f = await fl.locator(frame_css).first.evaluate("e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width/(e.offsetWidth||r.width),r.height/(e.offsetHeight||r.height)]}")
                r = await loc(spec).evaluate(RECT)
                return [f[0] + r[0] * f[2], f[1] + r[1] * f[3], r[2] * f[2], r[3] * f[3]]
            return await loc(spec).evaluate(RECT)
        async def vis(spec):
            """Scroll the target into view (at once, and only when it is not fully visible) before the step acts on it."""
            if spec.startswith("in:"): spec = "css:" + inner(spec)[0]
            moved = await loc(spec).evaluate("e=>{const r=e.getBoundingClientRect(); if(r.top>=0&&r.bottom<=innerHeight) return false; e.scrollIntoView({block: r.height>innerHeight*0.8?'start':'center', behavior:'instant'}); return true}")
            if moved: await pg.wait_for_timeout(400)
        async def stage(x, y): return await pg.evaluate("([x,y])=>__toStage(x,y)", [x, y])
        async def until(t):
            d = t - now()
            if d > 0: await pg.wait_for_timeout(int(d * 1000))
        async def cam_to(r, s, ms=1100):
            if r is None: await js(f"__cam({W/2},{VH/2},1,{ms})")
            else: await js(f"__cam({r[0]+r[2]/2},{r[1]+r[3]/2},{s},{ms})")
            await pg.wait_for_timeout(ms + 100)
        async def settled(spec, click):
            """The target's box once it has stopped moving (an app may scroll or slide on its own) and, to be clicked, is enabled."""
            last = None
            for _ in range(60):
                at = await rect(spec)
                if at == last and (not click or spec.startswith("in:") or await loc(spec).is_enabled()): break
                last = at; await pg.wait_for_timeout(150)
            return at
        async def move(r, click=False, spec=None):
            if spec: r = await settled(spec, click)
            sx, sy = await stage(r[0] + r[2] / 2, r[1] + r[3] / 2)
            if not (30 <= sx <= W - 30 and 30 <= sy <= VH - 30):   # the zoomed camera leaves it out: pan to it, same zoom
                await cam_to(r, await js("cam.s"), 700)
                sx, sy = await stage(r[0] + r[2] / 2, r[1] + r[3] / 2)
            await js(f"__cursor({sx - 13},{sy - 3})"); await pg.wait_for_timeout(850)
            await pg.mouse.move(sx, sy)
            if click:
                sfx_ev.append(("click", now())); await js(f"__ripple({sx},{sy})")
                if spec and await js("cam.s") == 1:
                    await loc(spec).click(timeout=8000)   # lands on the element even if the page moved while the hand travelled
                    return
                if spec:
                    # zoomed, `click()` would scroll the stage to "show" the element and the picture would jump: use the mouse,
                    # where the element is now
                    now_at = await settled(spec, click)
                    sx, sy = await stage(now_at[0] + now_at[2] / 2, now_at[1] + now_at[3] / 2)
                    await js(f"__cursor({sx - 13},{sy - 3})"); await pg.mouse.move(sx, sy)
                await pg.mouse.down(); await pg.wait_for_timeout(90); await pg.mouse.up()

        async def run_step(st, t_scene, d_scene):
            do = st["do"]
            if do == "cam":
                if st.get("target"): await vis(st["target"])
                r = await rect(st["target"]) if st.get("target") else None
                await cam_to(r, st.get("scale", 1.4), st.get("ms", 1100))
            elif do == "spot":
                if not st.get("target"): await js("__spot()"); return
                await vis(st["target"]); r = await rect(st["target"]); g = st.get("grow", {})
                r = [r[0] - g.get("left", 0), r[1] - g.get("top", 0), r[2] + g.get("left", 0) + g.get("right", 0), r[3] + g.get("top", 0) + g.get("bottom", 0)]
                await js(f"__spot({r[0]},{r[1]},{r[2]},{r[3]},{st.get('pad', 10)})")
            elif do in ("hover", "click"):
                await vis(st["target"]); await move(await rect(st["target"]), click=(do == "click"), spec=st["target"])
                if do == "click": await pg.wait_for_timeout(int(st.get("settle", 1.0) * 1000))
            elif do == "type":
                if st.get("target"): await move(await rect(st["target"]), click=True); await pg.wait_for_timeout(600)
                t = now(); await pg.keyboard.type(st["text"], delay=st.get("delay", 60))
                sfx_ev.append(("typing", t, now() - t)); await pg.wait_for_timeout(500)
            elif do == "scroll":
                await app().evaluate(SCROLL_JS, [st["to"], st.get("ms", 1200)]); await pg.wait_for_timeout(st.get("ms", 1200) + 100)
            elif do == "drag":
                # press on the target and move by dx, dy (px) over `ms`: turns a 3D view, moves a slider
                await vis(st["target"]); r = await rect(st["target"])
                sx, sy = await stage(r[0] + r[2] / 2, r[1] + r[3] / 2)
                await js(f"__cursor({sx - 13},{sy - 3})"); await pg.wait_for_timeout(850)
                await pg.mouse.move(sx, sy); await pg.mouse.down(); sfx_ev.append(("click", now()))
                n = max(8, st.get("ms", 1200) // 30); dx, dy = st.get("dx", 240), st.get("dy", 0)
                for k in range(1, n + 1):
                    x, y = sx + dx * k / n, sy + dy * k / n
                    await pg.mouse.move(x, y); await js(f"__cursor({x - 13},{y - 3})"); await pg.wait_for_timeout(30)
                await pg.mouse.up(); await pg.wait_for_timeout(400)
            elif do == "select":
                await vis(st["target"]); await move(await rect(st["target"]))
                await loc(st["target"]).select_option(st["value"]); await pg.wait_for_timeout(int(st.get("settle", 0.8) * 1000))
            elif do == "key": await pg.keyboard.press(st["key"])
            elif do == "skip":
                # the camera stops, the board works (a run of the AI), and the film goes on when the target is there
                t = time.monotonic(); cut["on"] = True
                await cdp.send("Page.stopScreencast")
                if st.get("first"):   # off camera: go to where the next scene happens, with the camera back to the whole app
                    await js(f"__cam({W/2},{VH/2},1,0), __spot()")
                    for sub in st["first"]:
                        if sub["do"] == "key": await pg.keyboard.press(sub["key"])
                        else: await loc(sub["target"]).click(timeout=8000)
                        await pg.wait_for_timeout(int(sub.get("settle", 0.8) * 1000))
                await loc(st["target"]).wait_for(state=st.get("state", "visible"), timeout=st.get("timeout", 60) * 1000)
                await pg.wait_for_timeout(int(st.get("settle", 0.8) * 1000))
                cut["seconds"] += time.monotonic() - t; cut["on"] = False
                if st.get("next_caption"):   # the new screen comes with its own caption, not with the one of the scene that ends
                    await caption(upcoming["cap"]); await pg.wait_for_timeout(700)
                await cdp.send("Page.startScreencast", screencast)
                await pg.wait_for_timeout(250)
            elif do == "forward":
                if not a.clock: raise SystemExit("the step `forward` needs a board started with --clock")
                hours = st.get("hours")
                if hours is None:   # "to": the next time of day, on the board's own clock
                    minute = await app().evaluate("() => new Date().getHours() * 60 + new Date().getMinutes()")
                    hh, mm = (int(x) for x in st["to"].split(":"))
                    hours = ((hh * 60 + mm - minute) % 1440) / 60
                await ctx.clock.set_system_time(board_clock.forward(a.clock, hours))
            elif do == "wait": await pg.wait_for_timeout(int(st["seconds"] * 1000))
            elif do == "until": await until(t_scene + 0.25 + d_scene * st["frac"])
            else: raise SystemExit(f"unknown step {do!r}")

        async def caption(text):
            """Shows a caption; `{time}` in it is the time the board says it is."""
            if "{time}" in text: text = text.replace("{time}", await app().evaluate("() => new Date().toTimeString().slice(0, 5)"))
            await js(f"__cap({json.dumps(text)})")

        upcoming = {}   # the scene after the one being filmed
        # ---- intro: the banner shows while the app loads under it
        starts = {}
        starts[0] = now(); voice_ev.append((0, starts[0] + 0.25)); sfx_ev.append(("chime", 0.3))
        await js(f"__cap({scenes[0]['cap']!r})")   # the intro card leaves the caption band free: the words read show there too
        await js(f"__prog({1/len(scenes)},100)")
        await loc(sc["ready"]).wait_for(timeout=30000)
        await until(0.25 + dur[0] + 0.8)
        sfx_ev.append(("whoosh", now())); await js("__bannerOut(900)"); await pg.wait_for_timeout(900)
        # ---- the scenes
        for i, s in enumerate(scenes):
            if i == 0: continue
            starts[i] = now(); voice_ev.append((i, starts[i] + 0.25))
            await caption(s["cap"]); await js(f"__prog({(i+1)/len(scenes)},{int((dur[i]+0.8)*1000)})")
            if s["kind"] == "outro":
                await js("__cam(%s,%s,1,900)" % (W / 2, VH / 2)); await js("__spot()")
                for st in outro.get("steps", []): await run_step(st, starts[i], dur[i])
                await until(starts[i] + 0.25 + dur[i] * 0.55)
                sfx_ev.append(("whoosh", now())); sfx_ev.append(("chime", now() + 0.35)); await js("__outro(800)")
                await until(starts[i] + 0.25 + dur[i] + 1.6 + outro.get("hold", 0))
                break
            upcoming.update(scenes[i + 1])
            for n, st in enumerate(s.get("steps", []), 1):
                try: await run_step(st, starts[i], dur[i])
                except Exception:
                    print(f"scene {i} “{s['cap']}”, step {n} failed: {json.dumps(st, ensure_ascii=False)} "
                          f"(what was on screen, if it could be taken: {out_dir / 'failed.png'})", file=sys.stderr, flush=True)
                    await pg.screenshot(path=str(out_dir / "failed.png"))
                    raise
            await until(starts[i] + 0.25 + dur[i] + 0.2)
        end = now()
        await cdp.send("Page.stopScreencast"); await ctx.close(); await b.close()

    # ---- frames to 30 fps (each frame lasts until the next arrives), 1080p, limited range
    os.makedirs("frames", exist_ok=True); lines = []; frames.sort(key=lambda f: f[0])
    for i, (ts, data) in enumerate(frames):
        path = f"frames/{i:05d}.jpg"; Path(path).write_bytes(data)
        t_i = max(ts - WALL0, 0.0); t_next = (frames[i + 1][0] - WALL0) if i + 1 < len(frames) else end
        lines.append(f"file '{os.path.abspath(path)}'\nduration {max(t_next - (t_i if i else 0.0), 0.001):.4f}")
    lines.append(f"file '{os.path.abspath(f'frames/{len(frames)-1:05d}.jpg')}'")
    Path("frames.txt").write_text("\n".join(lines))
    subprocess.run([ff, "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", "frames.txt", "-vf",
                    "fps=30,scale=1920:1080:flags=lanczos:out_range=tv:out_color_matrix=bt709,format=yuv420p", "-c:v", "libx264", "-crf", "14",
                    "-preset", "slow", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "silent.mp4"], check=True)
    # ---- the sound
    sfx_arr = {"click": audio.click(), "whoosh": audio.whoosh(), "chime": audio.chime()}
    sfx = []
    for ev in sfx_ev:
        if ev[0] == "typing": sfx.append((ev[1], audio.typing(ev[2]) * 0.8))
        elif ev[0] == "click": sfx.append((ev[1], sfx_arr["click"]))
        else: sfx.append((ev[1], sfx_arr[ev[0]] * 0.5))
    total = end + 0.4
    audio.mix(total, [(t, nar[i]) for i, t in voice_ev], sfx, audio.music(total + 2, sc.get("bpm", 76)), "mix.wav")
    final = out_dir / (sc.get("name", "demo") + ".mp4")
    video, rate = ["-c:v", "copy"], "192k"
    if sc.get("max_mb"):
        # A file that has to fit: encode again, in two passes, at the bit rate that fills 95% of the limit (1 MB = 1,000,000 bytes).
        rate = "96k"
        bits = int(sc["max_mb"] * 8_000_000 * 0.95 / total) - 96_000
        if bits < 100_000: sys.exit(f"max_mb {sc['max_mb']} is too small for {round(total)} s of video; the frames are in {work}")
        video = ["-t", f"{total:.3f}", "-c:v", "libx264", "-b:v", str(bits), "-preset", "slow", "-tune", "animation", "-pix_fmt", "yuv420p",
                 "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"]
        subprocess.run([ff, "-y", "-loglevel", "error", "-i", "silent.mp4", *video, "-pass", "1", "-an", "-f", "null", os.devnull], check=True)
        video += ["-pass", "2"]
    subprocess.run([ff, "-y", "-loglevel", "error", "-i", "silent.mp4", "-i", "mix.wav", "-map", "0:v", "-map", "1:a", *video, "-c:a", "aac",
                    "-b:a", rate, "-movflags", "+faststart", "-shortest", str(final)], check=True)
    size = final.stat().st_size / 1e6
    voice = "no voice, captions only: the voice service was not reached" if audio.TTS_OFF else "with narration"
    print("wrote", final, f"({round(end, 1)} s, {size:.1f} MB, {voice})", flush=True)
    if sc.get("max_mb") and size > sc["max_mb"]: print(f"warning: it is over max_mb {sc['max_mb']}", file=sys.stderr)

ap = argparse.ArgumentParser()
ap.add_argument("scenario"); ap.add_argument("--url", required=True); ap.add_argument("--out", required=True)
ap.add_argument("--clock", help="the clock file of a board started with `start_board.py start --clock`; the step `forward` moves it")
asyncio.run(main(ap.parse_args()))
