import { chain, expect, RUN_ID } from "../../src/chains";
import { apiGet, apiSend } from "../../src/chain-helpers";
import { routes } from "../../src/env";

/**
 * S21 — same-role, teacher.
 * The teacher uploads a text file to the library: it is listed after a reload, opens, and
 * holds the same bytes. A wrong file type is refused, and a student cannot upload.
 */
chain("S21", async ({ asRole }) => {
  const title = `E2E S21 ${RUN_ID}`;
  const name = `e2e-s21-${RUN_ID}.txt`;
  const text = `Notes written by ${title}\n`;
  const teacher = await asRole("teacher");
  await teacher.goto(routes.library);
  await teacher.getByRole("button", { name: "+ Upload Material" }).click();
  const file = teacher.getByLabel("Choose file from this computer");

  await file.setInputFiles({ name: "tool.exe", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await expect(teacher.getByText(/^Choose a png, jpg/)).toBeVisible();
  await expect(teacher.getByRole("button", { name: "Save material" })).toBeDisabled();

  await file.setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(text) });
  await teacher.getByRole("textbox", { name: /^Title/ }).fill(title);
  await teacher.getByRole("button", { name: "Save material" }).click();
  const card = teacher.locator("article").filter({ hasText: title });
  await expect(card).toHaveCount(1);
  await teacher.reload();
  await expect(card).toContainText(name);
  await card.getByRole("button", { name: "Open" }).click();
  await expect(teacher.getByRole("link", { name: `Download ${name}` })).toBeVisible();

  const rows = (await (await apiGet(teacher, "/api/v1/content")).json()) as { id: string; title: string }[];
  const { id } = rows.find((row) => row.title === title)!;
  const stored = (await (await apiGet(teacher, `/api/v1/content/${id}`)).json()) as { data_base64: string };
  expect(Buffer.from(stored.data_base64, "base64").toString()).toBe(text);

  const student = await asRole("student");
  expect((await apiSend(student, "post", "/api/v1/content", { title: `${title} mine` })).status()).toBe(403);
});
