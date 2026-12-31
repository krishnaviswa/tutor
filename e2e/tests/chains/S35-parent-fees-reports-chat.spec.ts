import { chain, expect, RUN_ID } from "../../src/chains";
import { flipSwitch, issueInvoice, prefSwitch, uniqueRupees } from "../../src/chain-helpers";
import { env, routes } from "../../src/env";

/**
 * S35 — same-role, parent (the owner only issues the invoice being looked for).
 * The parent finds a new invoice on Fees, sees a report for their own child only, sends a
 * message that stays, and switches a notification channel.
 * Known gap: a message typed without first tapping the shown conversation goes to a new
 * one with no child on it, so the parent never sees it again (MessagesScreen.tsx).
 */
chain("S35", async ({ asRole, atGap }) => {
  const owner = await asRole("owner");
  const invoice = await issueInvoice(owner, uniqueRupees());
  const parent = await asRole("parent");

  await parent.goto(routes.payments);
  await expect(parent.getByText(invoice.code).first()).toBeVisible();

  await parent.goto(routes.reports);
  await expect(parent.getByText(`Term Progress Report — ${env.studentDisplayName}`)).toBeVisible();
  await expect(parent.getByText(/^Term Progress Report — /)).toHaveCount(1);

  await parent.goto(routes.notifPrefs);
  await flipSwitch(parent, "parent", "email");
  await prefSwitch(parent, "parent", "email").click();

  const send = async (text: string) => {
    await parent.getByRole("textbox", { name: "Write a message" }).fill(text);
    const posted = parent.waitForResponse(
      (r) => r.request().method() === "POST" && /\/api\/v1\/threads\/[^/]+\/messages$/.test(new URL(r.url()).pathname),
    );
    await parent.getByRole("button", { name: "Send", exact: true }).click();
    expect((await posted).ok(), "the message should be accepted").toBe(true);
    await parent.reload();
  };

  // Tap the conversation, then write in it.
  await parent.goto(routes.messages);
  await parent.locator("button:has(b)").first().click();
  const tapped = `E2E S35 tapped ${RUN_ID}`;
  await send(tapped);
  await expect(parent.getByText(tapped).first()).toBeVisible();

  // Write in the conversation the screen is already showing, as the composer invites.
  await expect(parent.getByRole("textbox", { name: "Write a message" })).toBeVisible();
  await expect(parent.getByText(tapped).first()).toBeVisible();
  const untapped = `E2E S35 untapped ${RUN_ID}`;
  await send(untapped);
  atGap();
  await expect(parent.getByText(untapped).first(), "a message typed into the open conversation should stay").toBeVisible();
});
