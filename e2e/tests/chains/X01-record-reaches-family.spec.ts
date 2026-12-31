import { chain, expect, RUN_ID } from "../../src/chains";
import { classesFor, createClassSession, NOTICE_TIMEOUT, openBell, openWeek, putOnRoll, saveClassRecord, studentId } from "../../src/chain-helpers";
import { routes } from "../../src/env";

/**
 * X01 — cross-role: teacher → student and parent.
 * The teacher saves a class record. The parent's attendance goes up by one and the
 * student's Activity shows the class.
 * Known gap: nobody gets an in-app notice (record.py).
 */
chain("X01", async ({ asRole, atGap }) => {
  const title = `E2E X01 ${RUN_ID}`;
  const student = await asRole("student");
  const teacher = await asRole("teacher");
  const parent = await asRole("parent");
  const learner = await studentId(student);
  const { own } = await classesFor(teacher, learner, `E2E X01 class ${RUN_ID}`);

  const attendance = async () => {
    await parent.goto(routes.parentHome);
    const value = parent.locator(".stat").filter({ hasText: "Attendance" }).locator(".stat__v");
    await expect(value).toHaveText(/^\d+ \/ \d+$/);
    const [present, total] = (await value.innerText()).split("/").map(Number);
    return { present, total };
  };
  const before = await attendance();

  await openWeek(teacher, 8);
  const id = await createClassSession(teacher, title, own.id);
  await putOnRoll(teacher, id, learner);
  await saveClassRecord(teacher, id, `E2E X01 notes ${RUN_ID}`);

  expect(await attendance()).toEqual({ present: before.present + 1, total: before.total + 1 });
  await student.goto("/app/student/timeline");
  await expect(student.locator(".history__item").filter({ hasText: `Session recorded: ${title}` })).toHaveCount(1);

  await student.goto(routes.studentDash);
  const bell = await openBell(student);
  atGap();
  await expect(bell, "the student should be told the record was saved").toContainText(title, { timeout: NOTICE_TIMEOUT });
});
