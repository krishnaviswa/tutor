import { chain, expect, RUN_ID } from "../../src/chains";
import { askDoubt, NOTICE_TIMEOUT, openBell } from "../../src/chain-helpers";
import { routes } from "../../src/env";

/**
 * X07 — cross-role: student → teacher.
 * The student asks a doubt. The teacher is on their dashboard in another browser and, without
 * a reload, their bell gains a notice for it (backend/app/api/v1/comms.py create_doubt).
 */
chain("X07", async ({ asRole }) => {
  const teacher = await asRole("teacher");
  await teacher.goto(routes.teacherDash);
  const bell = await openBell(teacher);
  // Let the first inbox load land, so older notices are part of the baseline.
  await expect(bell.locator("p").first()).toBeVisible();
  const lines = () => bell.locator("p").allTextContents();
  const before = new Set(await lines());

  const student = await asRole("student");
  await askDoubt(student, `E2E X07 ${RUN_ID}: why does the incline change the normal force?`);

  // A new line about a doubt that was not there before. "The doubt was clarified" lines come
  // from other chains answering doubts and are not the notice this chain is about.
  await expect
    .poll(async () => (await lines()).filter((t) => !before.has(t) && /doubt/i.test(t) && !/clarified/i.test(t)).length, {
      message: "teacher bell should gain a notice for the new doubt",
      timeout: NOTICE_TIMEOUT,
    })
    .toBeGreaterThan(0);
});
