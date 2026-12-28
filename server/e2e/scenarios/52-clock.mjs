import { ensureProject, createTicket, openTicket, closeTicket } from '../lib/ui.mjs';

// The test clock: hours pass for the server and the browser together, and the page says so.
export default {
  name: 'Clock: two hours pass, and the page says so',
  clock: true,
  async run(s) {
    const p = s.page;
    // "Created 2 hours ago by Admin" is one line: the start of the line is what is asked for
    const see = (d, text) => d.getByText(new RegExp(`^${text}\\b`)).first().waitFor();
    await s.step('a project with a ticket made just now', async () => {
      await ensureProject(s);
      await createTicket(s, { title: 'Water the plants' });
      const d = await openTicket(s, 'ALP-1');
      await see(d, 'Updated just now');
      await closeTicket(s);
    });
    await s.step('two hours later the ticket was updated 2 hours ago', async () => {
      await s.clock.forward(2);
      const d = await openTicket(s, 'ALP-1');
      await see(d, 'Updated 2 hours ago');
      await see(d, 'Created 2 hours ago');
      await s.shot('two-hours-later');
    });
    await s.step('a change made now is new on both sides', async () => {
      const d = p.getByRole('dialog', { name: 'Ticket ALP-1' });
      await d.getByRole('heading', { name: 'Water the plants', level: 2 }).click();
      const input = d.locator('input[class*="titleInputEdit"]');
      await input.fill('Water the garden');
      await input.press('Enter');
      await see(d, 'Updated just now');
      await see(d, 'Created 2 hours ago');
      await s.shot('changed');
      await closeTicket(s);
    });
  },
};
