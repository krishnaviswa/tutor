import { chain, expect, RUN_ID } from "../../src/chains";
import { apiSend } from "../../src/chain-helpers";
import { routes } from "../../src/env";

/**
 * S14 — same-role, teacher.
 * The teacher adds one student by form and two by CSV file; all three are on the roster
 * after a reload. A student cannot add anyone.
 */
chain("S14", async ({ asRole }) => {
  const names = ["form", "csv one", "csv two"].map((kind) => `E2E S14 ${kind} ${RUN_ID}`);
  const teacher = await asRole("teacher");
  await teacher.goto(routes.roster);
  await teacher.getByRole("button", { name: "+ Add student" }).click();
  await teacher.getByRole("textbox", { name: /^Name/ }).fill(names[0]);
  await teacher.getByRole("button", { name: "Save student" }).click();
  await expect(teacher.getByText(names[0]).first()).toBeAttached();

  await teacher.locator('input[type="file"]').setInputFiles({
    name: "students.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(`name,phone\n${names[1]},+91555${String(RUN_ID).slice(-7)}\n${names[2]}\n`),
  });
  await expect(teacher.getByText(names[2]).first()).toBeAttached();
  await teacher.reload();
  for (const name of names) await expect(teacher.getByText(name).first(), name).toBeAttached();

  const student = await asRole("student");
  const refused = await apiSend(student, "post", "/api/v1/students", { display_name: `E2E S14 no ${RUN_ID}` });
  expect(refused.status()).toBe(403);
});
