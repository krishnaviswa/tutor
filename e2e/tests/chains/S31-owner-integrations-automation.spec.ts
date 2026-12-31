import { chain, expect } from "../../src/chains";
import { routes } from "../../src/env";

/** S31 — the owner connects a mock integration and switches an automation rule. */
chain("S31", async ({ asRole }) => {
  const owner = await asRole("owner");
  const named = (name: string) =>
    owner.locator(".list__i").filter({ has: owner.locator(".t", { hasText: name }) }).first();

  await owner.goto(routes.integrations);
  await expect(owner.locator(".list__i").first()).toBeVisible();
  const open = owner.locator(".list__i").filter({ has: owner.getByRole("button", { name: "Connect mock" }) });
  expect(await open.count(), "needs a port that is not connected yet").toBeGreaterThan(0);
  const port = named(((await open.first().locator(".t").textContent()) || "").trim());
  await port.getByRole("button", { name: "Connect mock" }).click();
  await expect(port.locator(".pill")).toHaveText("connected");
  await owner.reload();
  await expect(port.locator(".pill")).toHaveText("connected");

  await owner.goto(routes.automation);
  const first = owner.locator(".list__i").first();
  await expect(first).toBeVisible();
  const rule = named(((await first.locator(".t").textContent()) || "").trim());
  const toggle = rule.locator("button.pill");
  const was = ((await toggle.textContent()) || "").trim();
  const flipped = was === "on" ? "off" : "on";
  await toggle.click();
  await expect(toggle).toHaveText(flipped);
  await owner.reload();
  await expect(toggle).toHaveText(flipped);
  await toggle.click();
  await expect(toggle).toHaveText(was);
});
