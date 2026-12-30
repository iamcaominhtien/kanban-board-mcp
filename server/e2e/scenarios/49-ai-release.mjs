import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  ensureProject,
  createTicket,
  openTicket,
  closeTicket,
  home,
  pick,
} from "../lib/ui.mjs";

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
    "a long output is reached and scrolled with the keyboard alone",
    async () => {
      const lines = Array.from({ length: 60 }, (_, at) => `line ${at + 1}`);
      commit(`${lines.join("\n")}\nok: the last line\n`);
      const { d, section } = await checks();
      await section.getByRole("button", { name: "Run the checks" }).click();
      await state(section, "test", "Passed");
      await section
        .getByRole("button", { name: "Show output of Tests" })
        .focus();
      await p.keyboard.press("Enter");
      const output = section.getByLabel("End of the output");
      await output.getByText("ok: the last line").waitFor();
      const top = () => output.evaluate((el) => el.scrollTop);
      const reached = () =>
        output.evaluate((el) => el === document.activeElement);
      for (let at = 0; at < 3 && !(await reached()); at += 1)
        await p.keyboard.press("Tab");
      if (!(await reached())) throw new Error("Tab does not reach the output");
      const before = await top();
      await p.keyboard.press("PageUp");
      await until(async () => (await top()) < before, "the output scrolls up");
      await shot(section, "checks-output-keyboard");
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
  name: "AI release: criteria keep their results, a review its findings, the board runs the checks, questions take one click",
  group: "ai",
  soft: !!process.env.E2E_SOFT,
  // the last step lets the board's clock pass the wait of a question
  clock: true,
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
    let team;
    let project;
    // A run that stops with one question: two choices, the first suggested, the work can be undone.
    const askFrom = async (title, key, question) => {
      s.server.fake({
        FAKE_CLAUDE_MODE: "v2",
        FAKE_CLAUDE_V2_ASKS: JSON.stringify([
          {
            text: question,
            reversible: true,
            options: [
              { label: "Leave it for 5.13", cost: "The others go out.", suggested: true },
              { label: "Try once more", cost: "An hour more." },
            ],
          },
        ]),
      });
      await home(s);
      await createTicket(s, { title });
      await api("PATCH", `/tickets/${key}`, { assignee: team });
      await openTicket(s, key);
      const card = dlg().getByRole("article", { name: "Frontend team asks" });
      await card.getByText(question).waitFor({ timeout: 40000 });
      return card;
    };
    const choice = (card, label) =>
      card.getByRole("button", { name: new RegExp(`^(\\S+ )?${label}`) });
    const rowOf = async (key) =>
      (await api("GET", `/projects/${project}/questions?ticket=${key}`))[0];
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
          .and(p.locator(':checked'))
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
          .and(p.locator(':not(:checked)'))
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
        await p.setViewportSize({ width: 1440, height: 900 });
        await closeTicket(s);
      },
    );

    await releaseChecks(s);

    await s.step("a team asks a question: one click answers it, Undo takes it back", async () => {
      s.server.signIn();
      project = (await api("GET", "/projects"))[0].id;
      team = (
        await api("POST", `/projects/${project}/ai/teams`, {
          name: "Frontend team",
          working_dir: s.server.dirs.repo,
        })
      ).id;
      const card = await askFrom("Release notes", "ALP-3", "Leave the note for 5.13?");
      await card.getByText("Stops the work").waitFor();
      await card.getByText("Suggested").waitFor();
      await pick(choice(card, "Leave it for 5.13"));
      await card.getByText(/^Sent in \d+ s$/).waitFor();
      await card.getByRole("button", { name: "Undo" }).click();
      await choice(card, "Try once more").and(p.locator(":not([aria-disabled=true])")).waitFor();
      if ((await rowOf("ALP-3")).state !== "open") throw new Error("Undo left the answer in");
      await s.shot("undone");
    });

    await s.step("Undo shows in every window and after a reload, also where the computer's clock is wrong", async () => {
      // two more windows, on computers whose clock is a minute before the board's and a minute after it
      const window = async (ahead) => {
        const context = await s.browser.newContext({ viewport: { width: 1440, height: 900 } });
        await context.addInitScript((ms) => {
          const real = Date.now.bind(Date);
          Date.now = () => real() + ms;
        }, ahead);
        const page = await context.newPage();
        const openIt = async () => {
          await page.goto(base);
          await page.getByText("Release notes", { exact: true }).first().click();
          const its = page
            .getByRole("dialog", { name: "Ticket ALP-3" })
            .getByRole("article", { name: "Frontend team asks" });
          await its.waitFor();
          return its;
        };
        return { context, openIt, its: await openIt() };
      };
      const others = [await window(60_000), await window(-60_000)];
      const seconds = async (its) => {
        const line = its.getByText(/^Sent in \d+ s$/);
        await line.waitFor({ timeout: 4000 });
        await its.getByRole("button", { name: "Undo" }).waitFor({ timeout: 1000 });
        return Number(/\d+/.exec(await line.innerText())[0]);
      };
      try {
        for (const other of others) {
          const card = dlg().getByRole("article", { name: "Frontend team asks" });
          await pick(choice(card, "Try once more"));
          const first = await seconds(other.its);
          // whole seconds: without a wait a quick reload could show the same one
          await p.waitForTimeout(1200);
          other.its = await other.openIt();
          const later = await seconds(other.its);
          if (later >= first) throw new Error(`the reload starts the count again: ${first}, then ${later}`);
          await other.its.getByRole("button", { name: "Undo" }).click();
          await choice(card, "Try once more").and(p.locator(":not([aria-disabled=true])")).waitFor();
          if ((await rowOf("ALP-3")).state !== "open") throw new Error("Undo of the other window left the answer in");
        }
      } finally {
        for (const other of others) await other.context.close();
      }
    });

    await s.step("the second answer goes out after ten seconds and the run goes on", async () => {
      const card = dlg().getByRole("article", { name: "Frontend team asks" });
      await pick(choice(card, "Try once more"));
      await card.getByText(/^Sent in \d+ s$/).waitFor();
      await card.getByText("Sent", { exact: true }).waitFor({ timeout: 30000 });
      // the page counts the ten seconds itself; the board sends at its next look
      let row;
      for (let i = 0; i < 40; i++) {
        row = await rowOf("ALP-3");
        if (row.state !== "answering") break;
        await p.waitForTimeout(250);
      }
      if (row.state !== "answered" || row.answer?.label !== "Try once more")
        throw new Error(`not answered: ${row.state} ${JSON.stringify(row.answer)}`);
      await s.shot("sent");
      await closeTicket(s);
    });

    await s.step("with no answer the board takes the suggestion after its wait", async () => {
      const card = await askFrom("Upgrade guide", "ALP-4", "Ship the guide now?");
      await card.getByText(/At \d\d:\d\d it goes on with the suggestion\./).waitFor();
      await s.clock.forward(0.2);
      await card.getByText("Went on with the suggestion").waitFor({ timeout: 40000 });
      const row = await rowOf("ALP-4");
      if (row.state !== "defaulted" || row.answer?.label !== "Leave it for 5.13")
        throw new Error(`not defaulted: ${JSON.stringify(row)}`);
      await s.shot("defaulted");
    });

    await s.step("a question that arrives moves nothing under the pointer, and Show it goes to its card", async () => {
      await closeTicket(s);
      const ask = async (key, question) => {
        s.server.fake({
          FAKE_CLAUDE_MODE: "v2",
          FAKE_CLAUDE_V2_ASKS: JSON.stringify([
            { text: question, options: [{ label: "Yes, do it" }, { label: "No, leave it" }] },
          ]),
        });
        await api("POST", `/tickets/${key}/ai/run`, { team_id: team });
        for (let i = 0; i < 80; i++) {
          if ((await rowOf(key))?.state === "open") return;
          await p.waitForTimeout(250);
        }
        throw new Error(`${key} asked nothing`);
      };
      for (const title of ["First", "Second", "Third"]) await createTicket(s, { title });
      await ask("ALP-5", "Number one?");
      await p.getByRole("button", { name: /^AI Team/ }).click();
      const list = p.getByTestId("at-needs-you");
      const option = list.getByRole("button", { name: "No, leave it" });
      await option.waitFor();
      const places = () =>
        list.locator("article, [data-option]").evaluateAll((all) =>
          all.map((el) => {
            const { left, top, width, height } = el.getBoundingClientRect();
            return [left, top, width, height].map(Math.round).join(" ");
          }),
        );
      const focusedCard = () =>
        p.evaluate(() => document.activeElement?.matches("article") && document.activeElement.textContent);

      for (const [size, key, question, byKey] of [
        [{ width: 1440, height: 900 }, "ALP-6", "Number two?", false],
        [{ width: 390, height: 844 }, "ALP-7", "Number three?", true],
      ]) {
        await p.setViewportSize(size);
        await list.getByRole("button", { name: "No, leave it" }).first().hover();
        const before = await places();
        // the run starts, works and asks: the first card stays where it is all that time, not only at the end
        await list.locator("article").first().evaluate((card) => {
          window.__tops = [];
          const look = () => {
            const top = Math.round(card.getBoundingClientRect().top);
            if (window.__tops.at(-1) !== top) window.__tops.push(top);
            window.__look = requestAnimationFrame(look);
          };
          look();
        });
        await ask(key, question);
        const show = list.getByRole("button", { name: "Show it" });
        await show.waitFor();
        const after = await places();
        const tops = await p.evaluate(() => (cancelAnimationFrame(window.__look), window.__tops));
        if (tops.length > 1) throw new Error(`the first card moved while the question arrived: ${tops}`);
        if (before.join() !== after.join()) throw new Error(`the cards moved: ${before} to ${after}`);
        await s.shot(`held-${size.width}`);
        // the counts above the list change with every question: at no width do more digits add a line to them
        const grown = await p.getByTestId("at-counts").evaluate((row) => {
          const numbers = [...row.querySelectorAll("b")];
          const said = numbers.map((b) => b.firstChild.data);
          const tall = (n) => {
            for (const b of numbers) b.firstChild.data = n;
            return row.getBoundingClientRect().height;
          };
          const wrong = [];
          for (let width = 220; width <= 620; width += 5) {
            row.style.width = `${width}px`;
            if (tall("0") !== tall("88")) wrong.push(width);
          }
          row.style.width = "";
          numbers.forEach((b, i) => (b.firstChild.data = said[i]));
          return wrong;
        });
        if (grown.length) throw new Error(`more digits add a line to the counts at the widths ${grown}`);
        if (byKey) {
          await show.focus();
          await p.keyboard.press("Enter");
        } else await show.click();
        await list.getByText(question).waitFor();
        const card = await focusedCard();
        if (!card || !card.includes(question)) throw new Error(`the focus is not on the new card: ${card}`);
        // a space to scroll on answers nothing
        await p.keyboard.press("Space");
        await p.waitForTimeout(300);
        if ((await rowOf(key)).state !== "open") throw new Error("a space answered the new question");
      }
      await p.setViewportSize({ width: 1440, height: 900 });

      // an answer given with the mouse: its card leaves, and a space to scroll on does not answer the next one
      await pick(list.locator("article", { hasText: "Number one?" }).getByRole("button", { name: "No, leave it" }));
      await list.getByText("Number one?").waitFor({ state: "detached", timeout: 30000 });
      const next = await focusedCard();
      if (!next) throw new Error("the focus is not on the next card itself");
      await p.waitForTimeout(700);
      await p.keyboard.press("Space");
      await p.waitForTimeout(300);
      for (const key of ["ALP-6", "ALP-7"]) {
        if ((await rowOf(key)).state !== "open") throw new Error(`a space answered the question of ${key}`);
      }

      // a press that ends beside the choice sends nothing, and leaves nothing for a space to send
      await list.getByRole("button", { name: "No, leave it" }).first().hover();
      await p.waitForTimeout(700);
      await p.mouse.down();
      await p.mouse.move(5, 5);
      await p.mouse.up();
      await p.waitForTimeout(700);
      await p.keyboard.press("Space");
      await p.waitForTimeout(300);
      for (const key of ["ALP-6", "ALP-7"]) {
        if ((await rowOf(key)).state !== "open") throw new Error(`a press beside the choice answered ${key}`);
      }
    });

    // The goal of a release (issue #495), journey 1: one sentence, the PM, two clicks, and it may be planned.
    let goalRelease = "";
    // the release of three tickets that goes by itself, taken to Go at the end
    let aloneRelease = "";
    await s.step("goal: type one sentence, ask the PM, answer two points, and Plan it turns on", async () => {
      const point = (text, yes, no) => ({
        text,
        options: [
          { label: yes, suggested: true, line: `Decided: ${yes}` },
          { label: no, line: `Decided: ${no}` },
        ],
      });
      const written = {
        goal: { for_whom: "People who open the same board every day.", done_when: ["Reload: the filters are on"] },
        said: "The board remembers how you left it.",
        points: [
          point("Are filters kept for each project?", "For each project", "One for all"),
          point("Someone may not see the board. What do they get?", "A clear message", "The sign-in page"),
        ],
      };
      const made = await api("GET", "/projects");
      const pid = (made.projects ?? made)[0].id;
      await api("POST", `/projects/${pid}/ai/teams`, {
        name: "Product team",
        working_dir: s.server.dirs.repo,
        pack_key: "feature_ui",
      });
      const release = await api("POST", "/releases", { project_id: pid, title: "Filters that stay", version: "7.0" });
      s.server.fake({ FAKE_CLAUDE_MODE: "v2", FAKE_CLAUDE_GOAL: JSON.stringify(written) });
      const page = p.getByTestId("release-page");
      const off = async (button) => (await button.getAttribute("aria-disabled")) === "true";
      const open = async () => {
        await home(s);
        await p
          .getByRole("button", { name: new RegExp(`${release.key} `) })
          .first()
          .click();
        await page.getByRole("heading", { name: "Release 7.0, Filters that stay" }).waitFor();
      };
      await open();
      await page.getByText("No goal yet").waitFor();
      const plan = page.getByRole("button", { name: "Plan it" });
      if (!(await off(plan))) throw new Error("an empty goal can be planned");
      const goal = page.getByRole("textbox", { name: "The goal" });
      await goal.fill("People keep their filters when they come back tomorrow.");
      await goal.press("Enter");
      await page.getByText("Not asked yet", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Ask the PM" }).click();
      await page.getByText("2 points are not clear yet").waitFor({ timeout: 40000 });
      await page.getByText("Works when both points are answered.").waitFor();
      await page.getByRole("button", { name: /For each project/ }).click();
      await page.getByText("1 point is not clear yet").waitFor();
      await page.getByRole("button", { name: /A clear message/ }).click();
      await page.getByText("Nothing is open. Smaller choices are taken for you and marked.").waitFor();
      await open();
      await page.getByText("Clear", { exact: true }).waitFor();
      for (const line of ["Reload: the filters are on", "Decided: For each project", "Decided: A clear message"]) {
        await page.getByRole("button", { name: line }).waitFor();
      }
      if (await off(plan)) throw new Error("Plan it is off although no point is open");
      // opened from its card with the keyboard: Tab goes on in the page, not on the board behind it
      await home(s);
      const card = p.getByRole("button", { name: new RegExp(`${release.key} `) }).first();
      await card.focus();
      await p.keyboard.press("Enter");
      await page.getByText("Clear", { exact: true }).waitFor();
      await p.keyboard.press("Tab");
      const inPage = () =>
        p.evaluate(() => Boolean(document.activeElement?.closest('[data-testid="release-page"]')));
      if (!(await inPage())) throw new Error("Tab goes to the board behind the release page");
      goalRelease = release.key;
    });

    await s.step("the release page covers the board, keeps its keys away, and Esc closes it", async () => {
      const page = p.getByTestId("release-page");
      const covers = await page.evaluate((el) => {
        const [box, home] = [el, el.offsetParent].map((one) => one.getBoundingClientRect());
        return ["left", "top", "width", "height"].every((side) => Math.abs(box[side] - home[side]) < 3);
      });
      if (!covers) throw new Error("the page does not cover the board");
      await p.getByRole("region", { name: `Release ${goalRelease}` }).waitFor();
      // a click on plain text gives the focus to nothing: the keyboard scrolls the page and goes on from there
      const size = p.viewportSize();
      await p.setViewportSize({ width: size.width, height: 420 });
      await page.getByText("Clear", { exact: true }).click();
      const at = () =>
        page.evaluate(() => {
          const now = document.activeElement;
          return { free: now === document.body, crumb: Boolean(now?.closest("nav")) };
        });
      if (!(await at()).free) throw new Error("a click on plain text gives the focus to the page");
      await p.keyboard.press("PageDown");
      await p.waitForFunction(() =>
        [...document.querySelectorAll('[data-testid="release-page"] *')].some((one) => one.scrollTop > 0),
      );
      await p.keyboard.press("Tab");
      if ((await at()).crumb) throw new Error("Tab after a click goes back to the top of the page");
      await p.setViewportSize(size);
      // the page keeps the board's own keys away: N would open the notifications
      await page.getByRole("button", { name: "More" }).focus();
      await p.keyboard.press("n");
      if (await p.getByRole("dialog", { name: "Notifications" }).isVisible()) throw new Error("N reached the board");
      // with the chat of the board open beside it, one Esc closes both: a fault of the app, older than this step
      await p.keyboard.press("Escape");
      await page.waitFor({ state: "detached" });
      const card = p.getByRole("button", { name: new RegExp(`${goalRelease} `) }).first();
      await p.waitForFunction((el) => el === document.activeElement, await card.elementHandle());
      await card.click();
      await page.getByText("Clear", { exact: true }).waitFor();
    });

    // A line is saved over itself or over nothing, whatever happens to the list meanwhile (issue #495).
    await s.step("goal: two open lines keep their words while somebody else changes the list", async () => {
      const url = `/releases/${goalRelease}`;
      const texts = async () => (await api("GET", url)).goal.done_when;
      const same = async (wanted) => {
        const now = await texts();
        if (JSON.stringify(now) !== JSON.stringify(wanted)) throw new Error(`the lines are ${JSON.stringify(now)}`);
      };
      const page = p.getByTestId("release-page");
      const [first, second, third] = (await api("GET", url)).lines;
      await page.getByRole("button", { name: first.text }).click();
      await page.getByRole("button", { name: second.text }).click();
      const fields = page.getByRole("textbox", { name: "Line of “Done when”" });
      await fields.nth(0).fill("My first line");
      await fields.nth(1).fill("My second line");
      // somebody else takes the first line away and puts a new one on top
      await api("PUT", `${url}/goal/lines/${first.id}`, { text: "", was: first.text });
      await api("PUT", `${url}/goal/lines/theirs`, { text: "Their new line", was: null, at: 0 });
      await page.getByRole("button", { name: "Their new line" }).waitFor();
      await fields.nth(1).press("Enter");
      await page.getByRole("button", { name: "My second line" }).waitFor();
      await same(["Their new line", "My second line", third.text]);
      if ((await fields.inputValue()) !== "My first line") throw new Error("the other open line lost its words");
      await fields.press("Enter");
      await page.getByText("The line was removed meanwhile.").waitFor();
      // the focus is on the refused words, and a second Enter saves nothing: what is there now has not been read
      await p.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Your words");
      await p.keyboard.press("Enter");
      await same(["Their new line", "My second line", third.text]);
      await page.getByRole("button", { name: "Save mine" }).click();
      await page.getByRole("button", { name: "My first line" }).waitFor();
      // back where it stood
      await same(["My first line", "Their new line", "My second line", third.text]);
    });

    // The plan of a release (issue #496), journey 1: "Plan it", the team writes the tickets, one Approve.
    const plannedTickets = (count) =>
      JSON.stringify(
        Array.from({ length: count }, (_, i) => ({
          title: `Keep filter number ${i + 1}`,
          description: described("Reload the board and the filter is on."),
          criteria: [1, 2, 3].map((n) => ({ text: `It stays ${n}`, check: "npx vitest run filters" })),
          sub_tasks: ["Store it"],
          waits_for: i === 1 ? [0] : [],
        })),
      );
    const described = (example) =>
      `## Why\nIt is lost.\n## In\nThe filter.\n## Not in\nNone\n## Example\n${example}\n` +
      "## Where\nui/board\n## Edge cases\nNone\n## Waits for\nNone";
    const releasePage = () => p.getByTestId("release-page");
    const openRelease = async (key) => {
      await home(s);
      await p
        .getByRole("button", { name: new RegExp(`${key} `) })
        .first()
        .click();
      await releasePage().waitFor();
    };

    const git = (...args) => execFileSync("git", args, { cwd: s.server.dirs.repo, encoding: "utf8" }).trim();

    await s.step("plan: Plan it writes three tickets, all ready, and one Approve starts the release", async () => {
      const page = releasePage();
      // slow enough for a person to see the plan being written, then read
      s.server.fake({
        FAKE_CLAUDE_MODE: "v2",
        FAKE_CLAUDE_RELEASE_PLAN: plannedTickets(3),
        FAKE_CLAUDE_RELEASE_PACE: "3",
        // the reader has one question, which the BA answers: that ticket counts as ready
        FAKE_CLAUDE_RELEASE_READ: JSON.stringify({ delay: 8, questions: { "number 2": ["What does a deleted tag show?"] } }),
      });
      const main = git("rev-parse", "main");
      const changes = git("status", "--porcelain");
      await openRelease(goalRelease);
      await page.getByRole("button", { name: "Plan it" }).click();
      await page.getByRole("heading", { name: "The plan of release 7.0" }).waitFor({ timeout: 40000 });
      await page.getByText("The team is writing the plan").waitFor();
      await page.getByText("You can close the page.").waitFor();
      await page.getByRole("button", { name: "Stop" }).waitFor();
      // left and opened again, it shows what is true and the run goes on
      await openRelease(goalRelease);
      await page.getByText("The reader is reading all 3 tickets").waitFor({ timeout: 60000 });
      await page.getByText("This run only reads: it changes no ticket and no file.").waitFor();
      const off = await page.getByRole("button", { name: "Approve", exact: true }).getAttribute("aria-disabled");
      if (off !== "true") throw new Error("Approve is on while the reader reads");
      await page.getByText("3 tickets, all ready").waitFor({ timeout: 60000 });
      await page.getByText("The team answered the question. The reader does not read a second time.").waitFor();
      if (await page.getByText("The reader asks:").count()) throw new Error("an answered question is still asked");
      await page.getByText("The first ticket is the thinnest slice that works.").waitFor();
      await s.shot("plan-all-ready");

      const view = await api("GET", `/releases/${goalRelease}`);
      const states = view.tickets.map((t) => t.state);
      if (String(states) !== "waiting,waiting,waiting") throw new Error(`tickets are ${states}`);
      const [first, second] = await Promise.all(view.tickets.map((t) => api("GET", `/tickets/${t.key}`)));
      if (first.acceptance_criteria.some((c) => !c.check)) throw new Error("a criterion has no check");
      if (!first.sub_tasks.length) throw new Error("a ticket has no sub-task");
      if (!JSON.stringify(second.blocked_by).includes(view.tickets[0].key)) throw new Error("the order is not stored");

      await page.getByRole("button", { name: "Approve", exact: true }).click();
      // a project with no checks asks once more
      const anyway = p.getByRole("button", { name: "Approve anyway" });
      const approved = async () => (await api("GET", `/releases/${goalRelease}`)).state !== "draft";
      const t0 = Date.now();
      while (!(await approved())) {
        if (await anyway.isVisible()) await anyway.click();
        if (Date.now() - t0 > 30000) throw new Error("the plan was not approved");
        await p.waitForTimeout(200);
      }
      if (!git("branch", "--list", "release/7.0").includes("release/7.0")) throw new Error("no release branch");
      if (git("rev-parse", "main") !== main) throw new Error("approve moved main");
      if (git("status", "--porcelain") !== changes) throw new Error("approve left changes in the folder");
      // two teams and no ticket given to one: the board does not guess, it pauses and says which ticket (issue #497)
      await openRelease(goalRelease);
      await page.getByText(/has no AI team/).waitFor({ timeout: 30000 });
      await page.getByRole("button", { name: "Open the teams" }).waitFor();
      await page.getByRole("button", { name: "Go on" }).waitFor();
      const started = (await api("GET", `/releases/${goalRelease}`)).tickets.filter((t) => t.run_id || t.working);
      if (started.length) throw new Error("a run started on a ticket");
    });

    // Issue #500: the page of a release that is on its way, here one that paused, in a wide and a phone window.
    await s.step("release page: the head, the road, the list at the side, the choices, and a phone", async () => {
      await openRelease(goalRelease);
      const page = releasePage();
      await page.getByText("Release 7.0, branch release/7.0").waitFor();
      await page.getByRole("heading", { name: "The road to 7.0" }).waitFor();
      await page.getByText("0 of 3 in, 3 waiting").waitFor();
      await page.getByRole("heading", { name: /Other\s*0 of 3/ }).waitFor();
      await page.getByRole("heading", { name: /Before it goes out, \d of 6/ }).waitFor();
      await page.getByRole("heading", { name: "Chosen for you, easy to change" }).waitFor();
      // the list keeps its look where the page puts it at the side: each open line has its ring
      const ring = await page
        .locator(".go-line .go-mark")
        .first()
        .evaluate((el) => getComputedStyle(el).borderTopStyle);
      if (ring !== "solid") throw new Error(`an open line of the list has no ring: ${ring}`);
      // a row says its state in plain words: no other screen's chip style reaches it
      const boxed = await page
        .locator("[data-row] > :last-child")
        .first()
        .evaluate((el) => getComputedStyle(el).borderTopStyle);
      if (boxed !== "none") throw new Error(`the state of a row is drawn as a box: ${boxed}`);
      const asked = page.getByRole("button", { name: /^Asked you \d+ times?, chose \d+ times? for you$/ });
      await asked.click();
      await p.keyboard.press("Escape");
      if ((await asked.getAttribute("aria-expanded")) !== "false") throw new Error("Esc left the list open");
      await s.shot("page-paused");
      await p.setViewportSize({ width: 390, height: 844 });
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      const cut = await page.locator(".rp-home").evaluate((el) => el.scrollWidth - el.clientWidth);
      if (wide > 0 || cut > 0) throw new Error(`the phone window scrolls sideways: ${wide}, ${cut}`);
      await s.shot("page-paused-phone");
      await p.setViewportSize({ width: 1440, height: 900 });
      await p.keyboard.press("Escape");
      await releasePage().waitFor({ state: "detached" });
    });

    // The states a release of three waiting tickets does not reach by itself: the same page on a changed answer.
    await s.step("release page: a ticket set aside, one ticket, forty tickets all in", async () => {
      const read = new RegExp(`/releases/${goalRelease}$`);
      const look = async (name, change, check) => {
        await p.route(read, s.guard(async (route) => {
          if (route.request().method() !== "GET") return route.continue();
          const res = await route.fetch();
          const body = await res.json();
          change(body);
          await route.fulfill({ response: res, json: body });
        }));
        await openRelease(goalRelease);
        await check(releasePage());
        await s.shot(name);
        await p.keyboard.press("Escape");
        await releasePage().waitFor({ state: "detached" });
        await p.unroute(read);
        await p.reload();
      };
      await look(
        "page-aside",
        (body) => {
          Object.assign(body.tickets[0], {
            state: "set_aside",
            attempts: 3,
            reason: { code: "run_failed", by: "", text: "The filter is lost on a phone." },
          });
        },
        async (page) => {
          await page.getByRole("heading", { name: /^Set aside: / }).waitFor();
          for (const name of [/^Leave it for later/, /^Try once more/, /^Accept anyway/])
            await page.getByRole("button", { name }).first().waitFor();
          await page.getByText("1 set aside").waitFor();
        },
      );
      await look(
        "page-one",
        (body) => body.tickets.splice(1),
        (page) => page.getByText("0 of 1 in, 1 waiting").waitFor(),
      );
      // eleven tickets with long and Vietnamese names, in the narrower of the two desk windows: nothing is cut off
      const names = [
        "Giữ bộ lọc khi người dùng quay lại trang, kể cả sau khi đóng trình duyệt và mở lại vào hôm sau",
        `Keep the filter ${"and the sort order ".repeat(8)}`,
      ];
      await p.setViewportSize({ width: 1280, height: 900 });
      await look(
        "page-eleven",
        (body) => {
          const [first] = body.tickets;
          body.tickets = Array.from({ length: 11 }, (_, n) => ({
            ...first,
            key: `${first.key}0${n}`,
            title: names[n] ?? first.title,
          }));
        },
        async (page) => {
          await page.getByText("0 of 11 in, 11 waiting").waitFor();
          await page.getByText(names[0]).waitFor();
          const cut = await page.locator(".rp-home").evaluate((el) => el.scrollWidth - el.clientWidth);
          if (cut > 0) throw new Error(`long names push the page sideways: ${cut}`);
        },
      );
      await p.setViewportSize({ width: 1440, height: 900 });
      await look(
        "page-many",
        (body) => {
          const [first] = body.tickets;
          body.tickets = Array.from({ length: 40 }, (_, n) => ({ ...first, key: `${first.key}0${n}`, state: "in" }));
        },
        async (page) => {
          await page.getByText(/^40 of 40 in/).waitFor();
          const group = page.getByRole("button", { name: /Other/ }).first();
          if ((await group.getAttribute("aria-expanded")) !== "false") throw new Error("a finished group is open");
        },
      );
    });

    // Journey 2: a ticket is spoiled, the page says what is missing, and it turns ready once it is fixed.
    await s.step("plan: a spoiled ticket says what is missing, asks on Approve, and turns ready when fixed", async () => {
      const made = await api("GET", "/projects");
      const pid = (made.projects ?? made)[0].id;
      const release = await api("POST", "/releases", { project_id: pid, title: "Filters in links", version: "7.1" });
      await api("PUT", `/releases/${release.key}/goal`, {
        field: "goal",
        value: "A link opens the same filters.",
        was: "",
      });
      s.server.fake({ FAKE_CLAUDE_MODE: "v2", FAKE_CLAUDE_RELEASE_PLAN: plannedTickets(4) });
      await api("POST", `/releases/${release.key}/plan`);
      const page = releasePage();
      await openRelease(release.key);
      await page.getByText("4 tickets, all ready").waitFor({ timeout: 60000 });
      const last = (await api("GET", `/releases/${release.key}`)).tickets[3].key;
      const whole = await api("GET", `/tickets/${last}`);
      // the title opens the ticket, and its release link is the way back to the plan
      await page.getByRole("button", { name: "Keep filter number 4" }).click();
      const ticket = p.getByRole("dialog", { name: `Ticket ${last}` });
      await ticket.getByRole("button", { name: "Release 7.1" }).waitFor();
      const third = whole.acceptance_criteria[2];
      const criterion = `/tickets/${last}/acceptance-criteria/${third.id}`;
      await api("PATCH", `/tickets/${last}`, { description: described("") });
      await api("PATCH", criterion, { check: "" });
      await ticket.getByRole("button", { name: "Release 7.1" }).click();
      await page.getByText("3 ready, 1 not ready").waitFor();
      await page.getByText("“Example” is empty").waitFor();
      await page.getByText("Criterion 3 has no check").waitFor();
      // the pictures are taken once nothing is fading in any more
      const still = () =>
        p.evaluate(() =>
          Promise.allSettled(
            document
              .getAnimations()
              .filter((a) => a.effect.getTiming().iterations !== Infinity)
              .map((a) => a.finished),
          ),
        );
      await still();
      await s.shot("plan-not-ready");
      await page.getByRole("button", { name: "Approve", exact: true }).click();
      const ask = p.getByRole("dialog", { name: "Approve with 1 ticket not ready?" });
      await ask.getByText(`${last} Keep filter number 4`).waitFor();
      await still();
      await s.shot("plan-confirm");
      await ask.getByRole("button", { name: "Cancel" }).click();
      if ((await api("GET", `/releases/${release.key}`)).state !== "draft") throw new Error("Cancel approved");
      await api("PATCH", `/tickets/${last}`, { description: whole.description });
      await api("PATCH", criterion, { check: third.check });
      await page.getByText("4 tickets, all ready").waitFor({ timeout: 30000 });

      // a half-written ticket stays while somebody else adds one and the reader reads it
      s.server.fake({ FAKE_CLAUDE_MODE: "v2", FAKE_CLAUDE_RELEASE_READ: JSON.stringify({ delay: 5 }) });
      await page.getByRole("button", { name: "Add a ticket" }).click();
      const field = page.getByLabel("The ticket in one sentence");
      await field.fill("My half written ticket");
      await api("POST", `/releases/${release.key}/tickets`, { title: "Somebody else adds this one" });
      await page.getByText("The reader is reading the new ticket").waitFor({ timeout: 30000 });
      if ((await field.inputValue()) !== "My half written ticket") throw new Error("the written words are gone");
      const send = page.getByRole("button", { name: "Add the ticket" });
      if ((await send.getAttribute("aria-disabled")) !== "true") throw new Error("a ticket can be added during the read");
      await page.getByRole("button", { name: "Cancel" }).click();
    });

    // Issue #497, journey 1: after Approve the board starts each ticket by itself, in the order of what waits for what.
    await s.step("journey 1: approve three tickets, leave, and all three are in without a click", async () => {
      const release = await api("POST", "/releases", { project_id: project, title: "It goes by itself", version: "7.2" });
      const url = `/releases/${release.key}`;
      // with a goal it gets the page of issue #500 once it runs
      await api("PUT", `${url}/goal`, { field: "goal", value: "Each ticket leaves one file behind.", was: "" });
      const keys = [];
      for (const title of ["Alone one", "Alone two", "Alone three"]) {
        const { id } = await api("POST", `/projects/${project}/tickets`, { title, status: "todo" });
        await api("PATCH", `/tickets/${id}?start=false`, { assignee: team });
        await api("POST", `${url}/tickets`, { key: id });
        keys.push(id);
      }
      const [one, two, three] = keys;
      await api("POST", `/tickets/${two}/blocks/${one}`, {});
      // each run commits one file; the first one waits until the page was seen
      const go = path.join(s.server.dirs.root, "alone-go");
      fs.writeFileSync(
        path.join(s.server.dirs.root, "fake.env"),
        [
          "export FAKE_CLAUDE_MODE=v2",
          'branch="$(git branch --show-current 2>/dev/null)"',
          'case "$branch" in ai/*)',
          `  while [ ! -e "${go}" ]; do sleep 0.2; done`,
          '  key="$(echo "$branch" | cut -d/ -f2 | cut -d- -f1,2)"; echo done > "$key.txt"; git add -A',
          '  git -c user.name=E2E -c user.email=e2e@example.com commit -q -m "$key" >/dev/null 2>&1 || true ;;',
          "esac",
          "",
        ].join("\n"),
      );
      const page = releasePage();
      await openRelease(release.key);
      await page.getByRole("button", { name: "Release", exact: true }).click();
      await page.getByText("3 tickets", { exact: true }).waitFor();
      await api("POST", `${url}/approve`);
      // the road, and each ticket with its state in words
      const stateOf = (key) => page.locator(`[data-row="${key}"] .rp-page-state`);
      await page.getByRole("heading", { name: "The road to 7.2" }).waitFor({ timeout: 30000 });
      await page.locator(`[data-row="${one}"]`).getByText(`Waiting for ${two}`).waitFor({ timeout: 30000 });
      await stateOf(two).filter({ hasText: /At work|,/ }).waitFor({ timeout: 30000 });
      await page.getByRole("button", { name: "Pause" }).waitFor();
      await s.shot("alone-at-work");
      // the person leaves
      await home(s);
      fs.writeFileSync(go, "");
      const t0 = Date.now();
      while ((await api("GET", url)).state !== "ready") {
        if (Date.now() - t0 > 90000) throw new Error(`not finished: ${JSON.stringify((await api("GET", url)).tickets)}`);
        await p.waitForTimeout(300);
      }
      await openRelease(release.key);
      await page.getByText("3 of 3 in").waitFor();
      await stateOf(one).filter({ hasText: /^In/ }).waitFor();
      await page.getByRole("button", { name: "Go, release 7.2" }).waitFor();
      await s.shot("alone-all-in");
      const starts = [];
      for (const key of keys) {
        const runs = await api("GET", `/tickets/${key}/ai/runs`);
        if (runs.length !== 1) throw new Error(`${key} had ${runs.length} runs`);
        starts.push([runs[0].started_at, key]);
      }
      const order = starts.sort(([a], [b]) => a.localeCompare(b)).map(([, key]) => key);
      if (String(order) !== String([two, one, three])) throw new Error(`the order was ${order}`);
      const files = git("ls-tree", "-r", "--name-only", "release/7.2").split("\n");
      for (const key of keys) if (!files.includes(`${key}.txt`)) throw new Error(`${key} is not in the branch`);
      aloneRelease = release.key;
    });

    // Its settings: what the person keeps of the two limits, the wait for an answer and the tickets at a time.
    await s.step("the settings of the work alone: Change what you keep, a wrong number, save, and they stay", async () => {
      await home(s);
      await p.getByRole("button", { name: "Settings" }).first().click();
      const pages = p.getByRole("navigation", { name: "Settings pages" });
      await pages.getByRole("button", { name: "AI", exact: true }).click();
      const five = p.getByLabel(/of the 5 hours/);
      await five.waitFor();
      if ((await five.inputValue()) !== "25") throw new Error("the 5 hours do not keep 25%");
      // The unit stands beside its field, not under it.
      // both in one look: the page may still be scrolling to the setting, and two looks then disagree
      const [box, unit] = await five.evaluate((el) =>
        [el, el.nextElementSibling].map((one) => {
          const { x, y, width, height } = one.getBoundingClientRect();
          return { x, y, width, height };
        }),
      );
      if (unit.x < box.x + box.width || unit.y > box.y + box.height) throw new Error("the % is not beside its field");
      await five.fill("95");
      await p.getByText("Type a number from 0 to 90.").waitFor();
      await five.fill("10");
      await p.getByLabel(/Tickets at a time/).fill("2");
      await five.press("Enter");
      await p.getByText("Saved. It counts from the next start.").waitFor();
      await s.shot("alone-settings");
      const stored = await api("GET", `/projects/${project}/ai/alone`);
      if (stored.accounts[0].keep_five_hour !== 10 || stored.max_tickets !== 2)
        throw new Error(`stored: ${JSON.stringify(stored)}`);
    });

    // The last look and Go (issue #499): the board tries the whole release by itself, the person looks at the pictures
    // and presses Go. This repository has no remote, so Go is a merge on this computer.
    await s.step("journey 4: the list is ticked after the last pass, and Go merges the release into main once", async () => {
      s.server.fake({ FAKE_CLAUDE_MODE: "v2" });
      await openRelease(aloneRelease);
      const page = releasePage();
      await page.getByRole("heading", { name: "Before it goes out, 5 of 6" }).waitFor({ timeout: 120000 });
      await page.getByText("Open each picture, or press “Seen”.").waitFor();
      await s.shot("go-pictures");
      await page.getByRole("button", { name: "Seen", exact: true }).click();
      await page.getByRole("heading", { name: "Before it goes out, 6 of 6" }).waitFor();
      await page.getByText("You have seen the pictures.", { exact: true }).waitFor();
      const go = page.getByRole("button", { name: "Go, release 7.2" });
      const confirm = async () => {
        await go.click();
        const ask = p.getByRole("dialog", { name: "Go, release 7.2?" });
        await ask.getByText("release/7.2 is merged into main on this computer. Nothing is pushed.").waitFor();
        await ask.getByRole("button", { name: "Go", exact: true }).click();
      };
      // a change that is not committed stops the merge, and nothing is changed
      const changes = git("status", "--porcelain");
      if (changes) git("stash", "push", "--include-untracked");
      const main = git("rev-parse", "main");
      const tracked = path.join(s.server.dirs.repo, "result.txt");
      fs.appendFileSync(tracked, "not committed\n");
      // many long names make a long reason, which must not push Go off the window
      const long = Array.from({ length: 20 }, (_, i) => `release_notes_editor_side_panel_number_${i}.component.tsx`);
      for (const name of long) fs.writeFileSync(path.join(s.server.dirs.repo, name), "new\n");
      git("add", ...long);
      await confirm();
      await page.getByText("Couldn't merge: main has changes that are not committed. Nothing was changed.").waitFor();
      if (git("rev-parse", "main") !== main) throw new Error("a refused Go moved main");
      // said beside the button that was pressed, with what to do, not at the top of the list
      const said = page.locator(".go-bar").getByRole("alert");
      await said.filter({ hasText: "Couldn't merge" }).waitFor();
      await page.getByText("Commit or put away those changes, then press Go again.").waitFor();
      // all of the bar is on the screen: the reason, the next step and the button
      await p.waitForFunction(() => {
        const box = document.querySelector(".go-bar").getBoundingClientRect();
        // a scroll can leave a fraction of a pixel over
        return box.top >= 0 && box.bottom <= window.innerHeight + 1;
      });
      await s.shot("go-dirty");
      git("rm", "-f", "-q", ...long);
      git("checkout", "--", "result.txt");
      await confirm();
      await page.getByText("Release 7.2 is in main. Nothing was published.").waitFor({ timeout: 30000 });
      await s.shot("go-released");
      const parents = git("rev-list", "--parents", "-n", "1", "main").split(" ");
      if (parents.length !== 3 || parents[1] !== main) throw new Error(`main is not one merge commit: ${parents}`);
      const state = (await api("GET", `/releases/${aloneRelease}`)).state;
      if (state !== "released") throw new Error(`the release is ${state}`);
      if (changes) git("stash", "pop");
    });
  },
};
