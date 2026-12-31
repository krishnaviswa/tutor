import { chain, expect, RUN_ID } from "../../src/chains";
import { apiGet, openHandoff, ownerClass } from "../../src/chain-helpers";
import { routes } from "../../src/env";

/**
 * S23 — a class is handed to a colleague and the handoff is reverted.
 * The owner teaches the class and hands it to the teacher, who holds the faculty-admin grant
 * and reverts it. The demo workspace has no second teacher to hand to.
 */
chain("S23", async ({ asRole }) => {
  const title = `E2E S23 ${RUN_ID}`;
  const owner = await asRole("owner");
  const id = await ownerClass(owner, title);
  const teacherOfClass = async () => {
    const list = (await (await apiGet(owner, "/api/v1/sessions")).json()) as { id: string; teacher_user_id: string }[];
    return list.find((s) => s.id === id)?.teacher_user_id;
  };
  const before = await teacherOfClass();

  const picker = await openHandoff(owner, title);
  const colleague = picker.locator("option").nth(1);
  const colleagueName = (await colleague.textContent()) || "";
  await picker.selectOption((await colleague.getAttribute("value")) || "");
  await owner.getByRole("button", { name: "Confirm handoff" }).click();
  await expect(owner.getByText(`Session handed off to ${colleagueName}.`)).toBeVisible();
  expect(await teacherOfClass(), "the class should now be the colleague's").not.toBe(before);

  const teacher = await asRole("teacher");
  await teacher.goto(routes.sessions);
  await teacher.getByRole("tab", { name: "Faculty Supervision & Roll Audit" }).click();
  const planned = teacher.locator(".list__i").filter({ has: teacher.locator("strong", { hasText: title }) });
  await planned.getByRole("button", { name: "Revert handoff" }).click();
  await expect(teacher.getByText("Handoff reversed. Other edits stayed.")).toBeVisible();
  expect(await teacherOfClass(), "reverting should give the class back").toBe(before);
});
