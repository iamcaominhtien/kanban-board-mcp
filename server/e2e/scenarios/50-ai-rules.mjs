import fs from "node:fs";
import path from "node:path";
import { ensureProject } from "../lib/ui.mjs";

// What AI may do without you (issue #498): the page behind Settings → AI, its two lists and the time of the morning
// note, kept after a reload of the page.
export default {
  name: "AI rules: what the team may decide, and the morning note",
  group: "ai",
  async run(s) {
    const p = s.page;
    const rules = () => p.getByRole("dialog", { name: "What AI may do without you" });
    const open = async () => {
      await p.getByRole("button", { name: "Settings", exact: true }).click();
      await p.getByRole("button", { name: "AI", exact: true }).first().click();
      await p.getByRole("button", { name: "What AI may do without you" }).click();
      await rules().getByText("Decides, and tells you").waitFor();
    };
    const shot = async (name) => {
      const dir = process.env.E2E_SHOTS;
      if (!dir) return;
      fs.mkdirSync(dir, { recursive: true });
      await p.setViewportSize({ width: 1280, height: 1600 });
      await p.screenshot({ path: path.join(dir, `${name}.png`) });
      await p.setViewportSize({ width: 1440, height: 900 });
    };

    await s.step("open the rules from Settings → AI: three lists", async () => {
      await ensureProject(s);
      await open();
      await rules().getByText("Always waits for you").waitFor();
      await rules().getByText("Joining the release into main").waitFor();
      await shot("rules-page");
    });

    await s.step("add a sentence and set the time of the note", async () => {
      await rules().getByRole("button", { name: "Add a sentence" }).first().click();
      await rules().getByLabel("A sentence of the rules").fill("Names of new test files");
      await rules().getByLabel("A sentence of the rules").press("Enter");
      await rules().getByText("Added by you").waitFor();
      await rules().getByLabel("Sent once a day, at").fill("07:30");
      await rules().getByLabel("Sent once a day, at").press("Enter");
      await rules().getByText("Changed by you").waitFor();
    });

    await s.step("both are kept", async () => {
      await p.reload();
      await open();
      await rules().getByRole("button", { name: "Names of new test files" }).waitFor();
      const time = await rules().getByLabel("Sent once a day, at").inputValue();
      if (time !== "07:30") throw new Error(`the time is ${time}`);
      // Esc closes the rules only: Settings stays behind them
      await p.keyboard.press("Escape");
      await rules().waitFor({ state: "detached" });
      await p.getByRole("button", { name: "What AI may do without you" }).click();
      await rules().getByRole("button", { name: "Back to Settings" }).click();
      await rules().waitFor({ state: "hidden" });
    });
  },
};
