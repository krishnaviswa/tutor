import { chain, expect, RUN_ID } from "../../src/chains";
import { apiGet, openHandoff, ownerClass } from "../../src/chain-helpers";
import { routes } from "../../src/env";

/**
 * X18 — cross-role: a class is handed to an assistant, who then sees it.
 * Known gap: only teachers and the owner can be picked (handoff.py, SessionsScreen.tsx).
 */
chain("X18", async ({ asRole, atGap }) => {
  const title = `E2E X18 ${RUN_ID}`;
  const owner = await asRole("owner");
  await ownerClass(owner, title);
  const staff = (await (await apiGet(owner, "/api/v1/staff")).json()) as { display_name: string; role: string }[];
  const assistant = staff.find((s) => s.role === "assistant")!.display_name;
  const colleague = staff.find((s) => s.role === "teacher")!.display_name;

  const picker = await openHandoff(owner, title);
  await expect(picker.locator("option", { hasText: colleague })).toBeAttached();
  atGap();
  await expect(picker.locator("option", { hasText: assistant }), "an assistant should be offered").toBeAttached({
    timeout: 5_000,
  });
  await picker.selectOption({ label: assistant });
  await owner.getByRole("button", { name: "Confirm handoff" }).click();
  await expect(owner.getByText(`Session handed off to ${assistant}.`)).toBeVisible();
  const helper = await asRole("assistant");
  await helper.goto(routes.sessions);
  await expect(helper.getByRole("link", { name: title, exact: true })).toBeVisible();
});
