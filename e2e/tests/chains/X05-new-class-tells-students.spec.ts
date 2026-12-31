import { chain, expect, RUN_ID } from "../../src/chains";
import { apiGet, apiSend, classesFor, createClassSession, moveSession, NOTICE_TIMEOUT, openBell, openWeek, studentId, type SessionJson } from "../../src/chain-helpers";
import { routes } from "../../src/env";

/**
 * X05 — cross-role: teacher → student.
 * The teacher creates a class session and moves it; the student's calendar data follows.
 * Known gap: neither step writes a timeline line or sends a notice.
 */
chain("X05", async ({ asRole, atGap }) => {
  const title = `E2E X05 ${RUN_ID}`;
  const student = await asRole("student");
  const teacher = await asRole("teacher");
  const learner = await studentId(student);
  const { own } = await classesFor(teacher, learner, `E2E X05 class ${RUN_ID}`);

  await student.goto(routes.studentDash);
  await expect(student.getByRole("heading", { name: /^Hi,/ })).toBeVisible();
  const bell = await openBell(student);

  await openWeek(teacher, 4);
  const id = await createClassSession(teacher, title, own.id);
  // A new class starts with an empty roll; without the learner on it there is nobody to tell.
  expect((await apiSend(teacher, "patch", `/api/v1/sessions/${id}`, { student_ids: [learner] })).ok()).toBe(true);
  const seen = async () =>
    ((await (await apiGet(student, "/api/v1/sessions")).json()) as SessionJson[]).find((s) => s.id === id);
  const created = await seen();
  expect(created?.title, "the student's session list should hold the new class").toBe(title);

  const slot = await moveSession(teacher, title);
  await expect(teacher.getByRole("link", { name: title })).toContainText(slot.replace(/^0/, ""));
  expect((await seen())?.starts_at).not.toBe(created?.starts_at);

  atGap();
  await expect(bell, "the student should be told about the class").toContainText(title, { timeout: NOTICE_TIMEOUT });
});
