import { chain, expect } from "../../src/chains";
import { apiGet, apiSend } from "../../src/chain-helpers";
import { routes } from "../../src/env";

/** S33 — the owner takes one tool away from a teacher and gives it back. */
chain("S33", async ({ asRole }) => {
  const owner = await asRole("owner");
  const access = (await (await apiGet(owner, "/api/v1/owner/faculty-access")).json()) as {
    teachers: { user_id: string; name: string; modules: string[] }[];
  };
  const teacher = access.teachers[0];

  try {
    await owner.goto(routes.owner);
    const row = owner.locator(".list__i").filter({ has: owner.locator("strong", { hasText: teacher.name }) });
    const library = row.getByRole("checkbox", { name: "Library" });
    await expect(library).toBeChecked();
    await library.click();
    await expect(owner.getByText("Saved. That teacher sees the change on their next page.")).toBeVisible();
    await owner.reload();
    await expect(row.getByRole("checkbox", { name: "Schedule" })).toBeChecked();
    await expect(library).not.toBeChecked();
    await library.click();
    await expect(library).toBeChecked();
    await owner.reload();
    await expect(library).toBeChecked();
  } finally {
    await apiSend(owner, "put", `/api/v1/owner/faculty-access/${teacher.user_id}`, { modules: teacher.modules });
  }
});
