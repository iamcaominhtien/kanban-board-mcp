"""Edits a film made by record.py into the demo video: the shots a scenario names, each at its own pace, on the same
stage as build.py (caption band, camera, spotlight, hand cursor, intro, outro), with the voice, the clicks, the typing
and the music. Every app picture comes from the film; the edit only chooses, times and frames them.

  python3 cut.py <scenario.json> --raw <the film's folder> --out <output folder> [--plan]

A scene has `cap`, `say` and `shots`. A shot is `{"from": t, "to": t}`, with `t` seconds from the film's first frame or
"mark:<name>", "mark:<name>+2.5". `in` gives the shot that many seconds of video (the film then runs faster, and the
picture says how much); `cam` is `{"box": [x,y,w,h] or "note:<name>", "scale": 1.3}` and `spot` `{"box": ..., "pad": 10}`,
in the app's pixels (1280x640). The band's clock is in the scenario's `zone`, else the film's. A scene lasts as long as its shots or its voice, whichever is longer. The picture drifts
in slowly all the time, so a screen that does not change never stands still; the band shows the time of day of the film.
The corner says how long was skipped before a shot (from 10 s) and how much faster it runs (from 1.2); a `badge` puts
its text there once those were shown. `jump` makes the camera start at the
shot's framing instead of travelling there, for a shot of another page.
"""
import argparse, asyncio, base64, bisect, datetime, json, re, subprocess, zoneinfo
from pathlib import Path
import common
common.ensure_deps()
from playwright.async_api import async_playwright
import audio

W, H, BAND, FPS = 1280, 720, 80, 30
VH = H - BAND
FULL = (0.0, 0.0, 1.0)   # the camera on the whole app: shift x, shift y, scale
DRIFT, DRIFT_FOR = 0.007, 20.0   # how much closer the camera comes each second, and for how long at most

# Every move is computed here frame by frame, so the stage's own transitions are off.
STILL = """<style>*{transition:none!important}
#cap{padding:0 176px;font-size:23px}
#clock,#fast{position:absolute;top:50%;transform:translateY(-50%);font:600 17px/1 'Plus Jakarta Sans',system-ui,sans-serif;color:#CFE8D5;display:none}
#clock{left:28px;font-variant-numeric:tabular-nums}
#fast{right:22px;background:#2E6F40;color:#fff;border-radius:999px;padding:8px 14px}
#old{position:absolute;left:0;top:0;width:__W__px;height:__VH__px;opacity:0;pointer-events:none}</style>"""

DRAW = """async s => {
  const $ = id => document.getElementById(id), app = $('app');
  if (app.getAttribute('src') !== s.frame) { app.src = s.frame; await app.decode(); }
  $('cam').style.transform = `translate(${s.cam[0]}px,${s.cam[1]}px) scale(${s.cam[2]})`;
  const spot = $('spot');
  if (s.spot) { const [x,y,w,h,o] = s.spot; Object.assign(spot.style, {opacity:o, left:x+'px', top:y+'px', width:w+'px', height:h+'px'}); }
  else spot.style.opacity = 0;
  $('cursor').style.display = s.cursor ? '' : 'none';
  if (s.cursor) { $('cursor').style.transform = `translate(${s.cursor[0]-13}px,${s.cursor[1]-3}px) scale(${s.cursor[2]})`; }
  const r = $('ripple');
  if (s.ripple) { const [x,y,k] = s.ripple; Object.assign(r.style, {left:x+'px', top:y+'px', opacity:0.9*(1-k), transform:`scale(${0.4+2.8*k})`}); }
  else r.style.opacity = 0;
  $('cap').textContent = s.cap; $('cap').style.opacity = s.capo;
  $('prog').style.width = (s.prog*100) + '%';
  $('clock').style.display = s.clock ? 'block' : 'none'; $('clock').textContent = s.clock || '';
  $('fast').style.display = s.fast ? 'block' : 'none'; $('fast').textContent = s.fast || '';
  const old = $('old'); old.style.opacity = s.fade ? s.fade[1] : 0;
  if (s.fade && old.getAttribute('src') !== s.fade[0]) { old.src = s.fade[0]; await old.decode(); }
  const card = (id, at) => { const e = $(id); e.style.display = at ? 'flex' : 'none';
    if (at) { e.style.opacity = at[1]; e.style.transform = `scale(${1 + Math.min(at[0], 20) * 0.007})`; e.getAnimations({subtree:true}).forEach(a => { a.pause(); a.currentTime = at[0]*1000; }); } };
  card('banner', s.banner); card('outro', s.outro);
}"""

