import { ensureProject, createTicket, openTicket } from "../lib/ui.mjs";

export default {
  name: "AI release: a criterion keeps its check and its result, a review keeps its findings",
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
          .and(p.locator('[aria-checked="true"]'))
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
          .and(p.locator('[aria-checked="false"]'))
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
  },
};
