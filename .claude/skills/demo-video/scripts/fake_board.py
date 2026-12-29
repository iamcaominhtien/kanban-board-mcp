"""The board of `start_board.py start --fake`: a made-up bakery with an AI team and a release with no goal yet, and
what the AI says when it is asked (fake_ai.py plays it; no real AI, no account, nothing paid).

On it a person can do the whole way of a release by hand or with a scenario: type one sentence as the goal, ask the PM,
press "Plan it", approve, answer the question of one ticket, see one ticket set aside, read the morning note, press Go.
Everything named here is invented.
"""
import datetime, json, os, shlex, shutil, subprocess, sys
from pathlib import Path
import common

# the made-up owner of the shop, for every `git` on the board; the person's own git settings and hooks stay out of it
OWNER = {"GIT_AUTHOR_NAME": "Sam Baker", "GIT_AUTHOR_EMAIL": "sam@bakery.example",
         "GIT_COMMITTER_NAME": "Sam Baker", "GIT_COMMITTER_EMAIL": "sam@bakery.example",
         "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1"}

def described(why: str, inside: str, example: str) -> str:
    """A ticket's text with the parts the Ready check looks for."""
    return (f"## Why\n{why}\n## In\n{inside}\n## Not in\nAccounts and discounts.\n## Example\n{example}\n"
            "## Where\nThe order page.\n## Edge cases\nThe shop is closed.\n## Waits for\nNone")

PLAN = [
    {"title": "Choose a pickup time",
     "description": described("People wait in line in the morning.", "A list of open times on the order page.",
                              "An order at 07:10 can be picked up at 08:30."),
     "criteria": [{"text": "Only open hours can be picked", "check": "python3 -m unittest test_pickup"},
                  {"text": "The order shows its pickup time", "check": "Open an order and read the time"}],
     "sub_tasks": ["List the open times", "Show the time on the order"], "waits_for": []},
    {"title": "Pay at the counter or online",
     "description": described("Some customers want to pay before they come.", "The choice on the order page.",
                              "Sam orders two loaves and pays at the counter."),
     "criteria": [{"text": "An order can be paid at the counter", "check": "python3 -m unittest test_pay"}],
     "sub_tasks": ["Store how the order is paid"], "waits_for": [0]},
    {"title": "Text the customer when the order is ready",
     "description": described("Customers call to ask whether their bread is ready.", "One text when the order is done.",
                              "The order is marked ready at 08:20 and a text arrives."),
     "criteria": [{"text": "A text arrives when the order is ready", "check": "Mark an order ready and read the phone"}],
     "sub_tasks": ["Send the text"], "waits_for": [0]},
]

# the pages of the shop's order page that the tickets write; the last pass takes its pictures of them
PAGE = """<!doctype html><meta charset="utf-8"><body style="margin:0;width:640px;height:400px;background:#fff8ee;
font:18px system-ui,sans-serif;color:#3b2a1a"><div style="background:#7a4a21;color:#fff;padding:16px 28px;font-weight:700">
Corner Bakery</div><div style="padding:22px 28px"><h2 style="margin:0 0 16px">{head}</h2>{body}</div></body>
"""
CHOICE = ('<div style="display:inline-block;margin:0 10px 12px 0;padding:12px 20px;border-radius:10px;'
          'border:2px solid {edge};background:{back}">{text}</div>')

def _choices(options, chosen):
    return "".join(CHOICE.format(text=o, edge="#7a4a21" if o == chosen else "#d9c6b0",
                                 back="#f3e2cc" if o == chosen else "#fff") for o in options)

PICKUP_PAGE = PAGE.format(head="When will you pick it up?", body=_choices(["07:30", "08:00", "08:30", "09:00"], "08:30")
                          + "<p>2 loaves of sourdough, ready at 08:30.</p>")
PAY_PAGE = PAGE.format(head="How do you pay?", body=_choices(["At the counter"], "At the counter")
                       + "<p>2 loaves of sourdough. Pay when you pick them up.</p>")

