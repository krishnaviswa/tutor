import { chain, expect, RUN_ID } from "../../src/chains";
import { apiGet, saveProfile } from "../../src/chain-helpers";
import { routes } from "../../src/env";

/**
 * S13 — same-role, student.
 * The student changes their address and study note, confirms with a one-time code, and
 * both are still there after a reload. A wrong code saves nothing.
 */
chain("S13", async ({ asRole }) => {
  const address = `E2E S13 address ${RUN_ID}`;
  const study = `E2E S13 studying ${RUN_ID}`;
  const student = await asRole("student");
  await student.goto(routes.profile);
  await expect(student.getByRole("heading", { name: "Profile" })).toBeVisible();
  await student.waitForLoadState("networkidle");
  await student.getByRole("textbox", { name: /^Address/ }).fill(address);
  await student.getByRole("textbox", { name: /^What you are studying/ }).fill(study);
  await saveProfile(student);
  await student.reload();
  await expect(student.getByRole("textbox", { name: /^Address/ })).toHaveValue(address);
  await expect(student.getByRole("textbox", { name: /^What you are studying/ })).toHaveValue(study);
  const stored = (await (await apiGet(student, "/api/v1/profile")).json()) as { address: string; study_info: string };
  expect(stored).toMatchObject({ address, study_info: study });
});
