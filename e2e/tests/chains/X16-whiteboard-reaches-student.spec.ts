import { chain, expect, RUN_ID } from "../../src/chains";
import { classesFor, createClassSession, drawAndSave, inkOn, NOTICE_TIMEOUT, openWeek, studentId } from "../../src/chain-helpers";
import { routes } from "../../src/env";

/**
 * X16 — cross-role: teacher → student.
 * The student has the live class open. The teacher draws and saves, and the line appears on
 * the student's whiteboard without a reload.
 */
chain("X16", async ({ asRole }) => {
  const student = await asRole("student");
  const teacher = await asRole("teacher");
  const { own } = await classesFor(teacher, await studentId(student), `E2E X16 class ${RUN_ID}`);
  await openWeek(teacher, 9);
  const id = await createClassSession(teacher, `E2E X16 ${RUN_ID}`, own.id);

  await student.goto(`${routes.liveStudent}?session=${id}`);
  await expect(student.getByLabel("Class whiteboard")).toBeVisible();
  expect(await inkOn(student)).toBe(0);

  await teacher.goto(`${routes.liveTeacher}?session=${id}`);
  await expect(teacher.getByLabel("Class whiteboard")).toBeVisible();
  await drawAndSave(teacher);

  await expect
    .poll(() => inkOn(student), { message: "the line should reach the student", timeout: NOTICE_TIMEOUT })
    .toBeGreaterThan(0);
});