# what happens in the folder of each ticket, by its title
TICKETS = {
    PLAN[0]["title"]: {
        "files": {"pickup.py": "OPEN = ['07:00', '07:30', '08:00', '08:30']\n\n\ndef can_pick(time):\n    return time in OPEN\n",
                  "test_pickup.py": "import unittest\nfrom pickup import can_pick\n\n\nclass Pickup(unittest.TestCase):\n"
                                    "    def test_open_hours_only(self):\n        self.assertTrue(can_pick('08:30'))\n"
                                    "        self.assertFalse(can_pick('23:00'))\n",
                  "pickup.html": PICKUP_PAGE},
        "results": [["pass", "Closed hours are not offered"], ["pass", "The order page shows 08:30"]],
        "picture": "pickup.html", "seconds": 4},
    PLAN[1]["title"]: {
        "asks": [{"text": "The shop has no card account yet. Start with paying at the counter only?", "reversible": True,
                  "options": [{"label": "Counter only for now", "cost": "Paying online comes later.", "suggested": True},
                              {"label": "Wait for the account", "cost": "The release goes out later."}]}],
        "files": {"pay.py": "def how_to_pay():\n    return ['counter']\n",
                  "test_pay.py": "import unittest\nfrom pay import how_to_pay\n\n\nclass Pay(unittest.TestCase):\n"
                                 "    def test_counter(self):\n        self.assertIn('counter', how_to_pay())\n",
                  "pay.html": PAY_PAGE},
        "results": [["pass", "Paid at the counter"]], "picture": "pay.html", "seconds": 4},
    PLAN[2]["title"]: {
        "files": {"sms.py": "ACCOUNT = None  # no text message account yet\n"},
        "results": [["fail", "No text message account is set up"]],
        # slow enough that the question of the ticket above is on screen alone before this one is set aside
        "note": "This time I look for the account in the shop's settings first.", "seconds": 20},
}

def _point(text, first, second):
    """A point of the goal that is not clear: its two answers, each with the line it adds to "Done when"."""
    return {"text": text, "options": [{"label": first[0], "suggested": True, "line": first[1]},
                                      {"label": second[0], "line": second[1]}]}

GOAL = {"goal": {"for_whom": "People who buy their bread every morning.",
                 "example": "At 07:10 Sam orders two loaves and picks them up at 08:30.",
                 "done_when": ["An order shows its pickup time"], "not_this_time": ["Home delivery"],
                 "reject_if": ["A customer still waits in line"]},
        "said": "They order ahead and walk past the line.",
        "points": [_point("Until when can a pickup time be changed?",
                          ("30 minutes before", "A pickup time can be changed until 30 minutes before"),
                          ("Until baking starts", "A pickup time can be changed until baking starts")),
                   _point("The shop is closed at that time. What then?",
                          ("Offer the next open time", "A closed time offers the next open one"),
                          ("Refuse the order", "A closed time refuses the order"))]}

# the stand-in's words are about its own test ticket
WORDS = {"Run pytest -q from the server folder.": "Run the tests before you report.",
         "Fixed add(); tests pass.": "Done. The tests pass.", "pytest -q": "python3 -m unittest -q",
         "calc.py": "orders.py"}

def zone_at(hour: int) -> str:
    """An `Etc/GMT` time zone in which it is now `hour` o'clock (a whole-hour zone; its sign reads the other way)."""
    now = datetime.datetime.now(datetime.timezone.utc).hour
    east = (hour - now + 12) % 24 - 12
    return f"Etc/GMT{-east:+d}" if east else "Etc/GMT"

def _write_private(path: Path, text: str, mode: int = 0o600):
    """A new file that only its owner can read, write or (with 0o700) run."""
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, mode), "w") as f: f.write(text)

