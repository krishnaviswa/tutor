import { chain, expect, RUN_ID } from "../../src/chains";
import { apiGet, makeQuestion, makeSet, submitPractice } from "../../src/chain-helpers";

/**
 * S07 — same-role, student (the teacher only writes the set).
 * The student answers a practice set and sees the score, which survives a reload and is in
 * Activity. The answer is not sent to the player, and the question bank is closed to them.
 */
chain("S07", async ({ asRole }) => {
  const title = `E2E S07 ${RUN_ID}`;
  const teacher = await asRole("teacher");
  const question = await makeQuestion(teacher, `S07 ${RUN_ID}`);
  const set = await makeSet(teacher, "practice-sets", title, [question.id]);

  const student = await asRole("student");
  const play = (await (await apiGet(student, `/api/v1/practice-sets/${set}/play`)).json()) as { questions: object[] };
  expect(play.questions).toHaveLength(1);
  expect(play.questions[0]).not.toHaveProperty("answer");
  expect((await apiGet(student, "/api/v1/questions")).status()).toBe(403);

  await submitPractice(student, title, question.right);
  const score = student.locator(".stat__v");
  await expect(score).toHaveText("1 / 1");
  await student.reload();
  await expect(score).toHaveText("1 / 1");
  await student.goto("/app/student/timeline");
  await expect(student.locator(".history__item").filter({ hasText: `Practice attempt on ${title}: 1/1` })).toHaveCount(1);
});
