import { chain, expect, RUN_ID } from "../../src/chains";
import { apiGet, saveProfile } from "../../src/chain-helpers";
import { routes } from "../../src/env";

/**
 * S24 — same-role, teacher (a student reads the teacher's card once).
 * The teacher changes their address, confirms with a one-time code, and it survives a
 * reload. The card a student sees carries no address or phone.
 */
chain("S24", async ({ asRole }) => {
  const address = `E2E S24 address ${RUN_ID}`;
  const teacher = await asRole("teacher");
  await teacher.goto(routes.profile);
  await expect(teacher.getByRole("heading", { name: "Profile" })).toBeVisible();
  await teacher.waitForLoadState("networkidle");
  await teacher.getByRole("textbox", { name: /^Address/ }).fill(address);
  await saveProfile(teacher);
  await teacher.reload();
  await expect(teacher.getByRole("textbox", { name: /^Address/ })).toHaveValue(address);

  const { id } = (await (await apiGet(teacher, "/api/v1/auth/me")).json()) as { id: string };
  const student = await asRole("student");
  const card = await apiGet(student, `/api/v1/profiles/${id}/card`);
  expect(card.status()).toBe(200);
  const shown = await card.text();
  expect(shown).not.toContain(address);
  expect(shown).not.toContain("\"phone\"");
});
