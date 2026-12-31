import { chain, expect, RUN_ID } from "../../src/chains";
import { apiGet, apiSend, classesFor, gradeSubmission, studentId } from "../../src/chain-helpers";
import { routes } from "../../src/env";

/**
 * S17 — same-role, teacher.
 * The teacher issues an assignment, which survives a reload, then grades a seeded
 * submission: grade and feedback are stored. A student cannot issue, an assistant cannot grade.
 * Known gap: a newly issued assignment never reaches the student — no student screen lists
 * it and there is no way to submit, so only seeded work can be graded.
 */
chain("S17", async ({ asRole, atGap }) => {
  const title = `E2E S17 ${RUN_ID}`;
  const feedback = `E2E S17 feedback ${RUN_ID}`;
  const student = await asRole("student");
  const teacher = await asRole("teacher");
  const { own } = await classesFor(teacher, await studentId(student), `E2E S17 class ${RUN_ID}`);

  await teacher.goto(routes.assignIssue);
  await teacher.getByRole("button", { name: "+ Issue Assignment" }).click();
  await teacher.getByRole("textbox", { name: /^Title/ }).fill(title);
  await teacher.getByRole("textbox", { name: /^Instructions/ }).fill("Show your working.");
  await teacher.getByRole("combobox", { name: /^Cohort/ }).selectOption(own.id);
  await teacher.getByRole("button", { name: "Issue assignment", exact: true }).click();
  await expect(teacher.getByText(title)).toBeVisible();
  await teacher.reload();
  await expect(teacher.getByText(title)).toBeVisible();

  const worksheet = "Worksheet 2: Projectile Trajectory & Range";
  const grade = "B+ (75–84%)";
  await gradeSubmission(teacher, worksheet, /./, grade, feedback);
  const list = (await (await apiGet(teacher, "/api/v1/assignments")).json()) as { id: string; title: string }[];
  const sheet = list.find((a) => a.title === worksheet)!;
  const subs = async () =>
    (await (await apiGet(teacher, `/api/v1/assignments/${sheet.id}/submissions`)).json()) as {
      id: string;
      grade: string;
      feedback: string;
    }[];
  const [graded] = await subs();
  expect(graded).toMatchObject({ grade, feedback });

  const issue = await apiSend(student, "post", "/api/v1/assignments", { title: `${title} mine` });
  expect(issue.status()).toBe(403);
  const regrade = await apiSend(await asRole("assistant"), "post", `/api/v1/assignments/${sheet.id}/grade`, {
    submission_id: graded.id,
    grade: "F",
  });
  expect([403, 404], "an assistant is refused (404 when the module is off for them)").toContain(regrade.status());
  expect((await subs())[0].grade).toBe(grade);

  await student.goto(routes.studentDash);
  await expect(student.getByRole("heading", { name: /^Hi,/ })).toBeVisible();
  atGap();
  await expect(student.locator("body"), "the student should see the new assignment").toContainText(title);
});
