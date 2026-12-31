import { chain, expect, RUN_ID } from "../../src/chains";
import { apiGet, apiSend, classesFor, studentId } from "../../src/chain-helpers";

/**
 * X15 — cross-role: teacher ↔ student.
 * The teacher writes in the class room; the student, already watching that room on the
 * class's live screen, sees it without a reload and replies, and the teacher sees the reply.
 * A room for a class the student is not in stays closed to them.
 * Known gap: the student's Messages screen offers no class chat.
 * (cohorts.py messages; services/chat.py; CohortChat polls every 8s.)
 */
chain("X15", async ({ asRole, atGap }) => {
  const question = `E2E X15 ${RUN_ID}: bring your lab notebook tomorrow.`;
  const reply = `E2E X15 ${RUN_ID}: will do.`;

  const student = await asRole("student");
  const teacher = await asRole("teacher");
  const { own, other } = await classesFor(teacher, await studentId(student), `E2E X15 ${RUN_ID}`);

  const sessions = (await (await apiGet(teacher, "/api/v1/sessions")).json()) as { id: string; cohort_id?: string | null }[];
  const lesson = sessions.find((s) => s.cohort_id === own.id);
  expect(lesson, "the learner's class should have a session").toBeTruthy();
  await student.goto(`/app/student/live-student?session=${lesson!.id}`);
  const studentLog = student.getByRole("log");
  await expect(studentLog).toBeVisible();

  await teacher.goto("/app/faculty/cohort-builder");
  const card = teacher.locator(".card").filter({ has: teacher.getByText(own.name, { exact: true }) });
  await card.getByRole("button", { name: "Billing & Class Chat" }).click();
  const room = card.getByRole("region", { name: "Class Announcements & Chat" });
  await room.getByRole("textbox", { name: "Message" }).fill(question);
  await room.getByRole("button", { name: "Send" }).click();
  await expect(room.getByRole("log")).toContainText(question);

  await expect(studentLog, "the student should see it without reloading").toContainText(question, { timeout: 30_000 });

  const mine = student.getByRole("region", { name: "Class chat" });
  await mine.getByRole("textbox", { name: "Message" }).fill(reply);
  await mine.getByRole("button", { name: "Send" }).click();
  await expect(studentLog).toContainText(reply);
  await expect(room.getByRole("log"), "the teacher should see the reply").toContainText(reply, { timeout: 30_000 });

  // Another class.
  const hidden = `E2E X15 ${RUN_ID}: not for this student.`;
  const posted = await apiSend(teacher, "post", `/api/v1/cohorts/${other.id}/messages`, { body: hidden });
  expect(posted.ok(), "the teacher can write in any room").toBe(true);
  expect((await apiGet(student, `/api/v1/cohorts/${other.id}/messages`)).status()).toBe(404);
  const write = await apiSend(student, "post", `/api/v1/cohorts/${other.id}/messages`, { body: "let me in" });
  expect(write.status()).toBe(404);

  // The gap: Messages has a class chat picker for students, but it stays hidden because
  // they may not list classes (cohorts.py list_cohorts).
  await student.goto("/app/faculty/messages");
  await expect(student.getByRole("textbox", { name: "Write a message" })).toBeVisible();
  atGap();
  await expect(student.getByRole("combobox", { name: /^Class chat/ }), "a student should reach the class chat from Messages").toBeVisible();
});
