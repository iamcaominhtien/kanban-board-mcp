import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { home, ensureProject, createTicket, openTicket } from "../lib/ui.mjs";

// The checks the board runs itself (issue #493), on a second ticket: run them and see them pass on the shown commit;
// break a test, commit and run again, with the failing line visible; commit after a pass and see the old result marked
// as older. The ticket's folder is made by a run of the stand-in CLI (server/crates/fake-claude).
async function releaseChecks(s) {
  const p = s.page;
  const TEAM = "Backend team";
  const repo = s.server.dirs.repo;
  const until = async (fn, what, ms = 20000) => {
    const t0 = Date.now();
    for (;;) {
      try {
        const v = await fn();
        if (v) return v;
      } catch {
        /* look again */
      }
      if (Date.now() - t0 > ms)
        throw new Error(`timed out waiting for ${what}`);
      await p.waitForTimeout(150);
    }
  };
  const call = async (method, url, body) => {
    const res = await fetch(`${s.server.base}${url}`, {
      method,
      headers: body ? { "content-type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* not JSON */
    }
    return { status: res.status, json, text };
  };
  const env = {
    ...process.env,
    GIT_AUTHOR_NAME: "E2E",
    GIT_AUTHOR_EMAIL: "e2e@example.com",
    GIT_COMMITTER_NAME: "E2E",
    GIT_COMMITTER_EMAIL: "e2e@example.com",
  };
  const git = (cwd, ...a) =>
    execFileSync("git", a, { cwd, encoding: "utf8", env }).trim();
  let folder = "";
  let project = "";
  const commit = (result) => {
    fs.writeFileSync(path.join(folder, "result.txt"), result);
    git(folder, "add", "-A");
    git(folder, "commit", "-q", "-m", "change the result");
    return git(folder, "rev-parse", "--short=7", "HEAD");
  };
  const openCard = async () => {
    await p
      .getByRole("button", { name: /ALP-2 / })
      .first()
      .getByText("Fix add", { exact: true })
      .click();
    const d = p.getByRole("dialog", { name: "Ticket ALP-2" });
    await d.waitFor();
    return d;
  };
  const checks = async () => {
    await home(s);
    const d = await openCard();
    await d.getByRole("tab", { name: "AI activity" }).click();
    const section = d.getByTestId("ticket-checks");
    await section.waitFor();
    return { d, section };
  };
  const state = (section, kind, words) =>
    section
      .getByTestId(`check-${kind}`)
      .getByText(words, { exact: true })
      .waitFor({ timeout: 20000 });
  const shotDir = process.env.E2E_SHOTS || null;
  const shot = async (locator, name) => {
    if (!shotDir) return;
    fs.mkdirSync(shotDir, { recursive: true });
    await locator
      .screenshot({ path: path.join(shotDir, `${name}.png`) })
      .catch(() => {});
  };

  await s.step(
    "set up: a ticket an AI worked on in a folder of its own, and the commands of the project",
    async () => {
      s.server.signIn();
      await p.setViewportSize({ width: 1440, height: 900 });
      await home(s);
      await createTicket(s, { title: "Fix add" });
      const projects = (await call("GET", "/projects")).json;
      project = (
        Array.isArray(projects) ? projects : projects.projects
      )[0].id;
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
      const settings = await call("PATCH", `/projects/${project}/ai/settings`, {
        ops: {
          worktrees: { on: true, repo, handover: "local", base_branch: "main" },
          commands: {
            test: "cat result.txt; grep -q ok result.txt",
            lint: "true",
            build: "",
          },
        },
      });
      if (settings.status !== 200)
        throw new Error(`settings: ${settings.status} ${settings.text}`);
      s.server.fake({ FAKE_CLAUDE_MODE: "v2" });
      await home(s);
      const d = await openCard();
      await d.getByRole("button", { name: "Unassigned" }).click();
      await p.getByRole("button", { name: new RegExp(`^${TEAM}`) }).click();
      await p.getByRole("button", { name: "Assign & start" }).click();
      await d.getByRole("button", { name: new RegExp(`^${TEAM}`) }).waitFor();
      await d.getByRole("button", { name: "Close", exact: true }).click();
      await d.waitFor({ state: "detached" });
      await p
        .getByRole("button", { name: /ALP-2 Fix add Finished/ })
        .waitFor({ timeout: 60000 });
      folder = (
        await until(
          async () =>
            (await call("GET", "/tickets/ALP-2/ai/worktree")).json?.path,
          "the folder",
        )
      ).toString();
      commit("ok: add() returns the sum\n");
    },
  );

  await s.step(
    "journey 1: run the checks and see them pass on the shown commit",
    async () => {
      const head = git(folder, "rev-parse", "--short=7", "HEAD");
      const { d, section } = await checks();
      await state(section, "test", "Not run yet");
      await section.getByRole("button", { name: "Run the checks" }).click();
      await state(section, "test", "Passed");
      await state(section, "lint", "Passed");
      await state(section, "build", "Skipped");
      await section.getByText("No command set", { exact: true }).waitFor();
      await section.getByText(`On ${head}`).waitFor();
      await section
        .getByRole("button", { name: "Show output of Tests" })
        .click();
      await section
        .getByLabel("End of the output")
        .getByText("ok: add() returns the sum")
        .waitFor();
      await shot(section, "checks-passed");
      await d.getByRole("button", { name: "Close", exact: true }).click();
    },
  );

  await s.step(
    "journey 2: break a test, commit, run again: failed, with the failing line visible",
    async () => {
      const head = commit("✗ add() returns the difference\n");
      const { d, section } = await checks();
      await section
        .getByText(`For an older version. The branch is now at ${head}.`)
        .waitFor();
      await section.getByRole("button", { name: "Run the checks" }).click();
      await state(section, "test", "Failed");
      await section
        .getByTestId("check-test")
        .getByText(/exit code 1$/)
        .waitFor();
      await section
        .getByLabel("End of the output")
        .locator("em")
        .getByText("✗ add() returns the difference")
        .waitFor();
      await section.getByText(`On ${head}`).waitFor();
      await shot(section, "checks-failed");
      await d.getByRole("button", { name: "Close", exact: true }).click();
    },
  );

  await s.step(
    "journey 3: a commit after a pass marks the old result as older",
    async () => {
      const passed = commit("ok: add() returns the sum again\n");
      let view = await checks();
      await view.section
        .getByRole("button", { name: "Run the checks" })
        .click();
      await state(view.section, "test", "Passed");
      await view.d.getByRole("button", { name: "Close", exact: true }).click();
      const newer = commit("ok: one more change\n");
      view = await checks();
      await state(view.section, "test", `Passed on ${passed}`);
      await view.section
        .getByText(`For an older version. The branch is now at ${newer}.`)
        .waitFor();
      if (await view.section.getByText(`On ${passed}`, { exact: true }).count())
        throw new Error("an old commit is named as the current one");
      await shot(view.section, "checks-older");
      await view.d.getByRole("button", { name: "Close", exact: true }).click();
    },
  );

  await s.step(
    "on a phone, the state of an older result stays inside its row and does not cover the name",
    async () => {
      await p.setViewportSize({ width: 390, height: 844 });
      const { d, section } = await checks();
      for (const kind of ["test", "lint", "build"]) {
        const row = section.getByTestId(`check-${kind}`);
        const [box, name, side] = await Promise.all([
          row.boundingBox(),
          row.locator("b").first().boundingBox(),
          row.locator(".ck-side").first().boundingBox(),
        ]);
        if (side.x + side.width > box.x + box.width || box.x + box.width > 390)
          throw new Error(`the state of ${kind} is outside its row`);
        const apart =
          side.x >= name.x + name.width || side.y >= name.y + name.height;
        if (!apart) throw new Error(`the state of ${kind} covers its name`);
      }
      await shot(section, "checks-phone");
      await d.getByRole("button", { name: "Close", exact: true }).click();
      await p.setViewportSize({ width: 1440, height: 900 });
    },
  );

  await s.step(
    "a merge that is open in the folder: no check starts, the section says why, and the merge is untouched",
    async () => {
      const main = git(folder, "rev-parse", "--abbrev-ref", "HEAD");
      git(folder, "checkout", "-q", "-b", "e2e-other", "HEAD~1");
      commit("ok: another way\n");
      git(folder, "checkout", "-q", main);
      try {
        git(folder, "merge", "e2e-other");
      } catch {
        /* the conflict is what this step needs */
      }
      const conflict = git(folder, "status", "--porcelain");
      if (!conflict.startsWith("UU"))
        throw new Error(`no conflict: ${conflict}`);
      const { d, section } = await checks();
      await section.getByText(/^A merge is open in this folder/).waitFor();
      await shot(section, "checks-merge-open");
      const refused = await call("POST", "/tickets/ALP-2/checks", {});
      if (refused.status !== 409)
        throw new Error(`started: ${refused.status} ${refused.text}`);
      if (git(folder, "status", "--porcelain") !== conflict)
        throw new Error("the open merge was changed");
      git(folder, "merge", "--abort");
      // the section reads the folder again by itself
      await section
        .getByText(/^A merge is open in this folder/)
        .waitFor({ state: "detached", timeout: 20000 });
      await d.getByRole("button", { name: "Close", exact: true }).click();
    },
  );

  await s.step(
    "Done while the checks run: the section says that the hand-over waits, and the work is merged when they have ended",
    async () => {
      const go = path.join(path.dirname(repo), "checks-go");
      const url = `/projects/${project}/ai/settings`;
      const { ops } = (await call("GET", url)).json;
      ops.commands.test = `while [ ! -e "${go}" ]; do sleep 0.2; done`;
      await call("PATCH", url, { ops });
      const { d, section } = await checks();
      await section.getByRole("button", { name: "Run the checks" }).click();
      await section
        .getByTestId("check-test")
        .getByText(/^Running/)
        .waitFor();
      const done = await call("PATCH", "/tickets/ALP-2", { status: "done" });
      if (done.status !== 200) throw new Error(`done: ${done.text}`);
      const waits = section.getByText(
        "The hand-over of this ticket waits until the checks have ended.",
      );
      await waits.waitFor();
      await shot(section, "checks-handover-waits");
      fs.writeFileSync(go, "");
      await waits.waitFor({ state: "detached", timeout: 20000 });
      await until(() => !fs.existsSync(folder), "the merge");
      git(repo, "cat-file", "-e", "main:result.txt");
      await d.getByRole("button", { name: "Close", exact: true }).click();
    },
  );
}

export default {
  name: "AI release: criteria keep their results, a review its findings, the board runs the checks itself",
  group: "ai",
  soft: !!process.env.E2E_SOFT,
  async run(s) {
    const p = s.page;
    const dlg = () => p.getByRole("dialog", { name: /^Ticket / });
    const base = new URL(s.server.base).origin;
    const api = async (method, path, data) => {
      const r = await p.request.fetch(`${base}${path}`, { method, data });
      if (!r.ok())
        throw new Error(
          `${method} ${path}: ${r.status()} ${(await r.text()).slice(0, 300)}`,
        );
      return r.json();
    };
    const finding = async (args) => {
      const r = await p.request.fetch(`${base}/mcp/`, {
        method: "POST",
        headers: {
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        data: {
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "ticket_items",
            arguments: {
              ticket_id: "ALP-1",
              item: "finding",
              action: "add",
              ...args,
            },
          },
        },
      });
      const text = await r.text();
      if (!r.ok() || /"isError":\s*true/.test(text))
        throw new Error(
          "MCP ticket_items: " + r.status() + " " + text.slice(0, 300),
        );
    };
    const record = async (nth, body) => {
      const ticket = await api("GET", "/tickets/ALP-1");
      await api(
        "POST",
        `/tickets/ALP-1/criteria/${ticket.acceptance_criteria[nth].id}/result`,
        body,
      );
    };
    const words = "What must be true";
    const how = "How to check it";

    await s.step("set up: a project and one ticket", async () => {
      await ensureProject(s);
      await createTicket(s, { title: "Old links still open" });
      await openTicket(s, "ALP-1");
      await dlg().getByText("No criteria yet.").waitFor();
    });

    await s.step("add two criteria with their check", async () => {
      await dlg().getByRole("button", { name: "Add criterion" }).click();
      for (const [text, check] of [
        ["An old link opens", "Open /b/7, 9 tickets show"],
        ["Two filters work", "Open /b/7?tag=ui, 3 show"],
      ]) {
        await dlg().getByRole("textbox", { name: words }).fill(text);
        await dlg().getByRole("textbox", { name: how }).fill(check);
        await dlg().getByRole("textbox", { name: how }).press("Enter");
        await dlg().getByText(check).waitFor();
      }
      await dlg().getByRole("textbox", { name: words }).press("Escape");
      await dlg().getByText("0 of 2 ticked").waitFor();
    });

    await s.step(
      "a tick without a result says so, and the note explains it",
      async () => {
        await dlg().getByRole("checkbox", { name: "Two filters work" }).click();
        await dlg()
          .getByRole("button", { name: "Ticked without a check" })
          .click();
        await dlg()
          .getByRole("dialog", { name: "Result of the check" })
          .getByText("The tick alone is no proof.")
          .waitFor();
        await p.keyboard.press("Escape");
        await dlg()
          .getByRole("dialog", { name: "Result of the check" })
          .waitFor({ state: "detached" });
      },
    );

    await s.step(
      "a recorded pass ticks the criterion and shows its note",
      async () => {
        await record(0, { status: "pass", note: "9 tickets shown" });
        await dlg()
          .getByRole("button", { name: "Passed", exact: true })
          .click();
        await dlg()
          .getByRole("dialog", { name: "Result of the check" })
          .getByText("9 tickets shown")
          .waitFor();
        await dlg()
          .getByRole("checkbox", { name: "An old link opens" })
          .and(p.locator(":checked"))
          .waitFor();
        await p.keyboard.press("Escape");
      },
    );

    await s.step(
      "changing the words takes the result and the tick away",
      async () => {
        await dlg()
          .getByRole("button", { name: "Edit criterion" })
          .first()
          .click({ force: true });
        await dlg()
          .getByRole("textbox", { name: words })
          .fill("An old link still opens");
        await dlg().getByRole("textbox", { name: words }).press("Enter");
        await dlg()
          .getByText("The old result is gone, because the words changed.")
          .waitFor();
        await dlg()
          .getByRole("checkbox", { name: "An old link still opens" })
          .and(p.locator(":not(:checked)"))
          .waitFor();
        await dlg()
          .getByRole("button", { name: "Passed", exact: true })
          .waitFor({ state: "detached" });
      },
    );

    await s.step("a failed check shows as failed", async () => {
      await record(0, { status: "fail", note: "Shows 7 tickets, 9 expected" });
      await dlg().getByRole("button", { name: "Failed" }).click();
      await dlg()
        .getByRole("dialog", { name: "Result of the check" })
        .getByText("Shows 7 tickets, 9 expected")
        .waitFor();
      await p.keyboard.press("Escape");
    });

    await s.step(
      "findings of a review: fix one, decline one, open it again",
      async () => {
        await finding({ text: "The skipped filter is not named in the bar" });
        await finding({ text: "Two names for one function", must_fix: false });
        const review = dlg().getByRole("region", {
          name: "Findings of the review",
        });
        await review.getByText("Must fix").waitFor();
        await review.getByText("Can wait").waitFor();
        await review
          .getByRole("button", { name: "Mark as fixed" })
          .first()
          .click();
        await review.getByText("Fixed", { exact: true }).waitFor();
        await review.getByRole("button", { name: "Decline" }).click();
        await review.getByText("Declined", { exact: true }).waitFor();
        await review.getByText("0 open, 2 closed").waitFor();
        await review
          .getByRole("button", { name: "Open again" })
          .first()
          .click();
        await review.getByText("1 open, 1 closed").waitFor();
      },
    );

    await s.step(
      "on a narrow window the chip moves under the words",
      async () => {
        await p.setViewportSize({ width: 390, height: 844 });
        await dlg().getByRole("button", { name: "Failed" }).click();
        const pop = await dlg()
          .getByRole("dialog", { name: "Result of the check" })
          .boundingBox();
        if (pop.x < 0 || pop.x + pop.width > 390)
          throw new Error(`the note leaves the window: ${JSON.stringify(pop)}`);
        await p.keyboard.press("Escape");
      },
    );

    await releaseChecks(s);
  },
};
