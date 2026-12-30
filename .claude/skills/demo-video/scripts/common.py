"""Paths and tools shared by the demo-video scripts: the Python packages it needs (installed once, outside the repo),
the headless Chromium Playwright already has, and an ffmpeg."""
import glob, importlib, json, os, shutil, subprocess, sys, urllib.parse
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
HOME = Path(os.environ.get("KB_DEMO_HOME", Path.home() / ".cache" / "kanban-demo-video"))
LIB = HOME / "pylib"
ASSETS = Path(os.environ.get("KB_DEMO_ASSETS", HOME / "assets"))   # outside the skill folder: the board rewrites that folder
sys.path.insert(0, str(LIB))

def ensure_deps():
    """numpy, playwright, imageio-ffmpeg, edge-tts: whatever is missing is installed into LIB (never into the repo)."""
    need = []
    for mod, pkg in (("numpy", "numpy"), ("playwright", "playwright"), ("imageio_ffmpeg", "imageio-ffmpeg"), ("edge_tts", "edge-tts")):
        try: __import__(mod)
        except ImportError: need.append(pkg)
    if need:
        LIB.mkdir(parents=True, exist_ok=True)
        subprocess.run([sys.executable, "-m", "pip", "install", "--quiet", "--target", str(LIB), *need], check=True)
        sys.path.insert(0, str(LIB)); importlib.invalidate_caches()

BOARDS = HOME / "boards"   # one file for each throwaway board that runs: build.py finds its board by the URL

def remember_board(port: int, info: dict):
    BOARDS.mkdir(parents=True, exist_ok=True)
    (BOARDS / f"{port}.json").write_text(json.dumps(info))

def board_of(url: str) -> dict:
    """What start_board.py noted of the board at `url` (its `clock`, time `zone`, `fake`), `{}` for any other board.

    A note counts only while the server it was made for runs: one left by a board that died without `stop` is removed,
    so another board that later gets the same port is not taken for a throwaway one."""
    try:
        address = urllib.parse.urlsplit(url)
        if address.hostname not in ("127.0.0.1", "localhost"): return {}
        note = BOARDS / f"{int(address.port)}.json"
        info = json.loads(note.read_text())
    except (OSError, ValueError, TypeError): return {}
    if _runs(info): return info
    note.unlink(missing_ok=True)
    return {}

def _runs(info: dict) -> bool:
    """Whether the server of a note still runs: its folder still names its process, and the process is there."""
    try:
        if int((Path(info["dir"]) / "pid").read_text()) != info["pid"]: return False
        os.kill(info["pid"], 0)
    except (OSError, ValueError, KeyError, TypeError): return False
    return True

def forget_board(folder: Path):
    for note in BOARDS.glob("*.json"):
        try:
            if json.loads(note.read_text()).get("dir") == str(folder): note.unlink()
        except (OSError, ValueError): pass

def chromium_exe() -> str:
    """The headless Chromium Playwright downloaded (or the one named by KB_DEMO_CHROMIUM)."""
    if os.environ.get("KB_DEMO_CHROMIUM"): return os.environ["KB_DEMO_CHROMIUM"]
    roots = [Path.home() / "Library/Caches/ms-playwright", Path.home() / ".cache/ms-playwright", Path(os.environ.get("PLAYWRIGHT_BROWSERS_PATH", "/nonexistent"))]
    for r in roots:
        for pat in ("chromium_headless_shell-*/*/chrome-headless-shell", "chromium-*/*/chrome", "chromium-*/*/Chromium.app/Contents/MacOS/Chromium"):
            hits = sorted(glob.glob(str(r / pat)))
            if hits: return hits[-1]
    raise SystemExit("No Chromium for Playwright. Run: python3 -m playwright install chromium-headless-shell (a download), "
                     "or set KB_DEMO_CHROMIUM to a Chromium binary.")

def ffmpeg_exe() -> str:
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        return shutil.which("ffmpeg") or sys.exit("No ffmpeg: run scripts/setup.py")

def finish_video(silent: Path, sound: Path, final: Path, total: float, max_mb=None):
    """Puts picture and sound into `final`. With `max_mb` (1 MB = 1,000,000 bytes) the picture is encoded again, in two
    passes, at the bit rate that fills 95% of the limit."""
    ff = ffmpeg_exe()
    video, rate = ["-c:v", "copy"], "192k"
    if max_mb:
        rate = "96k"
        bits = int(max_mb * 8_000_000 * 0.95 / total) - 96_000
        if bits < 100_000: sys.exit(f"max_mb {max_mb} is too small for {round(total)} s of video; the frames are in {silent.parent}")
        video = ["-t", f"{total:.3f}", "-c:v", "libx264", "-b:v", str(bits), "-preset", "slow", "-tune", "animation", "-pix_fmt", "yuv420p",
                 "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"]
        log = str(silent.parent / "pass")
        subprocess.run([ff, "-y", "-loglevel", "error", "-i", str(silent), *video, "-pass", "1", "-passlogfile", log, "-an", "-f", "null", os.devnull], check=True)
        video += ["-pass", "2", "-passlogfile", log]
    subprocess.run([ff, "-y", "-loglevel", "error", "-i", str(silent), "-i", str(sound), "-map", "0:v", "-map", "1:a", *video, "-c:a", "aac",
                    "-b:a", rate, "-movflags", "+faststart", "-shortest", str(final)], check=True)
