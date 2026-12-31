import { chain, expect } from "../../src/chains";
import { env, routes } from "../../src/env";

/**
 * S30 — same-role, owner.
 * A statement built from taught classes goes pending → approved → paid, one step at a
 * time, and each step survives a reload. A step cannot be skipped or repeated, and the
 * audit log records both. Needs a freshly seeded database: a statement that is already
 * paid cannot be advanced again.
 * (extras.py payouts; billing.py sync_payouts, advance_payout; PayoutsScreen.)
 */
chain("S30", async ({ asRole }) => {
  const owner = await asRole("owner");
  const listed = owner.waitForResponse(
    (r) => r.request().method() === "GET" && new URL(r.url()).pathname === "/api/v1/payouts",
  );
  await owner.goto(routes.payouts);
  const rows = (await (await listed).json()) as { id: string; status: string; teacher_name: string }[];
  const target = rows.find((r) => r.status === "pending");
  expect(target, "a seeded database should hold a pending statement").toBeTruthy();
  const { id, teacher_name } = target!;

  const card = owner.locator(".card").filter({ hasText: `${teacher_name} · ₹` });
  await expect(card.locator(".pill")).toHaveText("Pending Verification");

  // Skipping approval is refused.
  expect(await advance(owner, id, "paid")).toBe(400);
  await owner.reload();
  await expect(card.locator(".pill")).toHaveText("Pending Verification");

  await card.getByRole("button", { name: "Approve Statement" }).click();
  await expect(card.locator(".pill")).toHaveText("Approved · Ready to Pay");
  await owner.reload();
  await expect(card.locator(".pill")).toHaveText("Approved · Ready to Pay");

  await card.getByRole("button", { name: "Record Payout Paid" }).click();
  await expect(card.locator(".pill")).toHaveText("Paid & Settled");
  await owner.reload();
  await expect(card.locator(".pill")).toHaveText("Paid & Settled");
  await expect(card.getByRole("button")).toHaveCount(0);

  // Paying twice is refused.
  expect(await advance(owner, id, "paid")).toBe(400);

  const audit = await owner.context().request.get(`${env.apiBase}/api/v1/audit`);
  const steps = ((await audit.json()) as { action: string; payload: { payout_id?: string; status?: string } }[])
    .filter((row) => row.action === "payout.advance" && row.payload.payout_id === id)
    .map((row) => row.payload.status)
    .sort();
  expect(steps).toEqual(["approved", "paid"]);
});

async function advance(page: import("@playwright/test").Page, id: string, status: string) {
  const res = await page.context().request.post(`${env.apiBase}/api/v1/payouts/${id}/advance`, {
    headers: { "X-TutorOS-Cookie": "1" },
    data: { status },
  });
  return res.status();
}
