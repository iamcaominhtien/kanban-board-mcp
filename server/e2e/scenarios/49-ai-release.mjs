import {
  ensureProject,
  createTicket,
  openTicket,
  closeTicket,
  home,
  pick,
} from "../lib/ui.mjs";

export default {
  name: "AI release: criteria keep their results, reviews their findings, questions take one click",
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

    await s.step("a team asks a question: one click answers it, Undo takes it back", async () => {
      s.server.signIn();
      project = (await api("GET", "/projects"))[0].id;
      team = (
        await api("POST", `/projects/${project}/ai/teams`, {
          name: "Frontend team",
          working_dir: s.server.dirs.repo,
        })
      ).id;
      const card = await askFrom("Release notes", "ALP-2", "Leave the note for 5.13?");
      await card.getByText("Stops the work").waitFor();
      await card.getByText("Suggested").waitFor();
      await pick(choice(card, "Leave it for 5.13"));
      await card.getByText(/^Sent in \d+ s$/).waitFor();
      await card.getByRole("button", { name: "Undo" }).click();
      await choice(card, "Try once more").and(p.locator(":not([aria-disabled=true])")).waitFor();
      if ((await rowOf("ALP-2")).state !== "open") throw new Error("Undo left the answer in");
      await s.shot("undone");
    });

    await s.step("the second answer goes out after ten seconds and the run goes on", async () => {
      const card = dlg().getByRole("article", { name: "Frontend team asks" });
      await pick(choice(card, "Try once more"));
      await card.getByText(/^Sent in \d+ s$/).waitFor();
      await card.getByText("Sent", { exact: true }).waitFor({ timeout: 30000 });
      // the page counts the ten seconds itself; the board sends at its next look
      let row;
      for (let i = 0; i < 40; i++) {
        row = await rowOf("ALP-2");
        if (row.state !== "answering") break;
        await p.waitForTimeout(250);
      }
      if (row.state !== "answered" || row.answer?.label !== "Try once more")
        throw new Error(`not answered: ${row.state} ${JSON.stringify(row.answer)}`);
      await s.shot("sent");
      await closeTicket(s);
    });

    await s.step("with no answer the board takes the suggestion after its wait", async () => {
      const card = await askFrom("Upgrade guide", "ALP-3", "Ship the guide now?");
      await card.getByText(/At \d\d:\d\d it goes on with the suggestion\./).waitFor();
      await s.clock.forward(0.2);
      await card.getByText("Went on with the suggestion").waitFor({ timeout: 40000 });
      const row = await rowOf("ALP-3");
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
      await ask("ALP-4", "Number one?");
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
        [{ width: 1440, height: 900 }, "ALP-5", "Number two?", false],
        [{ width: 390, height: 844 }, "ALP-6", "Number three?", true],
      ]) {
        await p.setViewportSize(size);
        await list.getByRole("button", { name: "No, leave it" }).first().hover();
        const before = await places();
        await ask(key, question);
        const show = list.getByRole("button", { name: "Show it" });
        await show.waitFor();
        const after = await places();
        if (before.join() !== after.join()) throw new Error(`the cards moved: ${before} to ${after}`);
        await s.shot(`held-${size.width}`);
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
    });
  },
};
