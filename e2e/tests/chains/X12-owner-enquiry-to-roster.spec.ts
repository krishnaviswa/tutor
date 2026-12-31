import { chain, expect, RUN_ID } from "../../src/chains";
import { uniquePhone } from "../../src/chain-helpers";
import { env, routes } from "../../src/env";

/**
 * X12 — cross-role: owner → teacher.
 * The owner saves an enquiry. The teacher, signed in separately, finds the new student on
 * the roster after opening it, and reads the lesson pack the owner chose. The roster has no
 * pack column, so the pack is read from the student's lesson-pack endpoint with the
 * teacher's session.
 */
chain("X12", async ({ asRole }) => {
  const name = `E2E X12 ${RUN_ID}`;
  const packHours = 8;

  const owner = await asRole("owner");
  await owner.goto(routes.owner);
  await owner.getByRole("button", { name: "+ New Student Enquiry" }).click();
  const form = owner.getByRole("form", { name: "Enquiry" });
  await form.getByLabel("Student Name").fill(name);
  await form.getByLabel("Phone").fill(uniquePhone());
  await form.getByLabel("Lesson Pack Size").selectOption(String(packHours));
  const posted = owner.waitForResponse(
    (r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/v1/owner/enquiries",
  );
  await form.getByRole("button", { name: "Save enquiry" }).click();
  const saved = await posted;
  expect(saved.ok(), `the enquiry should save, got ${saved.status()}`).toBe(true);
  const { student_id: studentId } = (await saved.json()) as { student_id: string };
  await expect(form.getByRole("status")).toContainText(/saved/i);

  const teacher = await asRole("teacher");
  await teacher.goto(routes.roster);
  await expect(teacher.getByRole("heading", { name: "Students" })).toBeVisible();
  const row = teacher.getByRole("row", { name: new RegExp(name) });
  await expect(row, "the teacher should see the student the owner just enrolled").toBeVisible();

  const res = await teacher.context().request.get(`${env.apiBase}/api/v1/students/${studentId}/lesson-pack`);
  expect(res.status(), "the teacher should be able to read the new student's lesson pack").toBe(200);
  const pack = (await res.json()) as { purchased_minutes: number };
  expect(pack.purchased_minutes, "the pack the owner chose").toBe(packHours * 60);
});
