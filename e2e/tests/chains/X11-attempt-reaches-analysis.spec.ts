import { chain, expect, RUN_ID } from "../../src/chains";
import { classesFor, makeQuestion, makeSet, studentId, submitPractice } from "../../src/chain-helpers";
import { env, routes } from "../../src/env";

/**
 * X11 — cross-role: student → teacher.
 * The student submits a practice set; the learner's scores on the teacher's Analysis screen
 * gain that result.
 */
chain("X11", async ({ asRole }) => {
  const title = `E2E X11 ${RUN_ID}`;
  const teacher = await asRole("teacher");
  const student = await asRole("student");
  const { own } = await classesFor(teacher, await studentId(student), `E2E X11 class ${RUN_ID}`);
  const question = await makeQuestion(teacher, `X11 ${RUN_ID}`);
  await makeSet(teacher, "practice-sets", title, [question.id]);

  const scores = async () => {
    const loaded = teacher.waitForResponse((r) => new URL(r.url()).pathname === `/api/v1/analysis/${own.id}`);
    await teacher.goto(routes.analysis);
    await teacher.getByRole("combobox", { name: /^Cohort/ }).selectOption(own.id);
    await loaded;
    const line = teacher.locator(".card").filter({ hasText: env.studentDisplayName }).locator(".s");
    await expect(line).toBeVisible();
    return (await line.innerText()).split(" · ");
  };
  const right = (all: string[]) => all.filter((s) => s === "1/1").length;
  const before = await scores();

  await submitPractice(student, title, question.right);

  const after = await scores();
  expect(after).toHaveLength(before.length + 1);
  expect(right(after)).toBe(right(before) + 1);
});
