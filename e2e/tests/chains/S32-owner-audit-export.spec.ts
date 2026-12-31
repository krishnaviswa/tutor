import { chain, expect } from "../../src/chains";
import { apiGet, apiSend } from "../../src/chain-helpers";
import { env, routes } from "../../src/env";

/** S32 — a billing change shows in the journal, and the data export lists the learner. */
chain("S32", async ({ asRole }) => {
  const owner = await asRole("owner");
  const journal = async () =>
    (await (await apiGet(owner, "/api/v1/audit")).json()) as { id: string; action: string }[];
  const seen = new Set((await journal()).map((e) => e.id));
  for (const step of ["pause", "resume"]) {
    const res = await apiSend(owner, "post", `/api/v1/billing/subscription/${step}`, {});
    expect(res.ok(), `subscription ${step} should be accepted`).toBe(true);
  }
  const added = (await journal()).filter((e) => !seen.has(e.id)).map((e) => e.action);
  expect(added).toEqual(expect.arrayContaining(["billing.pause", "billing.resume"]));

  await owner.goto(routes.audit);
  const actions = owner.locator(".list__i .t");
  await expect(actions.first()).toHaveText("billing.resume");
  await expect(actions.nth(1)).toHaveText("billing.pause");

  await owner.getByRole("button", { name: "Data export" }).click();
  await expect(owner.locator("pre")).toContainText(env.studentDisplayName);
});
