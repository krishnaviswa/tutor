import { chain, expect } from "../../src/chains";
import { inr, invoiceState, issueInvoice, NOTICE_TIMEOUT, openBell, payInvoice, uniqueRupees } from "../../src/chain-helpers";
import { routes } from "../../src/env";
import type { Page } from "@playwright/test";

/**
 * X06 — cross-role: owner → student → owner.
 * The owner issues an invoice, the learner pays it in their own browser, and the owner's
 * fee total goes up by that amount and the invoice reads paid.
 * Known gap: the owner is sent no notice of the payment (billing.py pay_invoice).
 */
chain("X06", async ({ asRole, atGap }) => {
  const rupees = uniqueRupees();
  const owner = await asRole("owner");
  const invoice = await issueInvoice(owner, rupees);
  const before = await feesCollected(owner);
  const bell = await openBell(owner);
  await expect(bell).not.toContainText(/paid|payment/i);

  await payInvoice(await asRole("student"), invoice.code);

  expect((await invoiceState(owner, invoice.id)).status).toBe("paid");
  const after = await feesCollected(owner);
  expect(after - before, `the owner's fee total should rise by ${inr(rupees)}`).toBe(rupees);

  // The gap: nothing tells the owner.
  const notices = await openBell(owner);
  atGap();
  await expect(notices, "the owner should be told of the payment").toContainText(/paid|payment/i, { timeout: NOTICE_TIMEOUT });
});

/** "Student Fees Collected" on the owner's Reports screen, in rupees. */
async function feesCollected(owner: Page): Promise<number> {
  await owner.goto(routes.reports);
  const stat = owner.locator(".stat").filter({ hasText: "Student Fees Collected" }).locator(".stat__v");
  await expect(stat).toContainText("₹");
  return Number(((await stat.textContent()) || "").replace(/[^\d.]/g, ""));
}
