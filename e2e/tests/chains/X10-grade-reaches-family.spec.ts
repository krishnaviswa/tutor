import { chain, expect, RUN_ID } from "../../src/chains";
import { apiGet, gradeSubmission, NOTICE_TIMEOUT, openBell, studentId, escapeRe } from "../../src/chain-helpers";
import { env, routes } from "../../src/env";

/**
 * X10 — cross-role: teacher → student and parent.
 * The teacher grades the learner's assignment: it appears in the student's Activity and as
 * the latest activity on the parent's home.
 * Known gap: nobody gets an in-app notice (assignments.py).
 */
chain("X10", async ({ asRole, atGap }) => {
  const title = "Problem Set 1: Kinematics & Graphs";
  const student = await asRole("student");
  const teacher = await asRole("teacher");
  const learner = await studentId(student);

  const list = (await (await apiGet(teacher, "/api/v1/assignments")).json()) as { id: string; title: string }[];
  const set = list.find((a) => a.title === title)!;
  const subs = (await (await apiGet(teacher, `/api/v1/assignments/${set.id}/submissions`)).json()) as {
    student_id: string;
    grade: string;
  }[];
  const current = subs.find((s) => s.student_id === learner)!;
  const grade = current.grade?.startsWith("B+") ? "A (85–94%)" : "B+ (75–84%)";
  const line = `Assignment graded: ${title} (${grade})`;

  const events = student.locator(".history__item").filter({ hasText: line });
  const count = async () => {
    await student.goto("/app/student/timeline");
    await expect(student.locator(".history__item").first()).toBeVisible();
    await student.waitForLoadState("networkidle");
    return events.count();
  };
  const before = await count();

  await gradeSubmission(teacher, title, new RegExp(escapeRe(env.studentDisplayName)), grade, `E2E X10 ${RUN_ID}`);
  expect(await count()).toBe(before + 1);
  const parent = await asRole("parent");
  await parent.goto(routes.parentHome);
  await expect(parent.getByText(line)).toBeVisible();

  await student.goto(routes.studentDash);
  const bell = await openBell(student);
  atGap();
  await expect(bell, "the student should be told about the grade").toContainText(title, { timeout: NOTICE_TIMEOUT });
});