def ease(k: float) -> float:
    k = min(max(k, 0.0), 1.0)
    return k * k * (3 - 2 * k)

class Raw:
    """The film of a run: its frames with their times (seconds from the first), and its log of commands."""
    def __init__(self, folder: Path):
        self.folder = folder
        frames = [json.loads(line) for line in (folder / "frames.jsonl").read_text().splitlines()]
        self.start = frames[0]["t"]
        self.times = [f["t"] - self.start for f in frames]
        self.names = [f["n"] for f in frames]
        self.events = [json.loads(line) for line in (folder / "events.jsonl").read_text().splitlines()]
        for e in self.events: e["at"] = e["t"] - self.start
        self.marks = {e["name"]: e["at"] for e in self.events if e["do"] == "mark"}
        self.end = max([self.times[-1], *(e["at"] for e in self.events)]) + 1
        self.notes = {e["name"]: e["box"] for e in self.events if e["do"] == "note"}

    def time(self, spec) -> float:
        """Seconds from the first frame for a number, "mark:<name>" or "mark:<name>+2.5"; exits when the film has no such time."""
        at = spec
        if not isinstance(spec, (int, float)):
            name, shift = spec.removeprefix("mark:"), 0.0
            if name not in self.marks and (m := re.fullmatch(r"(.+?)([+-][0-9.]+)", name)): name, shift = m.group(1), float(m.group(2))
            if not spec.startswith("mark:") or name not in self.marks:
                raise SystemExit(f"the film has no {spec!r} (marks: {', '.join(self.marks)})")
            at = self.marks[name] + shift
        # a command sent right as the filming began can be a moment older than the first frame
        if not -1 <= at <= self.end: raise SystemExit(f"{spec!r} is outside the film, which is {self.end:.0f} s long")
        return max(float(at), 0.0)

    def box(self, spec):
        if isinstance(spec, list): return spec
        name = spec.removeprefix("note:")
        if name not in self.notes: raise SystemExit(f"the film has no note {name!r} (notes: {', '.join(self.notes)})")
        return self.notes[name]

    def frame(self, at: float) -> str:
        i = max(bisect.bisect_right(self.times, at + 1e-6) - 1, 0)
        return (self.folder / "frames" / f"{self.names[i]:06d}.jpg").as_uri()

def camera(raw: Raw, cam) -> tuple:
    """The stage's shift and scale that put `cam`'s box in the middle, kept inside the app."""
    if not cam: return FULL
    x, y, w, h = raw.box(cam["box"])
    s = cam.get("scale", 1.3)
    return (min(0.0, max(W - W * s, W / 2 - (x + w / 2) * s)), min(0.0, max(VH - VH * s, VH / 2 - (y + h / 2) * s)), s)

def corner(shot: "Shot", since: float, skipped: float) -> str:
    """What the corner of the band says `since` seconds into a shot: what was skipped before it, then how much
    faster it runs, then its badge; None when the shot is shown as it happened."""
    skip = speed = None
    if skipped >= 10: skip = f"Bỏ qua {int(skipped // 60)} phút" if skipped >= 60 else f"Bỏ qua {round(skipped)} giây"
    if shot.speed >= 1.2 and since < shot.length:
        times = round(shot.speed) if shot.speed >= 3 else round(shot.speed * 2) / 2
        if times < 1.5: times = round(shot.speed, 1)   # a 1.2× shot is never "×1"
        speed = f"Tua nhanh ×{times:g}".replace(".", ",")
    first = min(2.0, shot.length / 3 if shot.badge and speed else shot.length / 2) if speed or shot.badge else 2.0
    if skip and since < first: return skip
    if speed and (not shot.badge or since < (2 * first if skip else first)): return speed
    return shot.badge

