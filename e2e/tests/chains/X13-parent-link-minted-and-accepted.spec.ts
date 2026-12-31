import { chain, expect } from "../../src/chains";
import { acceptParentLink, NOTICE_TIMEOUT, openBell, studentId } from "../../src/chain-helpers";
import { env, routes } from "../../src/env";

/**
 * X13 — cross-role: teacher → parent.
 * The teacher makes an invite code on the roster and the parent accepts it.
 * Known gap: nobody is told when a code is made or accepted (parent.py).
 */
chain("X13", async ({ asRole, atGap }) => {
  const learner = await studentId(await asRole("student"));
  const teacher = await asRole("teacher");
  await teacher.goto(routes.roster);
  await teacher.getByRole("combobox", { name: "Student for parent invite link" }).selectOption(learner);
  const minted = teacher.waitForResponse(
    (r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/v1/parent-links",
  );
  await teacher.getByRole("button", { name: "Invite link" }).click();
  const { token, student_id } = (await (await minted).json()) as { token: string; student_id: string };
  expect(student_id).toBe(learner);
  await expect(teacher.getByText(token)).toBeVisible();

  const parent = await asRole("parent");
  await acceptParentLink(parent, token);
  await expect(parent.getByRole("heading", { name: "Family Overview" })).toBeVisible();
  await expect(parent.getByText(env.studentDisplayName).first()).toBeVisible();

  await teacher.goto(routes.teacherDash);
  const bell = await openBell(teacher);
  atGap();
  await expect(bell, "the teacher should be told the parent joined").toContainText(/parent.*link|link.*parent|guardian/i, {
    timeout: NOTICE_TIMEOUT,
  });
});
