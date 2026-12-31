import { chain, expect } from "../../src/chains";
import { apiGet, apiSend } from "../../src/chain-helpers";
import { routes } from "../../src/env";

/**
 * X14 — cross-role: the owner takes the library away; the teacher's navigation changes.
 * Known gap: the teacher is not told.
 */
chain("X14", async ({ asRole, atGap }) => {
  const owner = await asRole("owner");
  const teacher = await asRole("teacher");
  const access = (await (await apiGet(owner, "/api/v1/owner/faculty-access")).json()) as {
    teachers: { user_id: string; name: string; modules: string[] }[];
  };
  const who = access.teachers[0];
  const inbox = async () =>
    ((await (await apiGet(teacher, "/api/v1/notifications/inbox")).json()) as { id: string }[]).map((n) => n.id);
  const seen = new Set(await inbox());
  await teacher.goto(routes.teacherDash);
  const link = teacher.getByRole("link", { name: "Library", exact: true });
  await expect(link.first()).toBeVisible();

  try {
    await owner.goto(routes.owner);
    const row = owner.locator(".list__i").filter({ has: owner.locator("strong", { hasText: who.name }) });
    await row.getByRole("checkbox", { name: "Library" }).click();
    await expect(owner.getByText("Saved. That teacher sees the change on their next page.")).toBeVisible();

    await teacher.reload();
    await expect(teacher.getByRole("link", { name: "Schedule", exact: true }).first()).toBeVisible();
    await expect(link).toHaveCount(0);
    expect((await apiGet(teacher, "/api/v1/content")).status(), "the library should be refused too").toBe(404);

    const added = (await inbox()).filter((id) => !seen.has(id));
    atGap();
    expect(added, "the teacher should get a notice about the change").not.toHaveLength(0);
  } finally {
    await apiSend(owner, "put", `/api/v1/owner/faculty-access/${who.user_id}`, { modules: who.modules });
  }
});