def drifted(cam: tuple, seconds: float) -> tuple:
    """The camera `seconds` into its shot: a little closer each second, around the middle of the picture."""
    more = 1 + min(max(seconds, 0.0), DRIFT_FOR) * DRIFT
    return (W / 2 - (W / 2 - cam[0]) * more, VH / 2 - (VH / 2 - cam[1]) * more, cam[2] * more)

class Shot:
    def __init__(self, raw: Raw, spec: dict, start: float):
        self.a, self.b = raw.time(spec["from"]), raw.time(spec["to"])
        if self.b < self.a: raise SystemExit(f"a shot ends before it starts: {spec}")
        self.start = start
        self.length = float(spec.get("in") or self.b - self.a)
        self.speed = (self.b - self.a) / self.length if self.length else 1.0
        self.cam = camera(raw, spec.get("cam"))
        self.badge, self.jump = spec.get("badge"), bool(spec.get("jump"))
        spot = spec.get("spot")
        self.spot = (raw.box(spot["box"]), spot.get("pad", 10)) if spot else None

    def raw_at(self, t: float) -> float:
        return min(self.a + (t - self.start) * self.speed, self.b)

    def out_at(self, at: float) -> float:
        return self.start + (at - self.a) / (self.speed or 1.0)

class Scene:
    def __init__(self, raw: Raw, spec: dict, start: float, voice_seconds: float):
        self.cap, self.start, self.shots = spec["cap"], start, []
        t = start
        for shot in spec["shots"]:
            self.shots.append(Shot(raw, shot, t))
            t += self.shots[-1].length
        self.end = max(t, start + voice_seconds + 0.6)

