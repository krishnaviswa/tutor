import { chain, expect, RUN_ID } from "../../src/chains";
import { apiGet, apiSend } from "../../src/chain-helpers";
import { routes } from "../../src/env";

/**
 * S28 — the owner renames the program, changes its setup, and brands it.
 * The demo workspace has every tool on, so the chain leaves it on "Everything" at the end.
 * Known gap: the screen says sign-in shows the headline; no sign-in screen does.
 */
chain("S28", async ({ asRole, anonymous, atGap }) => {
  const owner = await asRole("owner");
  const teacher = await asRole("teacher");
  const before = (await (await apiGet(owner, "/api/v1/workspaces/current")).json()) as {
    name: string;
    branding: { tagline?: string; accent?: string };
  };
  const questions = async () => (await apiGet(teacher, "/api/v1/questions")).status();

  try {
    const program = `E2E S28 program ${RUN_ID}`;
    await owner.goto(routes.wsetup);
    await owner.getByLabel("Program name").fill(program);
    await owner.getByRole("button", { name: "Save", exact: true }).click();
    await expect(owner.getByRole("status")).toContainText(`Saved. ${program}`);
    await owner.reload();
    await expect(owner.getByLabel("Program name")).toHaveValue(program);

    const card = (name: string) =>
      owner.locator("button[aria-pressed]").filter({ has: owner.getByRole("heading", { name, exact: true }) });
    const apply = async (name: string) => {
      await owner.goto(routes.templates);
      await card(name).click();
      await owner.getByRole("button", { name: `Apply ${name}` }).click();
      await expect(owner.getByRole("status")).toContainText("is on.");
      await owner.reload();
      await expect(card(name)).toContainText("On now");
    };
    await apply("1-on-1 subject tutor");
    expect(await questions(), "a setup without practice should switch the question bank off").toBe(404);
    await apply("Everything");
    expect(await questions(), "the question bank should be back").toBe(200);

    const brand = `E2E S28 brand ${RUN_ID}`;
    const headline = `E2E S28 headline ${RUN_ID}`;
    await owner.goto(routes.branding);
    await expect(owner.getByLabel("Workspace name")).toHaveValue(program);
    await owner.getByLabel("Workspace name").fill(brand);
    await owner.getByLabel("Login-page headline").fill(headline);
    await owner.getByRole("button", { name: "Save", exact: true }).click();
    await expect(owner.getByText("Saved. Sign-in shows this name and headline.")).toBeVisible();
    await owner.reload();
    await expect(owner.getByLabel("Workspace name")).toHaveValue(brand);
    await expect(owner.getByLabel("Login-page headline")).toHaveValue(headline);

    const visitor = await anonymous();
    await visitor.goto(routes.staffLogin);
    await expect(visitor.getByRole("heading", { name: "Staff sign-in" })).toBeVisible();
    atGap();
    await expect(visitor.getByText(headline), "sign-in should show the headline").toBeVisible({ timeout: 5_000 });
  } finally {
    await apiSend(owner, "post", "/api/v1/workspaces/current/template", { kind: "everything" });
    await apiSend(owner, "patch", "/api/v1/workspaces/current/branding", {
      name: before.name,
      tagline: before.branding.tagline || before.name,
      accent: before.branding.accent,
    });
  }
});
