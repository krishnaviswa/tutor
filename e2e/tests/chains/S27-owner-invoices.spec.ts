import { chain, expect, RUN_ID } from "../../src/chains";
import { inr, invoiceState, issueInvoice, payInvoice, uniqueRupees } from "../../src/chain-helpers";
import { appAlerts } from "../../src/fixtures";
import { env, routes } from "../../src/env";
import type { Page } from "@playwright/test";

/**
 * S27 — same-role, owner (the learner only pays, so there is something to refund).
 * Issue; a refund before payment is refused; partial then full refund after payment;
 * a second renewal run the same day creates nothing; an hourly invoice waits for the
 * owner's approval.
 * (extras.py invoices; billing.py refund_invoice, run_renewals, approve_invoice.)
 */
chain("S27", async ({ asRole }) => {
  const rupees = uniqueRupees();
  const half = Math.floor(rupees / 2);
  const owner = await asRole("owner");
  const invoice = await issueInvoice(owner, rupees);

  const trail = owner.locator("section").filter({ has: owner.getByRole("heading", { name: "Invoice trail" }) });
  await expect(trail).toContainText("Open");
  await expect(trail).toContainText(inr(rupees));
  await expect(trail.getByRole("listitem").filter({ hasText: "Created" })).toHaveCount(1);

  // Nothing has been paid: a refund is refused and nothing changes.
  await trail.getByRole("button", { name: "Refund" }).click();
  await expect(appAlerts(owner)).toContainText("not paid");
  expect((await invoiceState(owner, invoice.id)).status).toBe("open");

  await payInvoice(await asRole("student"), invoice.code);

  // Partial refund.
  await trail.getByRole("combobox", { name: /^Refund amount/ }).selectOption("custom");
  await trail.getByRole("spinbutton", { name: /Custom refund amount/ }).fill(String(half));
  await trail.getByRole("combobox", { name: /^Reason/ }).selectOption("Duplicate payment");
  await trail.getByRole("button", { name: "Refund" }).click();
  await expect(trail.getByText("Refund submitted.")).toBeVisible();
  await expect(trail.getByRole("listitem").filter({ hasText: "Refunded" })).toHaveCount(1);
  await expect(trail.getByRole("listitem").filter({ hasText: "Refunded" })).toContainText(inr(half));
  expect((await invoiceState(owner, invoice.id)).status).toBe("paid");

  // The rest: the offered amount is what remains.
  await expect(trail.getByRole("combobox", { name: /^Refund amount/ }).locator("option:checked")).toHaveText(inr(rupees - half));
  await trail.getByRole("button", { name: "Refund" }).click();
  await expect(trail.getByRole("listitem").filter({ hasText: "Refunded" })).toHaveCount(2);
  await expect(trail.getByRole("button", { name: "Refund" }), "nothing is left to refund").toHaveCount(0);
  const state = await invoiceState(owner, invoice.id);
  expect(state.status).toBe("refunded");
  const refunded = state.events.filter((e) => e.event_type === "refunded").reduce((sum, e) => sum + e.amount_cents, 0);
  expect(refunded).toBe(rupees * 100);

  // Renewals: the second run on the same day creates no invoice.
  await runRenewals(owner);
  await expect(owner.getByText(/Renewal run created \d+ invoice/)).toBeVisible();
  expect(await runRenewals(owner)).toEqual([]);
  await expect(owner.getByText("Renewal run created 0 invoice(s).")).toBeVisible();

  // Hourly: a cohort of its own, so the seeded cohort keeps its billing mode.
  const name = `E2E S27 ${RUN_ID}`;
  await owner.goto(routes.cohortBuilder);
  await owner.getByRole("textbox", { name: /Cohort Title/ }).fill(name);
  const chips = owner.locator(".chips").getByRole("button").filter({ hasNotText: env.studentDisplayName });
  await chips.first().click();
  await owner.getByRole("button", { name: "Create Cohort" }).click();
  const card = owner.locator(".card").filter({ has: owner.getByText(name, { exact: true }) });
  await expect(card).toContainText("1 enrolled student");
  await card.getByRole("button", { name: "Billing & Class Chat" }).click();
  await card.getByRole("radio", { name: "Hourly billing" }).check();
  await card.getByRole("button", { name: "Save billing mode" }).click();
  await expect(card.getByText("Billing mode saved.")).toBeVisible();
  // The list behind the panel is not refreshed by the save, so read it back after a reload.
  await owner.reload();
  await expect(card.locator(".pill")).toContainText("Hourly · ₹500/hr");
  await card.getByRole("button", { name: "Billing & Class Chat" }).click();

  await card.getByLabel("Starts on").fill(isoDay(-7));
  await card.getByLabel("Ends on").fill(isoDay(0));
  const created = owner.waitForResponse(
    (r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/v1/invoices/hourly",
  );
  await card.getByRole("button", { name: "Create hourly invoice" }).click();
  const [hourly] = (await (await created).json()) as { id: string }[];
  await expect(card.locator("dd").first()).toHaveText("pending_review");
  expect((await invoiceState(owner, hourly.id)).status).toBe("pending_review");
  await card.getByRole("button", { name: "Approve" }).click();
  await expect(card.locator("dd").first()).toHaveText("open");
  await expect(card.getByRole("button", { name: "Approve" })).toHaveCount(0);
  expect((await invoiceState(owner, hourly.id)).status).toBe("open");
});

/** Clicks Run renewals on the Billing screen and returns the ids the run created. */
async function runRenewals(owner: Page): Promise<string[]> {
  if (!owner.url().endsWith(routes.billing)) await owner.goto(routes.billing);
  const ran = owner.waitForResponse(
    (r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/v1/billing/renewals",
  );
  await owner.getByRole("button", { name: "Run renewals" }).click();
  const res = await ran;
  expect(res.ok(), "the renewal run should be accepted").toBe(true);
  return ((await res.json()) as { created: string[] }).created;
}

/** `YYYY-MM-DD`, `offset` days from today. */
function isoDay(offset: number) {
  return new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
}
