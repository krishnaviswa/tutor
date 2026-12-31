import { chain, expect } from "../../src/chains";
import { acceptParentLink, apiSend, studentId } from "../../src/chain-helpers";
import { env, routes } from "../../src/env";

/**
 * S34 — same-role, parent (the teacher only mints the code).
 * A made-up code is refused. With a real one the parent lands on the family overview with
 * the child's name and attendance. A teacher cannot accept a parent code.
 * The code is for the child already linked: the home screen shows only one child, so
 * adding a second would hide this one from the other tests.
 */
chain("S34", async ({ asRole }) => {
  const teacher = await asRole("teacher");
  const learner = await studentId(await asRole("student"));
  const minted = await apiSend(teacher, "post", "/api/v1/parent-links", { student_id: learner });
  const { token } = (await minted.json()) as { token: string };
  expect((await apiSend(teacher, "post", `/api/v1/parent-links/${token}/accept`, {})).status()).toBe(403);

  const parent = await asRole("parent");
  await acceptParentLink(parent, "no-such-code");
  await expect(parent.getByText(/404/)).toBeVisible();

  const accepted = parent.waitForResponse((r) => new URL(r.url()).pathname === `/api/v1/parent-links/${token}/accept`);
  await acceptParentLink(parent, token);
  expect(await (await accepted).json()).toEqual({ student_id: learner, accepted: true });
  await expect(parent).toHaveURL(new RegExp(`${routes.parentHome}$`));
  await expect(parent.getByRole("heading", { name: "Family Overview" })).toBeVisible();
  await expect(parent.getByText(env.studentDisplayName).first()).toBeVisible();
  await expect(parent.locator(".stat").filter({ hasText: "Attendance" }).locator(".stat__v")).toHaveText(/^\d+ \/ \d+$/);
});
