import { chain, expect } from "../../src/chains";
import { apiGet, apiSend } from "../../src/chain-helpers";
import { routes } from "../../src/env";

/**
 * S29 — the owner changes a cap, pauses and resumes the subscription, and pauses WhatsApp.
 * Known gap: after a reload the screen offers "Pause WhatsApp" although it is paused
 * (SubscriptionScreen.tsx never reads the stored state).
 */
chain("S29", async ({ asRole, atGap }) => {
  const owner = await asRole("owner");
  const whatsappPaused = async () =>
    ((await (await apiGet(owner, "/api/v1/workspaces/current")).json()) as { whatsapp_paused: boolean })
      .whatsapp_paused;
  await apiSend(owner, "post", "/api/v1/billing/whatsapp-pause", { paused: false });

  try {
    const cap = String(1001 + (Date.now() % 900));
    await owner.goto(routes.subscription);
    const meter = owner.locator(".card").filter({ has: owner.locator(".t", { hasText: /^hosted_minutes$/ }) });
    await meter.getByRole("spinbutton").fill(cap);
    await meter.getByRole("button", { name: "Save cap" }).click();
    await expect(meter.locator(".pill")).toContainText(`/${cap}`);
    await owner.reload();
    await expect(meter.getByRole("spinbutton")).toHaveValue(cap);

    await owner.getByRole("button", { name: "Pause", exact: true }).click();
    await expect(owner.getByRole("button", { name: "Resume", exact: true })).toBeVisible();
    await owner.reload();
    await owner.getByRole("button", { name: "Resume", exact: true }).click();
    await expect(owner.getByRole("button", { name: "Pause", exact: true })).toBeVisible();

    await owner.getByRole("button", { name: "Pause WhatsApp" }).click();
    await expect(owner.getByRole("button", { name: "Resume WhatsApp" })).toBeVisible();
    await expect.poll(whatsappPaused).toBe(true);
    await owner.getByRole("button", { name: "Resume WhatsApp" }).click();
    await expect.poll(whatsappPaused).toBe(false);
    await owner.getByRole("button", { name: "Pause WhatsApp" }).click();
    await expect.poll(whatsappPaused).toBe(true);

    await owner.reload();
    await expect(meter.getByRole("spinbutton")).toHaveValue(cap);
    atGap();
    await expect(
      owner.getByRole("button", { name: "Resume WhatsApp" }),
      "a paused workspace should still say so after a reload",
    ).toBeVisible({ timeout: 5_000 });
  } finally {
    await apiSend(owner, "post", "/api/v1/billing/whatsapp-pause", { paused: false });
  }
});