class Edit:
    """The whole video as a function of time."""
    def __init__(self, sc: dict, raw: Raw, voice: list):
        self.sc, self.raw = sc, raw
        filmed = raw.folder / "film.json"
        zone = sc.get("zone") or (json.loads(filmed.read_text()).get("zone") if filmed.exists() else None)
        self.zone = zoneinfo.ZoneInfo(zone or "UTC")
        self.intro_end = voice[0] + 1.6
        self.scenes, t = [], self.intro_end
        for spec, seconds in zip(sc["scenes"], voice[1:-1]):
            self.scenes.append(Scene(raw, spec, t, seconds))
            t = self.scenes[-1].end
        self.outro_at = t
        self.total = t + voice[-1] + 2.2 + sc["outro"].get("hold", 0)
        self.shots = [s for scene in self.scenes for s in scene.shots]
        self.clicks, self.typing = [], []
        for shot in self.shots:
            for e in raw.events:
                if e["do"] == "click" and shot.a <= e["at"] <= shot.b: self.clicks.append((shot.out_at(e["at"]), e["x"], e["y"]))
                if e["do"] == "type":
                    a, b = max(e["start"] - raw.start, shot.a), min(e["at"], shot.b)
                    if b - a > 0.2: self.typing.append((shot.out_at(a), shot.out_at(b)))

    def shot_at(self, t: float) -> int:
        return max(bisect.bisect_right([s.start for s in self.shots], t) - 1, 0)

    def cam_at(self, t: float) -> tuple:
        i = self.shot_at(t)
        shot = self.shots[i]
        cam = drifted(shot.cam, t - shot.start)
        before = drifted(self.shots[i - 1].cam, shot.start - self.shots[i - 1].start) if i else FULL
        if shot.jump: before = cam
        k = ease((t - shot.start) / 1.0)
        return tuple(before[j] + (cam[j] - before[j]) * k for j in range(3))

    def pointer_at(self, t: float, cam: tuple):
        """The hand: it travels to each click in the 0.8 s before it and rests there, on the app's own coordinates."""
        if not self.clicks: return None, None
        to_stage = lambda x, y: (cam[0] + x * cam[2], cam[1] + y * cam[2])
        place, press, ripple = None, 1.0, None
        before = (W * 0.62, VH * 0.72)
        for when, x, y in self.clicks:
            if t < when - 0.8: break
            k = ease((t - (when - 0.8)) / 0.8)
            place = (before[0] + (x - before[0]) * k, before[1] + (y - before[1]) * k)
            before = (x, y)
            if 0 <= t - when < 0.55: ripple, press = (*to_stage(x, y), (t - when) / 0.55), 0.82 if t - when < 0.12 else 1.0
            # an idle hand leaves the picture, and so does one whose screen a jump has left
            if t - when > 2.5 or any(shot.jump and when < shot.start <= t for shot in self.shots): place = None
        if not place: return None, ripple
        sx, sy = to_stage(*place)
        return (sx, sy, press), ripple

    def app_state(self, t: float) -> dict:
        i = self.shot_at(t)
        shot, cam = self.shots[i], self.cam_at(t)
        at = shot.raw_at(t)
        cursor, ripple = self.pointer_at(t, cam)
        spot = None
        if shot.spot and t - shot.start > 0.7:
            (x, y, w, h), pad = shot.spot
            spot = (cam[0] + x * cam[2] - pad, cam[1] + y * cam[2] - pad, w * cam[2] + 2 * pad, h * cam[2] + 2 * pad,
                    round(ease((t - shot.start - 0.7) / 0.5), 3))
        clock = datetime.datetime.fromtimestamp(self.raw.start + at, self.zone).strftime("%H:%M")
        fast = corner(shot, t - shot.start, shot.a - self.shots[i - 1].b if i else 0)
        fade = None
        if i and t - shot.start < 0.3:
            old = self.shots[i - 1]
            fade = (self.raw.frame(old.b), round(1 - (t - shot.start) / 0.3, 3))
            if old.cam != shot.cam or shot.jump: fade = None   # a fade between two framings would show a double picture
        return {"frame": self.raw.frame(at), "cam": cam, "spot": spot, "cursor": cursor, "ripple": ripple,
                "clock": "Giờ thật " + clock, "fast": fast, "fade": fade, "banner": None, "outro": None}

    def state(self, t: float) -> dict:
        if t < self.intro_end:
            out = ease((t - (self.intro_end - 0.7)) / 0.7)
            return {"frame": self.raw.frame(self.shots[0].a), "cam": FULL, "spot": None, "cursor": None, "ripple": None,
                    "clock": None, "fast": None, "fade": None, "outro": None, "banner": (t, round(1 - out, 3)),
                    "cap": self.sc["intro"].get("caption", ""), "capo": round(ease(t / 0.4) * (1 - out), 3),
                    "prog": t / self.total}
        if t >= self.outro_at:
            k = t - self.outro_at
            state = self.app_state(self.outro_at - 0.01)
            state.update(spot=None, cursor=None, ripple=None, fast=None, clock=None,
                         outro=(k, round(ease(k / 0.7), 3)), cap=self.sc["outro"].get("caption", ""),
                         capo=round(ease(k / 0.4), 3), prog=t / self.total)
            return state
        scene = next(s for s in reversed(self.scenes) if t >= s.start)
        state = self.app_state(t)
        state.update(cap=scene.cap, capo=round(ease((t - scene.start) / 0.3), 3), prog=t / self.total)
        return state

def stage_html(sc: dict) -> str:
    """build.py's stage with the film's frame in place of the live app, and the clock and the badge in its band."""
    intro, outro = sc["intro"], sc["outro"]
    host = (Path(__file__).parent / "stage.html").read_text()
    # the old picture of a cross-fade sits inside the camera, so it is framed as the new one is
    host = re.sub(r'<iframe id="app"[^>]*></iframe>', '<img id="app" style="width:__W__px;height:__VH__px;display:block"><img id="old">', host)
    host = host.replace('<div id="prog"></div>', '<div id="prog"></div><div id="clock"></div><div id="fast"></div>')
    host = host.replace("</head>", STILL + "</head>")
    host = (host.replace("__W__", str(W)).replace("__VH__", str(VH)).replace("__BAND__", str(BAND))
            .replace("__TITLE__", intro["title"]).replace("__SUBTITLE__", intro.get("subtitle", ""))
            .replace("__CHIPS__", "".join(f'<span class="chip">{c}</span>' for c in intro.get("chips", [])))
            .replace("__OUTRO_TITLE__", outro.get("title", intro["title"])).replace("__OUTRO_TAGLINE__", outro.get("tagline", "")))
    return host