def prepare(T: Path, fake_claude: Path, hour: int) -> dict:
    """Writes what the fake board needs into its folder and returns the variables its server starts with."""
    for sub in ("bin", "claude"): (T / sub).mkdir(mode=0o700, exist_ok=True)
    wrapper = Path(__file__).resolve().parent / "fake_ai.py"
    quoted = shlex.join(str(part) for part in (sys.executable, wrapper, T, fake_claude))
    _write_private(T / "bin" / "claude", f'#!/bin/sh\nexec {quoted} "$@"\n', 0o700)
    _write_private(T / "claude" / ".fake-login", "sam@bakery.example")
    common.ensure_deps()
    # the wrapper runs with the board's HOME, so it is told where the browser and the packages of this tool are
    story = {"tickets": TICKETS, "words": WORDS, "pylib": str(common.LIB), "chromium": common.chromium_exe(), "env": {
        "FAKE_CLAUDE_ACCOUNTS": "1",
        "FAKE_CLAUDE_GOAL": json.dumps(GOAL),
        "FAKE_CLAUDE_RELEASE_PLAN": json.dumps(PLAN), "FAKE_CLAUDE_RELEASE_PACE": "1.5",
        "FAKE_CLAUDE_RELEASE_READ": json.dumps({"delay": 3}),
        "FAKE_CLAUDE_RELEASE_LAST": json.dumps({"pictures": False, "notes":
            "Customers choose a pickup time and pay at the counter. Text messages are not in this release."}),
    }}
    _write_private(T / "story.json", json.dumps(story))
    return {"PATH": f"{T / 'bin'}{os.pathsep}{os.environ.get('PATH', '/usr/bin:/bin')}",
            "CLAUDE_CONFIG_DIR": str(T / "claude"), "FAKE_CLAUDE_ACCOUNTS": "1", "TZ": zone_at(hour),
            "KANBAN_DRAWIO_DIR": str(T / "none"), **OWNER}

def _pictures(out: Path):
    common.ensure_deps()
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=common.chromium_exe())
        page = browser.new_page(viewport={"width": 640, "height": 400})
        for name, html in PICTURES.items():
            page.set_content(html)
            page.screenshot(path=str(out / name))
        browser.close()

def _repository(T: Path) -> Path:
    """The code the team works on: a tiny shop with one passing test."""
    repo = T / "bakery"
    repo.mkdir(mode=0o700)
    (repo / "orders.py").write_text("def total(prices):\n    return sum(prices)\n")
    (repo / "test_orders.py").write_text("import unittest\nfrom orders import total\n\n\nclass Orders(unittest.TestCase):\n"
                                         "    def test_total(self):\n        self.assertEqual(total([2, 3]), 5)\n")
    (repo / ".gitignore").write_text("__pycache__/\n")
    git = shutil.which("git") or sys.exit("git is needed")
    env = {k: v for k, v in os.environ.items() if k not in ("GIT_DIR", "GIT_WORK_TREE")} | OWNER
    for args in (["init", "-q", "-b", "main"], ["add", "-A"], ["commit", "-qm", "The order page"]):
        subprocess.run([git, *args], cwd=repo, env=env, check=True)
    return repo

def seed(c, T: Path) -> dict:
    """The bakery's project through the board's API `c`: a few tickets, one AI team, its settings and release 2.4."""
    repo = _repository(T)
    pid = c("POST", "/projects", {"name": "Corner Bakery", "prefix": "BKR", "color": "#7A4A21"})["id"]
    team = c("POST", f"/projects/{pid}/ai/teams", {"name": "Order team", "working_dir": str(repo), "pack_key": "feature_ui"})
    c("PATCH", f"/projects/{pid}/ai/settings", {"ops": {
        "worktrees": {"on": True, "repo": str(repo), "handover": "local", "base_branch": "main"},
        "commands": {"test": "python3 -m unittest -q", "lint": "python3 -m py_compile orders.py",
                     "build": "python3 -m compileall -q ."}}})
    for title, status, kind in (("Show the allergens of each bread", "done", "task"),
                                ("Round the total on the receipt", "todo", "bug"),
                                ("Gift cards", "backlog", "story")):
        c("POST", f"/projects/{pid}/tickets", {"title": title, "status": status, "type": kind})
    release = c("POST", "/releases", {"project_id": pid, "title": "Order ahead", "version": "2.4"})
    return {"project": pid, "team": team["id"], "release": release["key"], "repo": str(repo)}
