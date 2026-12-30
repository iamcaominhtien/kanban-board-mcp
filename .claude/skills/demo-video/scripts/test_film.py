"""The test scene of record.py and cut.py: films a tiny page while driving it, cuts it with scenarios/smoke-film.json
and checks what came out. No board and no AI. `python3 test_film.py` (a minute); it needs what setup.py installs."""
import base64, json, re, subprocess, sys, tempfile, threading, time, urllib.request
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import common

SCRIPTS = Path(__file__).parent
PAGE = """<!doctype html><meta charset="utf-8"><h1>Notes</h1><input id="note" aria-label="New note"><button>Add</button>
<ul id="list"><li>first</li></ul><p id="end"></p>
<div style="position:fixed;right:0;bottom:0"><button onclick="end.textContent='pressed'">Close</button><div style="position:absolute;inset:0"></div></div><script>
document.querySelector('button').onclick=()=>{const li=document.createElement('li');li.textContent=note.value;list.append(li);
setTimeout(()=>{end.textContent='Saved'},6000);};</script>"""

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args): pass

def send(port: int, **command) -> str:
    request = urllib.request.Request(f"http://127.0.0.1:{port}", data=json.dumps(command).encode())
    with urllib.request.urlopen(request, timeout=60) as answer: text = answer.read().decode()
    assert '"ok": false' not in text, f"{command}: {text}"
    return text

def film(folder: Path, url: str, port: int = 8797):
    recorder = subprocess.Popen([sys.executable, str(SCRIPTS / "record.py"), "--url", url, "--out", str(folder), "--port", str(port)],
                                stdout=subprocess.PIPE, text=True)
    try:
        assert "filming" in recorder.stdout.readline()
        send(port, do="mark", name="start")
        send(port, do="note", name="list", target="css:ul")
        send(port, do="type", target="css:input", text="milk and bread")
        send(port, do="click", target="role:button=Add", settle=0.5)
        send(port, do="mark", name="added")
        try: said = send(port, do="click", target="role:button=Close")
        except AssertionError as refused: said = str(refused)
        assert "covered" in said, f"a click on a covered button answered {said}"
        send(port, do="wait_for", target="text:Saved", timeout=20)
        time.sleep(1.5)
        assert "milk and bread" in send(port, do="look")
        send(port, do="mark", name="done")
        send(port, do="stop")
        assert recorder.wait(timeout=60) == 0
    finally: recorder.kill()

def dies(folder: Path, url: str, port: int = 8798):
    """A browser that crashed is said at once, and what was filmed is still made into raw.mp4."""
    recorder = subprocess.Popen([sys.executable, str(SCRIPTS / "record.py"), "--url", url, "--out", str(folder), "--port", str(port)],
                                stdout=subprocess.PIPE, text=True)
    def answer(**command):
        request = urllib.request.Request(f"http://127.0.0.1:{port}", data=json.dumps(command).encode())
        with urllib.request.urlopen(request, timeout=60) as reply: return reply.read().decode()
    try:
        assert "filming" in recorder.stdout.readline()
        time.sleep(1)
        answer(do="goto", url="chrome://crash")
        time.sleep(1)   # the browser says it crashed a moment after the goto fails
        said = answer(do="mark", name="after")
        assert '"ok": false' in said, f"the page crashed and a command still answered {said}"
        answer(do="stop")
        assert recorder.wait(timeout=60) != 0, "the film ended as if nothing happened"
        assert (folder / "raw.mp4").exists(), "no raw film of what was filmed before the crash"
    finally: recorder.kill()

def last_picture_kept(folder: Path):
    """A screen that changes twice at once and then stays still: the second picture must reach the film too."""
    import record
    film = record.Film(folder)
    now = time.time()
    for stamp, picture in ((now, b"first"), (now + 0.01, b"last")):
        film.frame(stamp, base64.b64encode(picture).decode())
    time.sleep(record.IDLE_GAP + 0.1)
    film.flush()   # what the recorder's loop does while nothing changes
    kept = [(folder / "frames" / f"{n:06d}.jpg").read_bytes() for n in range(film.count)]
    assert kept == [b"first", b"last"], f"kept {kept}"

def fade_stays_on_the_app(folder: Path):
    """In a cross-fade of two zoomed shots the old picture lies exactly on the new one, or the text shows double."""
    import cut
    from playwright.sync_api import sync_playwright
    dot = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
    sc = {"intro": {"title": "t"}, "outro": {}}
    state = {"frame": dot, "cam": [-300, -200, 1.6], "spot": None, "cursor": None, "ripple": None, "cap": "", "capo": 0, "prog": 0,
             "clock": None, "fast": None, "fade": [dot, 0.5], "banner": None, "outro": None}
    folder.mkdir()
    (folder / "stage.html").write_text(cut.stage_html(sc))
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=common.chromium_exe())
        page = browser.new_page(viewport={"width": cut.W, "height": cut.H})
        page.goto((folder / "stage.html").as_uri())
        page.evaluate(cut.DRAW, state)
        app, old = (page.locator(f"#{i}").bounding_box() for i in ("app", "old"))
        browser.close()
    assert app == old, f"the new picture is at {app}, the old one at {old}"

def fake_film(folder: Path, events: list, seconds: int = 400):
    """A film folder with one frame a second and the given log, for what needs no browser."""
    folder.mkdir()
    start = 1_700_000_000.0   # 2023-11-14 22:13:20 UTC
    (folder / "frames.jsonl").write_text("".join(json.dumps({"n": n, "t": start + n}) + "\n" for n in range(seconds)))
    (folder / "events.jsonl").write_text("".join(json.dumps({**e, "t": start + e["t"]}) + "\n" for e in events))
    (folder / "film.json").write_text(json.dumps({"zone": "Asia/Ho_Chi_Minh"}))

