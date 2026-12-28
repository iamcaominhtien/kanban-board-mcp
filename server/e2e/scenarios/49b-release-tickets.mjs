import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  home,
  ensureProject,
  createTicket,
  openTicket,
  closeTicket,
  dragCard,
} from "../lib/ui.mjs";

// A release and its tickets (issue #494): make one, add tickets, approve; a ticket whose run ended well joins by
// itself and the next one starts with its code; one that fails its checks is sent back, corrected, and joins with all
// of its work. The runs are of the stand-in CLI (server/crates/fake-claude); what "the AI" writes is a few lines of
// shell that run in the ticket's folder before it.
export default {
  name: "AI release: its tickets join a branch of its own",
  group: "ai",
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
    /** What the stand-in does in the folder of a ticket before its run ends. */
    const work = (key, lines) =>
      fs.writeFileSync(
        path.join(s.server.dirs.root, "fake.env"),
        [
          `case "$(git branch --show-current 2>/dev/null)" in ai/${key}-*)`,
          "  export GIT_AUTHOR_NAME=E2E GIT_AUTHOR_EMAIL=e2e@example.com",
          "  export GIT_COMMITTER_NAME=E2E GIT_COMMITTER_EMAIL=e2e@example.com",
          ...lines.map((line) => `  ${line}`),
          `  git add -A; git commit -q -m "${key}" >/dev/null 2>&1 || true ;;`,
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
    const assign = async (key) => {
      await home(s);
      const d = await openTicket(s, key);
      await d.getByRole("button", { name: "Unassigned" }).click();
      await p.getByRole("button", { name: new RegExp(`^${TEAM}`) }).click();
      await p.getByRole("button", { name: "Assign & start" }).click();
      await d.getByRole("button", { name: new RegExp(`^${TEAM}`) }).waitFor();
      await closeTicket(s);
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
          "if [ -f d.txt ] && [ ! -f d2.txt ]; then echo 'd2.txt is missing'; exit 1; fi; echo ok";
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
        await approve.click();
        await page().getByText("0 of 3 in, 3 waiting").waitFor();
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
        work(A, ["echo alpha > first.txt"]);
        await assign(A);
        await openRelease();
        await says(A, /^In$/, 60000);
        await page().getByText("1 of 3 in, 2 waiting").waitFor();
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
        work(C, ["ls first.txt > seen.txt 2>&1", "echo c > c.txt"]);
        await assign(C);
        await openRelease();
        await says(C, /^In$/, 60000);
        if (git("show", "release/5.12:seen.txt") !== "first.txt")
          throw new Error("the folder was not made from the release");
      },
    );

    await s.step(
      "journey 3: a failed check sends the ticket back; the correction joins with all of its work",
      async () => {
        work(D, ["echo d > d.txt"]);
        await assign(D);
        await openRelease();
        await says(D, "Sent back with this list:", 60000);
        await says(D, "At work, try 2 of 3");
        await says(D, /^Tests failed on /);
        await shot("release-sent-back");
        if (files().includes("d.txt"))
          throw new Error("work that failed its check is in the release");
        work(D, ["echo d2 > d2.txt"]);
        await call("POST", `/tickets/${D}/ai/run`, {});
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
