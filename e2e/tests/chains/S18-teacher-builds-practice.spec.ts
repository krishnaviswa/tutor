import { chain, expect, RUN_ID } from "../../src/chains";
import { apiGet, apiSend, escapeRe } from "../../src/chain-helpers";
import { routes } from "../../src/env";

/**
 * S18 — same-role, teacher.
 * The teacher adds a question to the bank, builds a practice set and a test from it on the
 * three screens, and each survives a reload. A student cannot create any of them.
 */
chain("S18", async ({ asRole }) => {
  const stem = `E2E S18 question ${RUN_ID}`;
  const setTitle = `E2E S18 set ${RUN_ID}`;
  const testTitle = `E2E S18 test ${RUN_ID}`;
  const teacher = await asRole("teacher");
  const pick = () => teacher.getByRole("checkbox", { name: new RegExp(escapeRe(stem)) });

  await teacher.goto(routes.qbank);
  await teacher.getByRole("button", { name: "+ Add Question" }).click();
  await teacher.getByRole("textbox", { name: /^Question stem/ }).fill(stem);
  await teacher.getByRole("textbox", { name: /^Option A/ }).fill("alpha");
  await teacher.getByRole("textbox", { name: /^Option B/ }).fill("beta");
  await teacher.getByRole("combobox", { name: /^Correct answer/ }).selectOption("beta");
  await teacher.getByRole("button", { name: "Save question" }).click();
  await expect(teacher.getByText(stem)).toBeVisible();
  await teacher.reload();
  await expect(teacher.getByText(stem)).toBeVisible();

  await teacher.goto(routes.practiceBuild);
  await teacher.getByRole("button", { name: "+ Build Practice Set" }).click();
  await teacher.getByRole("textbox", { name: /^Set title/ }).fill(setTitle);
  await pick().check();
  await teacher.getByRole("button", { name: "Save hand-picked set" }).click();
  await expect(teacher.getByText(setTitle)).toBeVisible();
  await teacher.reload();
  await expect(teacher.getByText(setTitle)).toBeVisible();

  await teacher.goto(routes.testSetup);
  await teacher.getByRole("button", { name: "+ Create Mock Test" }).click();
  await teacher.getByRole("textbox", { name: /^Title/ }).fill(testTitle);
  await pick().check();
  await teacher.getByRole("button", { name: "Create test" }).click();
  await expect(teacher.getByText(testTitle)).toBeVisible();
  await teacher.reload();
  await expect(teacher.getByText(testTitle)).toBeVisible();

  const read = async <T>(path: string) => (await (await apiGet(teacher, path)).json()) as T[];
  const question = (await read<{ id: string; stem: string; answer: string }>("/api/v1/questions")).find((q) => q.stem === stem)!;
  expect(question.answer).toBe("beta");
  for (const [path, title] of [["/api/v1/practice-sets", setTitle], ["/api/v1/tests", testTitle]]) {
    const row = (await read<{ title: string; question_ids: string[] }>(path)).find((s) => s.title === title);
    expect(row?.question_ids, title).toEqual([question.id]);
  }

  const student = await asRole("student");
  for (const path of ["/api/v1/questions", "/api/v1/practice-sets", "/api/v1/tests"]) {
    const res = await apiSend(student, "post", path, { stem: "x", title: "x" });
    expect(res.status(), `a student cannot post ${path}`).toBe(403);
  }
});