def says_what_was_shortened(folder: Path):
    """The band says what was skipped and what runs faster, shows the film's own time, and the hand reaches a click."""
    import cut
    fake_film(folder, [{"t": -0.05, "do": "mark", "name": "early"}, {"t": 12, "do": "mark", "name": "goal-set"}, {"t": 13, "do": "click", "x": 100, "y": 50},
                       {"t": 15, "do": "click", "x": 100, "y": 50}])
    raw = cut.Raw(folder)
    assert raw.time("mark:early") == 0, "a mark set just before the first frame arrived is the film's start"
    assert raw.time("mark:goal-set") == 12 and raw.time("mark:goal-set+2.5") == 14.5
    for outside in (500, "mark:goal-set+900"):
        try: raw.time(outside)
        except SystemExit: pass
        else: raise AssertionError(f"{outside} is past the end of the film and was taken")
    shots = [{"from": 10, "to": 16}, {"from": 40, "to": 46, "jump": True}, {"from": 200, "to": 224, "in": 8, "badge": "v1.1"},
             {"from": 224, "to": 230, "in": 4}, {"from": 230, "to": 236, "in": 5}]
    sc = {"intro": {"title": "t", "say": ""}, "outro": {"say": ""}, "scenes": [{"cap": "c", "say": "", "shots": shots}]}
    edit = cut.Edit(sc, raw, [1.0, 1.0, 1.0])
    at = lambda shot, after: edit.state(edit.shots[shot].start + after)
    assert at(0, 0.5)["fast"] is None
    assert at(1, 0.5)["fast"] == "Bỏ qua 24 giây", at(1, 0.5)["fast"]
    assert at(2, 0.5)["fast"] == "Bỏ qua 2 phút", at(2, 0.5)["fast"]   # 154 s: never more than was skipped
    assert at(2, 2.5)["fast"] == "Tua nhanh ×3", at(2, 2.5)["fast"]
    assert at(2, 6.5)["fast"] == "v1.1", at(2, 6.5)["fast"]
    assert at(3, 2.5)["fast"] == "Tua nhanh ×1,5", at(3, 2.5)["fast"]
    assert at(4, 2.5)["fast"] == "Tua nhanh ×1,2", at(4, 2.5)["fast"]   # never "×1"
    assert at(0, 0.5)["clock"] == "Giờ thật 05:13", at(0, 0.5)["clock"]
    assert at(0, 3.0)["cursor"], "no hand at the click"
    assert at(1, 0.5)["cursor"] is None, "the hand rests on a screen the click was not made on"

def main():
    common.ensure_deps()
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        last_picture_kept(tmp / "still")
        fade_stays_on_the_app(tmp / "fade")
        says_what_was_shortened(tmp / "said")
        (tmp / "site").mkdir(); (tmp / "site/index.html").write_text(PAGE)
        site = ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=str(tmp / "site")))
        threading.Thread(target=site.serve_forever, daemon=True).start()
        nobody = subprocess.run([sys.executable, str(SCRIPTS / "record.py"), "--url", "http://127.0.0.1:1/", "--out",
                                 str(tmp / "raw"), "--port", "8797"], capture_output=True, text=True, timeout=90)
        assert nobody.returncode and not (tmp / "raw").exists(), "a start that failed left its folder behind"
        film(tmp / "raw", f"http://127.0.0.1:{site.server_port}/")
        dies(tmp / "dies", f"http://127.0.0.1:{site.server_port}/")
        site.shutdown()
        assert (tmp / "raw/raw.mp4").stat().st_size > 1000, "no raw film"
        events = [json.loads(line)["do"] for line in (tmp / "raw/events.jsonl").read_text().splitlines()]
        assert events.count("click") == 2 and "type" in events, events
        assert "milk and bread" not in (tmp / "raw/events.jsonl").read_text(), "what was typed is in the log"
        first = next((tmp / "raw/frames").glob("*.jpg"))
        frame = subprocess.run([common.ffmpeg_exe(), "-i", str(first)], capture_output=True, text=True).stderr
        assert "1920x960" in frame, f"frames are not 1920x960: {frame}"
        subprocess.run([sys.executable, str(SCRIPTS / "cut.py"), str(SCRIPTS.parent / "scenarios/smoke-film.json"),
                        "--raw", str(tmp / "raw"), "--out", str(tmp / "out")], check=True)
        video = tmp / "out/smoke-film.mp4"
        said = subprocess.run([common.ffmpeg_exe(), "-i", str(video)], capture_output=True, text=True).stderr
        for part in ("1920x1080", "30 fps", "h264", "Audio: aac"): assert part in said, f"{part} is not in: {said}"
        assert video.stat().st_size <= 4_000_000
        still = subprocess.run([common.ffmpeg_exe(), "-i", str(video), "-vf", "freezedetect=n=-60dB:d=1", "-an", "-f", "null", "-"],
                               capture_output=True, text=True).stderr
        assert "freeze_start" not in still, "the picture stood still: " + " ".join(re.findall(r"freeze_\w+: [\d.]+", still))
        seconds = sum(float(x) * k for x, k in zip(re.search(r"Duration: (\d+):(\d+):([\d.]+)", said).groups(), (3600, 60, 1)))
        assert 8 < seconds < 40, seconds
        print(f"ok: {seconds:.1f} s")

if __name__ == "__main__": main()
