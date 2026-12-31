import { chain, expect, RUN_ID } from "../../src/chains";
import { apiGet, apiSend } from "../../src/chain-helpers";
import { env, routes } from "../../src/env";

/**
 * S19 — same-role, teacher.
 * The teacher creates a cohort with the learner in it, posts in its class chat and renames
 * it; all of it survives a reload. A student cannot create a cohort.
 * No screen renames a cohort, so that step is sent to the API.
 */
chain("S19", async ({ asRole }) => {
  const title = `E2E S19 cohort ${RUN_ID}`;
  const renamed = `${title} renamed`;
  const message = `E2E S19 hello ${RUN_ID}`;
  const teacher = await asRole("teacher");
  await teacher.goto(routes.cohortBuilder);
  await teacher.getByRole("button", { name: "+ New Cohort" }).click();
  await teacher.getByRole("textbox", { name: /^Cohort Title/ }).fill(title);
  await teacher.getByRole("button", { name: env.studentDisplayName, exact: true }).click();
  await teacher.getByRole("button", { name: "Create Cohort" }).click();
  const card = (name: string) =>
    teacher.locator(".card").filter({ has: teacher.getByText(name, { exact: true }) }).last();
  await expect(card(title)).toContainText("1 enrolled student");

  await card(title).getByRole("button", { name: "Billing & Class Chat" }).click();
  const chat = teacher.getByRole("region", { name: "Class Announcements & Chat" });
  await chat.getByRole("textbox", { name: "Message" }).fill(message);
  await chat.getByRole("button", { name: "Send" }).click();
  await expect(chat.getByRole("log")).toContainText(message);

  const list = (await (await apiGet(teacher, "/api/v1/cohorts")).json()) as { id: string; name: string }[];
  const { id } = list.find((c) => c.name === title)!;
  expect((await apiSend(teacher, "patch", `/api/v1/cohorts/${id}`, { name: renamed })).ok()).toBe(true);

  await teacher.reload();
  await expect(card(renamed)).toContainText("1 enrolled student");
  await card(renamed).getByRole("button", { name: "Billing & Class Chat" }).click();
  await expect(chat.getByRole("log")).toContainText(message);

  const student = await asRole("student");
  expect((await apiSend(student, "post", "/api/v1/cohorts", { name: `${title} mine` })).status()).toBe(403);
});
