import { chain, expect } from "../../src/chains";
import { inr, invoiceState, issueInvoice, payButton, uniqueRupees } from "../../src/chain-helpers";
import { appAlerts } from "../../src/fixtures";
import { env, routes } from "../../src/env";

/**
 * S09 — same-role, student (the owner only issues the invoice to pay).
 * Failure path: the checkout request never reaches the server; the screen says so, the
 * invoice stays open and the Pay button stays.
 * Happy path: the retry pays it, the receipt shows and survives a reload.
 * Retry safety: replaying the checkout answers "already paid" and charges nothing more.
 * (extras.py checkout; billing.py pay_invoice; PaymentsScreen.)
 */
chain("S09", async ({ asRole }) => {
  const rupees = uniqueRupees();
  const invoice = await issueInvoice(await asRole("owner"), rupees);

  const student = await asRole("student");
  await student.goto(routes.payments);
  const pay = payButton(student, invoice.code);
  await expect(pay).toHaveText(`Pay ${inr(rupees)}`);

  // The request is lost on the way out.
  const checkout = `${env.apiBase}/api/v1/payments/checkout`;
  await student.route(checkout, (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await pay.click();
  await expect(appAlerts(student), "a lost payment should be reported").toBeVisible();
  await expect(pay).toBeEnabled();
  expect((await invoiceState(student, invoice.id)).status).toBe("open");

  // Retry.
  await student.unroute(checkout);
  await pay.click();
  const receipt = student.locator(".list__i").filter({ hasText: `Receipt ${invoice.receipt}` });
  await expect(receipt).toContainText("Paid");
  await expect(receipt).toContainText(inr(rupees));
  await expect(pay).toHaveCount(0);
  await student.reload();
  await expect(receipt).toContainText("Paid");
  await expect(pay).toHaveCount(0);

  // The same payment sent again, with the same key and with a new one.
  for (const key of [invoice.id, `${invoice.id}-again`]) {
    const res = await student.context().request.post(checkout, {
      headers: { "Idempotency-Key": key, "X-TutorOS-Cookie": "1" },
      data: { invoice_id: invoice.id },
    });
    expect(res.ok(), `replay answered ${res.status()}`).toBe(true);
    expect(((await res.json()) as { idempotent?: boolean }).idempotent).toBe(true);
  }
  const state = await invoiceState(student, invoice.id);
  expect(state.status).toBe("paid");
  expect(state.events.filter((e) => e.event_type === "paid")).toHaveLength(1);
  expect(state.events.filter((e) => e.event_type === "payment_attempted")).toHaveLength(1);
});
