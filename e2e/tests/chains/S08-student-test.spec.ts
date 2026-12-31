import { chain, expect, RUN_ID } from "../../src/chains";
import { apiGet, escapeRe, makeQuestion, makeSet } from "../../src/chain-helpers";
import { routes } from "../../src/env";

/**
 * S08 — same-role, student (the teacher only writes the test).
 * The student runs a two-question test, gets one right, and sees 1 of 2 after submitting,
 * after a reload and in Activity. The teacher cannot submit it.
 */
chain("S08", async ({ asRole }) => {
  const title = `E2E S08 ${RUN_ID}`;
  const teacher = await asRole("teacher");
  const first = await makeQuestion(teacher, `S08a ${RUN_ID}`);
  const second = await makeQuestion(teacher, `S08b ${RUN_ID}`);
  const test = await makeSet(teacher, "tests", title, [first.id, second.id]);
  expect((await apiGet(teacher, `/api/v1/tests/${test}/run`)).status()).toBe(403);

  const student = await asRole("student");
  await student.goto(routes.testRunner);
  await student.getByRole("button", { name: new RegExp(escapeRe(title)) }).click();
  await student.getByRole("button", { name: new RegExp(escapeRe(first.right)) }).click();
  await student.getByRole("button", { name: new RegExp(escapeRe(second.wrong)) }).click();
  await student.getByRole("button", { name: "Submit Test" }).click();
  await expect(student).toHaveURL(/practice-result\?attempt=/);
  const score = student.locator(".stat__v");
  await expect(score).toHaveText(/^1(\.0)? \/ 2$/);
  await student.reload();
  await expect(score).toHaveText(/^1(\.0)? \/ 2$/);
  await student.goto("/app/student/timeline");
  await expect(
    student.locator(".history__item").filter({ hasText: new RegExp(`Test submitted: ${escapeRe(title)} 1(\\.0)?/2`) }),
  ).toHaveCount(1);
});
