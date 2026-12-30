import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  home,
  ensureProject,
  createTicket,
  dragCard,
  pick,
} from "../lib/ui.mjs";

// A release and its tickets (issues #494, #497): make one, add tickets, approve; the board starts the first ticket by
// itself; one whose run ended well joins by itself and the next one starts with its code; one that fails its checks is
// sent back, corrected, and joins with all of its work. The runs are of the stand-in CLI (server/crates/fake-claude); what "the AI" writes is a few lines of
// shell that run in the ticket's folder before it.
export default {
  name: "AI release: its tickets join a branch of its own",
  group: "ai",
  clock: true,
  async run(s) {
    const p = s.page;
    const TEAM = "Backend team";
    const repo = s.server.dirs.repo;
    const page = () => p.getByTestId("release-page");
    const row = (key) => page().locator(`[data-row="${key}"]`);
    const says = (key, words, timeout = 30000) =>
      row(key)
        .getByText(words)
        .first()
        .waitFor({ timeout })
        .catch((e) => {
          throw new Error(`${key} never said ${words}: ${e.message}`);
        });
    const until = async (fn, what, ms = 60000) => {
      const t0 = Date.now();
      while (!(await fn().catch(() => null))) {
        if (Date.now() - t0 > ms)
          throw new Error(`timed out waiting for ${what}`);
        await p.waitForTimeout(200);
      }
    };
    const call = async (method, url, body) => {
      const res = await fetch(`${s.server.base}${url}`, {
        method,
        headers: body ? { "content-type": "application/json" } : {},
        body: body ? JSON.stringify(body) : undefined,
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`${method} ${url}: ${res.status} ${text}`);
      return text ? JSON.parse(text) : null;
    };
    const git = (...a) =>
      execFileSync("git", a, { cwd: repo, encoding: "utf8" }).trim();
    const files = () =>
      git("ls-tree", "-r", "--name-only", "release/5.12").split("\n");
    const shot = async (name) => {
      const dir = process.env.E2E_SHOTS;
      if (!dir) return;
      fs.mkdirSync(dir, { recursive: true });
      await p.screenshot({ path: path.join(dir, `${name}.png`) });
    };

    const TITLES = ["Add a", "Add c", "Add d"];
    const [A, C, D] = ["ALP-1", "ALP-2", "ALP-3"];
    let release = "";
    const gate = (name) => path.join(s.server.dirs.root, `go-${name}`);
    /** The board starts the runs: each one waits at a gate of its own until the step has looked at the page. */
    const open = (name) => fs.writeFileSync(gate(name), "");
    const wait = (name) => `while [ ! -e "${gate(name)}" ]; do sleep 0.2; done`;
    /** What the stand-in does in the folder of each ticket before its run ends. */
    const work = (lines) =>
      fs.writeFileSync(
        path.join(s.server.dirs.root, "fake.env"),
        [
          "export FAKE_CLAUDE_MODE=v2",
          "export GIT_AUTHOR_NAME=E2E GIT_AUTHOR_EMAIL=e2e@example.com",
          "export GIT_COMMITTER_NAME=E2E GIT_COMMITTER_EMAIL=e2e@example.com",
          'case "$(git branch --show-current 2>/dev/null)" in',
          ...Object.entries(lines).map(
            ([key, does]) =>
              `ai/${key}-*) ${does.join("\n")}\ngit add -A; git commit -q -m "${key}" >/dev/null 2>&1 || true ;;`,
          ),
          "esac",
          "",
        ].join("\n"),
      );
    const openRelease = async () => {
      await home(s);
      await p
        .getByRole("button", { name: new RegExp(`${release} `) })
        .first()
        .click();
      await page().waitFor();
    };

    let main = "";
    await s.step(
      "set up: three tickets, a team, and a folder for each ticket",
      async () => {
        s.server.signIn();
        await ensureProject(s);
        for (const title of TITLES) await createTicket(s, { title });
        const listed = await call("GET", "/projects");
        const pid = (listed.projects ?? listed)[0].id;
        await p
          .getByRole("button", { name: /^Members/ })
          .first()
          .click();
        await p.getByRole("button", { name: /^AI( \d+)?$/ }).click();
        await p
          .getByRole("button", { name: /Add AI team/ })
          .first()
          .click();
        const add = p.getByRole("dialog", { name: "Add AI team" });
        await add.getByRole("textbox", { name: "Name" }).fill(TEAM);
        await add.getByRole("textbox", { name: /Working folder/ }).fill(repo);
        await add.getByRole("button", { name: "Add team" }).click();
        await p.getByRole("heading", { name: TEAM, level: 1 }).waitFor();
        const test =
          "if [ -f e.txt ]; then echo 'e.txt is not wanted'; exit 1; fi; if [ -f d.txt ] && [ ! -f d2.txt ]; then echo 'd2.txt is missing'; exit 1; fi; echo ok";
        await call("PATCH", `/projects/${pid}/ai/settings`, {
          ops: {
            worktrees: {
              on: true,
              repo,
              handover: "local",
              base_branch: "main",
            },
            commands: { test, lint: "", build: "" },
          },
        });
        main = git("rev-parse", "main");
      },
    );

    await s.step(
      "journey 1: make a release, add three tickets, approve, and its branch exists",
      async () => {
        await home(s);
        await p.getByRole("button", { name: "New Ticket" }).click();
        await p
          .getByRole("button", { name: /Release$/ })
          .last()
          .click();
        await p.getByLabel("Version").fill("5.12 beta?");
        await p.getByRole("button", { name: "Create Ticket" }).click();
        await p.getByText("Write a title first").waitFor();
        await p.getByPlaceholder("Ticket title…").fill("Filters that stay");
        await p.getByRole("button", { name: "Create Ticket" }).click();
        await p.getByText(/^A version can have letters, digits/).waitFor();
        await p.getByLabel("Version").fill("5.12");
        await p.getByText("Branch: release/5.12").waitFor();
        await shot("release-new");
        await p.getByRole("button", { name: "Create Ticket" }).click();
        await page().waitFor();
        // a draft opens on its goal (issue #495); its tickets are on the next page
        await page().getByText("No goal yet").waitFor();
        await page().getByRole("button", { name: "Release", exact: true }).click();
        await page().getByText("No tickets yet.").waitFor();
        release = await page()
          .locator(".rl-second .rl-mono")
          .first()
          .innerText();
        const approve = page().getByRole("button", { name: "Approve" });
        if ((await approve.getAttribute("aria-disabled")) !== "true")
          throw new Error("an empty release can be approved");
        await shot("release-empty");
        for (const title of TITLES) {
          await page().getByRole("button", { name: "Add ticket" }).click();
          await p.getByRole("combobox", { name: "Find a ticket" }).fill(title);
          await p.getByRole("option", { name: new RegExp(title) }).click();
          await page()
            .getByRole("button", { name: title, exact: true })
            .waitFor();
        }
        await page().getByText("3 tickets", { exact: true }).waitFor();
        work({
          [A]: [wait("a"), "echo alpha > first.txt"],
          [C]: [wait("c"), "ls first.txt > seen.txt 2>&1", "echo c > c.txt"],
          [D]: [
            // the second try says first what it does differently, then writes the file its check misses
            `if [ -f d.txt ]; then ${wait("d2")}; echo d2 > d2.txt`,
            `else ${wait("d")}; echo d > d.txt; fi`,
            "export FAKE_CLAUDE_V2_NOTE='This time I write d2.txt too.'",
          ],
        });
        await approve.click();
        // the board starts the first ticket by itself
        await page().getByText("0 of 3 in, 1 at work, 2 waiting").waitFor({ timeout: 30000 });
        await page().getByText(`${A} is at work.`).waitFor();
        await shot("release-running");
        if (git("rev-parse", "release/5.12") !== main)
          throw new Error("the branch does not start at main");
      },
    );

    await s.step(
      "a release is not done by hand: dropped on Done it stays where it was, and the board says why",
      async () => {
        await home(s);
        await dragCard(p, release, "Done");
        await p.getByText("Use Go", { exact: true }).waitFor();
        const { status } = await call("GET", `/tickets/${release}`);
        if (status !== "in-progress") throw new Error(`it is ${status} now`);
      },
    );

    await s.step(
      "journey 2: the first ticket ends well and joins by itself; its own ticket has no Merge",
      async () => {
        await openRelease();
        open("a");
        await says(A, /^In$/, 60000);
        await page().getByText("1 of 3 in, 1 at work, 1 waiting").waitFor({ timeout: 30000 });
        await shot("release-joined");
        if (!files().includes("first.txt"))
          throw new Error("In is shown, but the code is not in the branch");
        if (git("rev-list", "--merges", "--count", "release/5.12") !== "1")
          throw new Error("there is not exactly one merge");
        await page()
          .getByRole("button", { name: TITLES[0], exact: true })
          .click();
        const d = p.getByRole("dialog", { name: `Ticket ${A}` });
        await d.getByText(/so there is no button Merge here\.$/).waitFor();
        await d.getByRole("button", { name: "Release 5.12" }).click();
        await page().waitFor();
      },
    );

    await s.step(
      "the second ticket starts with the first one's code",
      async () => {
        await openRelease();
        // stopped in between: its run is cancelled, nothing is set aside, and it goes on in the same folder
        await says(C, "At work, try 1 of 3");
        await page().getByRole("button", { name: "Stop", exact: true }).click();
        await p.getByText(/^1 run is at work: it is cancelled\./).waitFor();
        await p.getByRole("button", { name: "Stop the run" }).click();
        await page().getByText(/^Stopped by you\./).waitFor();
        await says(C, /^Waiting$/);
        await shot("release-stopped");
        await page().getByRole("button", { name: "Go on" }).click();
        open("c");
        await says(C, /^In$/, 60000);
        if (git("show", "release/5.12:seen.txt") !== "first.txt")
          throw new Error("the folder was not made from the release");
      },
    );

    await s.step(
      "journey 3: a failed check sends the ticket back; the correction joins with all of its work",
      async () => {
        await openRelease();
        open("d");
        await says(D, "Sent back with this list:", 60000);
        await says(D, "At work, try 2 of 3");
        await says(D, /^Tests failed on /);
        await shot("release-sent-back");
        if (files().includes("d.txt"))
          throw new Error("work that failed its check is in the release");
        open("d2");
        await says(D, /^In$/, 60000);
        await page().getByText("3 of 3 in").waitFor();
        await page().getByText("Ready", { exact: true }).waitFor();
        await shot("release-ready");
        const now = files();
        for (const name of ["first.txt", "c.txt", "d.txt", "d2.txt"])
          if (!now.includes(name))
            throw new Error(`${name} is not in the release`);
        if (git("rev-parse", "main") !== main)
          throw new Error("main was changed");
      },
    );

    let leftOut = "";
    await s.step(
      "a ticket that is set aside is answered in its row, and the answer can be taken back",
      async () => {
        const title = "Add e";
        const { version, project_id: projectId } = await call("GET", `/releases/${release}`);
        const made = await call("POST", `/projects/${projectId}/tickets`, { title });
        leftOut = made.id;
        // it fails its check and never says what it would do differently
        work({ [made.id]: ["echo e >> e.txt"] });
        await openRelease();
        await page().getByRole("button", { name: "Add ticket" }).click();
        await p.getByRole("combobox", { name: "Find a ticket" }).fill(title);
        await p.getByRole("option", { name: new RegExp(title) }).click();
        await says(made.id, /^Set aside/, 90000);
        const leave = row(made.id).getByRole("button", { name: /^Leave it for later/ });
        await leave.waitFor();
        await shot("release-set-aside");
        await pick(leave);
        const undo = row(made.id).getByRole("button", { name: /Undo/ });
        await undo.waitFor();
        await shot("release-undo");
        await undo.click();
        await leave.waitFor();
        await says(made.id, /^Set aside/);
        await pick(leave);
        await says(made.id, "Moved out", 40000);
        const { tickets } = await call("GET", `/releases/${release}`);
        if (tickets.find((t) => t.key === made.id)?.state !== "moved_out")
          throw new Error(`${made.id} is still in ${version}`);
        if (files().includes("e.txt")) throw new Error("work that was left out is in the release");
      },
    );

    // Story journey 2 (issue #484): the rest went on while one ticket failed, and the morning note says so.
    await s.step("the next morning's note says what joined and which ticket was left out", async () => {
      // a little under a day: what joined is counted over the last 24 hours
      await s.clock.forward(23);
      const told = `3 tickets joined 5.12 last night. ${leftOut} was taken out of the release.`;
      await until(async () => {
        const { items } = await call("GET", "/notifications?view=panel&tab=updates");
        return items.some((n) => n.kind === "morning_note" && JSON.stringify(n).includes(told));
      }, `the note that says: ${told}`);
      await s.shot("release-morning-note");
    });

    await s.step("a ticket's title opens its window over the release, and closing it comes back", async () => {
      await openRelease();
      await page().getByRole("button", { name: "Add e", exact: true }).first().click();
      // moved out: it is tried once more from here, also after the page was loaded again
      await p.getByRole("button", { name: "Try once more" }).waitFor();
      await s.shot("release-ticket-window");
      await p.keyboard.press("Escape");
      await page().getByRole("button", { name: "Add ticket" }).waitFor();
    });

    await s.step("a link out of that window goes where it says, not back to the release", async () => {
      await page().getByRole("button", { name: "Add e", exact: true }).first().click();
      await p.getByRole("button", { name: /^Write a page for/ }).click();
      // the Docs view, with nothing over it
      await p.getByRole("button", { name: /^Write a page for/ }).waitFor({ state: "detached" });
      await p.waitForTimeout(400);
      if (await page().getByRole("button", { name: "Add ticket" }).isVisible())
        throw new Error("the release opened over the page that was asked for");
      await s.shot("release-ticket-to-docs");
      await openRelease();
    });

    // the key of the ticket that is held back, for the step that accepts it
    let held;
    await s.step("a ticket whose branch brings a file of secrets is set aside", async () => {
      const title = "Add f";
      const { project_id: projectId } = await call("GET", `/releases/${release}`);
      const made = await call("POST", `/projects/${projectId}/tickets`, { title });
      held = made.id;
      // the run commits a file the board never takes to a release by itself
      work({ [held]: ["echo f > f.txt", "echo LOCAL=1 > .env", "git add -f .env"] });
      await openRelease();
      await page().getByRole("button", { name: "Add ticket" }).click();
      await p.getByRole("combobox", { name: "Find a ticket" }).fill(title);
      await p.getByRole("option", { name: new RegExp(title) }).click();
      await says(held, /^Set aside/, 55000);
    });

    await s.step("files that hold a ticket back are called fine by the person who accepts it", async () => {
      const made = { id: held };
      await pick(row(made.id).getByRole("button", { name: /^Accept anyway/ }));
      const ask = p.getByRole("dialog", { name: `Accept ${made.id} anyway?` });
      await ask.getByText(/`\.env` \(a secret or a login\)/).waitFor();
      await ask.getByText("Accepting also says you looked at these files and they are fine to push.").waitFor();
      await ask.getByRole("textbox").fill("A development default.");
      await shot("release-held-accept");
      await pick(ask.getByRole("button", { name: "Accept anyway" }));
      await says(made.id, /^In/, 60000);
      if (!files().includes(".env")) throw new Error("the ticket did not join with its file");
      const log = JSON.stringify((await call("GET", `/tickets/${made.id}`)).activity_log);
      if (!log.includes("Held files, fine by ")) throw new Error(`the activity does not say who: ${log}`);
    });

    const goButton = () => page().getByRole("button", { name: "Go, release 5.12" });
    const readyToGo = () => until(async () => (await call("GET", `/releases/${release}/before-go`)).ok, "Go", 55000);

    await s.step("a release that already holds a file of secrets is made ready", async () => {
      await openRelease();
      await page().getByRole("button", { name: "Seen", exact: true }).click();
      await readyToGo();
      // committed on the release branch by hand: no ticket can be asked about it
      const folder = git("worktree", "list", "--porcelain")
        .split("\n\n")
        .find((block) => block.includes("branch refs/heads/release/5.12"))
        .split("\n")[0]
        .replace("worktree ", "");
      const inFolder = (...a) => git("-C", folder, "-c", "user.email=e2e@example.com", "-c", "user.name=E2E", ...a);
      fs.mkdirSync(path.join(folder, "web"), { recursive: true });
      fs.writeFileSync(path.join(folder, "web", ".env"), "LOCAL=1\n");
      inFolder("add", "-f", "web/.env");
      inFolder("commit", "-qm", "settings by hand");
      await readyToGo();
    });

    await s.step("Go names the held file, a person accepts it there, and nothing is sent by that", async () => {
      await openRelease();
      await goButton().click();
      await p.getByRole("dialog", { name: "Go, release 5.12?" }).getByRole("button", { name: "Go", exact: true }).click();
      const note = page().getByText(/^Not sent\. .*`web\/\.env`/);
      await note.waitFor();
      await shot("release-go-held");
      await page().getByRole("button", { name: "Accept anyway" }).click();
      const ask = p.getByRole("dialog", { name: "Accept these files anyway?" });
      await ask.getByText("Accepting also says you looked at these files and they are fine to push.").waitFor();
      await ask.getByRole("button", { name: "Accept anyway" }).click();
      await page().getByText("Accepted. Press Go to send it.").waitFor();
      await note.waitFor({ state: "detached" });
      if (git("rev-parse", "main") !== main) throw new Error("accepting the file sent the release");
      const log = JSON.stringify((await call("GET", `/tickets/${release}`)).work_log);
      if (!log.includes("web/.env")) throw new Error(`the work log does not say it: ${log}`);
    });

    await s.step(
      "on a phone nothing leaves the page, and closing asks first and keeps the branch",
      async () => {
        await p.setViewportSize({ width: 390, height: 844 });
        const wide = await page()
          .locator(".rl-window")
          .evaluate((el) => el.scrollWidth - el.clientWidth);
        if (wide > 0) throw new Error(`the page is ${wide} px too wide`);
        await shot("release-phone");
        await page()
          .getByRole("button", { name: "Close", exact: true })
          .click();
        const ask = p.getByRole("dialog", { name: "Close release 5.12?" });
        await ask
          .getByText("The branch release/5.12 and all tickets stay.")
          .waitFor();
        await ask.getByRole("button", { name: "Close the release" }).click();
        await page()
          .getByText(/^Closed by you\./)
          .waitFor();
        await until(async () => git("rev-parse", "release/5.12"), "the branch");
        await p.setViewportSize({ width: 1440, height: 900 });
      },
    );
  },
};