async def render(edit: Edit, sc: dict, work: Path, ff: str) -> Path:
    """Draws every frame on the stage and writes them as silent.mp4."""
    stage = work / "stage.html"
    stage.write_text(stage_html(sc))
    silent = work / "silent.mp4"
    encoder = subprocess.Popen([ff, "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", str(FPS), "-i", "-", "-vf",
                                "scale=1920:1080:flags=lanczos:out_range=tv:out_color_matrix=bt709,format=yuv420p",
                                "-c:v", "libx264", "-crf", "14", "-preset", "medium", "-colorspace", "bt709",
                                "-color_primaries", "bt709", "-color_trc", "bt709", str(silent)], stdin=subprocess.PIPE)
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=common.chromium_exe(), args=["--allow-file-access-from-files", "--force-device-scale-factor=1.5"])
        context = await browser.new_context(viewport={"width": W, "height": H}, device_scale_factor=1.5)
        page = await context.new_page()
        await page.goto(stage.as_uri())
        cdp = await context.new_cdp_session(page)
        frames = range(int(edit.total * FPS))
        for n in frames:
            await page.evaluate(DRAW, edit.state(n / FPS))
            shot = await cdp.send("Page.captureScreenshot", {"format": "jpeg", "quality": 93})
            encoder.stdin.write(base64.b64decode(shot["data"]))
            if n % 300 == 0: print(f"drawn {n} of {frames.stop} frames", flush=True)
        await browser.close()
    encoder.stdin.close()
    if encoder.wait(): raise SystemExit("ffmpeg could not encode the frames")
    return silent

async def main(a):
    sc = json.loads(Path(a.scenario).read_text())
    raw = Raw(Path(a.raw).resolve())
    out = Path(a.out).resolve(); work = out / "work"; work.mkdir(parents=True, exist_ok=True)
    said = [sc["intro"]["say"], *[s["say"] for s in sc["scenes"]], sc["outro"]["say"]]
    voice = [audio.tts(text, str(work / f"n_{i}"), voice=sc.get("voice", "vi-VN-HoaiMyNeural"), tempo=sc.get("tempo", 1.0))
             for i, text in enumerate(said)]
    edit = Edit(sc, raw, [len(x) / audio.SR for x in voice])
    for i, scene in enumerate(edit.scenes, 1):
        shots = ", ".join(f"{s.a:.0f}-{s.b:.0f}s ×{s.speed:.1f}" for s in scene.shots)
        print(f"scene {i} at {scene.start:5.1f}s, {scene.end - scene.start:4.1f}s long: {shots}", flush=True)
    print(f"total {edit.total:.1f}s", flush=True)
    if a.plan: return
    ff = common.ffmpeg_exe()
    silent = await render(edit, sc, work, ff)
    starts = [0.25, *[s.start + 0.25 for s in edit.scenes], edit.outro_at + 0.25]
    click, chime, whoosh = audio.click(), audio.chime(), audio.whoosh()
    sfx = [(0.3, chime * 0.5), (edit.intro_end - 0.7, whoosh * 0.35), (edit.outro_at, whoosh * 0.35), (edit.outro_at + 0.35, chime * 0.5)]
    sfx += [(when, click * 0.8) for when, _, _ in edit.clicks]
    sfx += [(a_, audio.typing(b - a_) * 0.55) for a_, b in edit.typing]
    wav = work / "mix.wav"
    audio.mix(edit.total, list(zip(starts, voice)), sfx, audio.music(edit.total + 2, sc.get("bpm", 76)) * sc.get("music", 0.75), str(wav))
    final = out / (sc.get("name", "demo") + ".mp4")
    common.finish_video(silent, wav, final, edit.total, sc.get("max_mb"))
    spoken = "no voice, captions only: the voice service was not reached" if audio.TTS_OFF else "with narration"
    print("wrote", final, f"({edit.total:.1f} s, {final.stat().st_size / 1e6:.1f} MB, {spoken})", flush=True)
    if sc.get("max_mb") and final.stat().st_size > sc["max_mb"] * 1e6: print(f"WARNING: larger than max_mb = {sc['max_mb']}", flush=True)

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("scenario"); ap.add_argument("--raw", required=True); ap.add_argument("--out", required=True)
    ap.add_argument("--plan", action="store_true", help="only speak the scenes and print their times, without drawing")
    asyncio.run(main(ap.parse_args()))
