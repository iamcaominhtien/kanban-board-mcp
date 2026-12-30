"""The `claude` that a `start_board.py start --fake` board finds on its PATH: it stands in front of the stand-in CLI of
the tests (server/crates/fake-claude), which plays the AI. The stand-in plans, reads and asks by itself; what it does
not do is the work of a ticket. So before it runs, this wrapper does that work in the ticket's folder, as `story.json`
of the board says for the ticket's title: it writes files, commits them and records each criterion's result through the
board's own MCP tool, or lets the run ask its question. No real AI is started and nothing is paid.

  python3 fake_ai.py <board folder> <fake-claude binary> <arguments of claude...>
"""
import json, os, re, subprocess, sys, threading, time, urllib.request
from pathlib import Path

LAST_LOOK = "This is the last look at release "
ASKED_AGAIN = "does not say what the next one does differently"

def mcp(args: list, name: str, arguments: dict):
    """One tool call of the board's MCP server named in `--mcp-config`, with the run's own token."""
    server = json.loads(args[args.index("--mcp-config") + 1])["mcpServers"]["kanban"]
    body = {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": name, "arguments": arguments}}
    req = urllib.request.Request(server["url"], data=json.dumps(body).encode(), headers={
        "Authorization": server["headers"]["Authorization"], "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream"})
    # the address is the board's own, on this computer: never through a proxy
    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req, timeout=30) as r: text = r.read().decode()
    line = next((one[5:] for one in text.splitlines() if one.startswith("data:")), text)
    content = json.loads(line)["result"]["content"][0]["text"]
    try: return json.loads(content)
    except ValueError: return content

def git(*argv: str) -> str:
    # a failed commit must fail the run, not be followed by results that say the work passed
    return subprocess.run(["git", *argv], capture_output=True, text=True, check=True).stdout.strip()

def prompt_of(line: bytes) -> str:
    """The text of the first message the board sends on stdin."""
    try: content = json.loads(line)["message"]["content"]
    except (ValueError, KeyError, TypeError): return ""
    return content if isinstance(content, str) else "".join(b.get("text", "") for b in content if isinstance(b, dict))

def work(args: list, prompt: str, story: dict) -> dict:
    """The work of one try on a ticket, in the ticket's folder. Returns the variables the stand-in gets."""
    found = re.match(r"ai/([A-Z]+-\d+)-", git("branch", "--show-current"))
    if not found: return {}
    key = found[1]
    ticket = mcp(args, "get_ticket", {"ticket_id": key})
    plan = story["tickets"].get(ticket.get("title", ""))
    if not plan: return {}
    env = {"FAKE_CLAUDE_V2_BRANCH": key, "FAKE_CLAUDE_V2_NOTE_ASKED": plan.get("note", "")}
    if ASKED_AGAIN in prompt: return env
    if plan.get("asks") and "--resume" not in args:
        time.sleep(plan.get("seconds", 1))
        return {**env, "FAKE_CLAUDE_V2_ASKS": json.dumps(plan["asks"])}
    for name, text in plan["files"].items(): Path(name).write_text(text)
    git("add", "-A")
    # a later try writes the same files: there is nothing new to commit then
    if git("status", "--porcelain"): git("commit", "-q", "-m", f"{key}: {ticket['title']}")
    # a result older than the newest commit does not count, and git's times are whole seconds
    time.sleep(1.2)
    for criterion, result in zip(ticket.get("acceptance_criteria", []), plan["results"]):
        mcp(args, "ticket_items", {"item": "criterion", "action": "record_result", "ticket_id": key,
                                   "item_id": criterion["id"], "status": result[0], "note": result[1]})
    time.sleep(plan.get("seconds", 1))
    return env

def screenshot(story: dict, page: str, out: str) -> None:
    """A screenshot of one of the pages the tickets wrote, taken from the folder the run is in."""
    sys.path.insert(0, story["pylib"])
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=story["chromium"])
        tab = browser.new_page(viewport={"width": 640, "height": 400})
        tab.goto(Path(page).resolve().as_uri())
        tab.screenshot(path=out)
        browser.close()

def last_look(args: list, prompt: str, story: dict) -> None:
    """A screenshot of what each ticket made, on its ticket, as the last pass of a real team leaves them."""
    found = re.search(r"every ticket of the release in it: (.*?)\. Try", prompt, re.S)
    for key in found[1].split(", ") if found else []:
        plan = story["tickets"].get(mcp(args, "get_ticket", {"ticket_id": key}).get("title", ""))
        if not plan or not plan.get("picture"): continue
        Path("last-look-shots").mkdir(exist_ok=True)
        screenshot(story, plan["picture"], f"last-look-shots/{key}.png")
        mcp(args, "ticket_items", {"item": "test_case", "action": "add", "ticket_id": key, "title": "Last look",
                                   "status": "pass", "proof": f"![{key} at work](last-look-shots/{key}.png)"})

def main() -> int:
    board, stand_in, args = Path(sys.argv[1]), sys.argv[2], sys.argv[3:]
    if "--input-format" not in args: os.execv(stand_in, [stand_in, *args])
    story = json.loads((board / "story.json").read_text())
    first = sys.stdin.buffer.readline()
    prompt = prompt_of(first)
    env = {**os.environ, "FAKE_CLAUDE_MODE": "v2", **story["env"]}
    if LAST_LOOK in prompt: last_look(args, prompt, story)
    else: env.update(work(args, prompt, story))
    child = subprocess.Popen([stand_in, *args], env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE)

    def relay():
        """The first message, then whatever else the board sends while the run is on."""
        try:
            child.stdin.write(first); child.stdin.flush()
            for line in iter(sys.stdin.buffer.readline, b""): child.stdin.write(line); child.stdin.flush()
            child.stdin.close()
        except (BrokenPipeError, ValueError): pass
    threading.Thread(target=relay, daemon=True).start()
    # the stand-in's own words are about its test ticket: a film's board shows its own
    for line in iter(child.stdout.readline, b""):
        for old, new in story["words"].items(): line = line.replace(old.encode(), new.encode())
        sys.stdout.buffer.write(line); sys.stdout.buffer.flush()
    return child.wait()

if __name__ == "__main__":
    sys.exit(main())
