import { chain, expect, RUN_ID } from "../../src/chains";
import { apiGet, apiSend, classesFor, createClassSession, openWeek, putOnRoll, saveClassRecord, studentId } from "../../src/chain-helpers";
import { env, routes } from "../../src/env";

/**
 * S16 — same-role, teacher (a student is read once to find a class).
 * The teacher marks the roll and saves the class record: it survives a reload, the class
 * is completed, a bad status changes nothing and an assistant cannot save.
 * Known gap: Reports do not count "Attended" as present (progress.py report_slice).
 */
chain("S16", async ({ asRole, atGap }) => {
  const title = `E2E S16 ${RUN_ID}`;
  const notes = `E2E S16 notes ${RUN_ID}`;
  const student = await asRole("student");
  const teacher = await asRole("teacher");
  const learner = await studentId(student);
  const { own } = await classesFor(teacher, learner, `E2E S16 class ${RUN_ID}`);

  const reported = async () => {
    await teacher.goto(routes.reports);
    const card = teacher.locator(".card").filter({ hasText: `Term Progress Report — ${env.studentDisplayName}` });
    const line = await card.locator(".sb").filter({ hasText: "Classes Attended" }).innerText();
    return Number(line.match(/(\d+) of \d+/)![1]);
  };
  const before = await reported();

  await openWeek(teacher, 6);
  const id = await createClassSession(teacher, title, own.id);
  await putOnRoll(teacher, id, learner);
  await saveClassRecord(teacher, id, notes);

  await teacher.reload();
  const row = teacher.locator(".list__i").filter({ hasText: env.studentDisplayName });
  await expect(row.locator(".pill")).toHaveText("Attended");
  await expect(teacher.getByRole("textbox", { name: /^Class Summary/ })).toHaveValue(notes);

  const record = async () =>
    (await (await apiGet(teacher, `/api/v1/sessions/${id}/record`)).json()) as {
      session: { status: string };
      attendance: unknown[];
    };
  const saved = await record();
  expect(saved.session.status).toBe("completed");
  const bad = await apiSend(teacher, "patch", `/api/v1/sessions/${id}/record`, {
    attendance: [{ student_id: learner, status: "asleep" }],
  });
  expect(bad.status(), "an unknown status is refused").toBe(400);
  expect((await record()).attendance, "a refused save keeps the roll").toEqual(saved.attendance);
  const other = await apiSend(await asRole("assistant"), "patch", `/api/v1/sessions/${id}/record`, { notes: "x" });
  expect(other.status(), "an assistant cannot save a record").toBe(403);

  atGap();
  expect(await reported(), "Reports should count the class as attended").toBe(before + 1);
});
