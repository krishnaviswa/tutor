import { chain, expect, RUN_ID } from "../../src/chains";
import { apiGet, classesFor, studentId } from "../../src/chain-helpers";
import type { Page } from "@playwright/test";

/**
 * X09 — cross-role: teacher → student and parent.
 * The teacher announces to the learner's class and to a class the learner is not in. The
 * learner's and the parent's Activity pages show the first and never the second.
 * Known gap: a parent cannot list announcements (comms.py list_announcements).
 */
chain("X09", async ({ asRole, atGap }) => {
  const mine = `E2E X09 ${RUN_ID} for your class`;
  const theirs = `E2E X09 ${RUN_ID} for another class`;

  const student = await asRole("student");
  const teacher = await asRole("teacher");
  const { own, other } = await classesFor(teacher, await studentId(student), `E2E X09 ${RUN_ID}`);

  await teacher.goto("/app/faculty/announce");
  await expect(teacher.getByRole("heading", { name: "Announcements" })).toBeVisible();
  await announce(teacher, theirs, other.id);
  await announce(teacher, mine, own.id);

  const parent = await asRole("parent");
  for (const page of [student, parent]) {
    await page.goto("/app/student/timeline");
    const events = page.locator(".history__item");
    await expect(events.filter({ hasText: mine })).toContainText("Class Announcement");
    await expect(events.filter({ hasText: theirs }), "another class's announcement must not show").toHaveCount(0);
  }

  const studentList = await (await apiGet(student, "/api/v1/announcements")).text();
  expect(studentList).toContain(mine);
  expect(studentList).not.toContain(theirs);

  // The gap: the parent has the Activity line but no list of announcements.
  const listed = await apiGet(parent, "/api/v1/announcements");
  atGap();
  expect(listed.status(), "a parent should be able to list announcements").toBe(200);
  expect(await listed.text()).toContain(mine);
});

async function announce(teacher: Page, title: string, cohortId: string) {
  await teacher.getByRole("button", { name: "+ New Announcement" }).click();
  await teacher.getByRole("textbox", { name: "Title" }).fill(title);
  await teacher.getByRole("combobox", { name: /^Target audience/ }).selectOption(cohortId);
  await teacher.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(teacher.locator(".list__i").filter({ hasText: title })).toBeVisible();
}
