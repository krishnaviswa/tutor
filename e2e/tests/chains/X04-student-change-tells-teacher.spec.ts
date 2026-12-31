import { chain, expect, RUN_ID } from "../../src/chains";
import { apiSend, bookOwnSession, declineFromDashboard, NOTICE_TIMEOUT, openBell } from "../../src/chain-helpers";
import { routes } from "../../src/env";

/**
 * X04 — cross-role: student → teacher.
 * The teacher is on their dashboard with the bell open. The student declines a 1-on-1 and
 * the teacher is told without a reload. The decline is sent to the API, because no screen
 * reaches a 1-on-1.
 * Known gap: the student's home screen cannot decline or move a 1-on-1.
 */
chain("X04", async ({ asRole, atGap }) => {
  const title = `E2E X04 ${RUN_ID}`;
  const student = await asRole("student");
  const booked = await bookOwnSession(student, title, 42);

  const teacher = await asRole("teacher");
  await teacher.goto(routes.teacherDash);
  const bell = await openBell(teacher);
  const notice = `Session declined (unwell): ${title}`;
  await expect(bell).not.toContainText(notice);

  const res = await apiSend(student, "post", `/api/v1/sessions/${booked.id}/student-change`, {
    action: "decline",
    reason: "unwell",
  });
  expect(res.ok(), "the decline should be accepted").toBe(true);
  await expect(bell, "the teacher should be told").toContainText(notice, { timeout: NOTICE_TIMEOUT });

  atGap();
  await declineFromDashboard(student);
});
