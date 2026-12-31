import { chain, expect, RUN_ID } from "../../src/chains";
import { apiGet, apiSend } from "../../src/chain-helpers";
import { routes } from "../../src/env";

type Entry = {
  id: string;
  action: string;
  payload: { sent?: { channel: string }[]; skipped?: { channel: string; reason: string }[] };
};

/**
 * X19 — the owner pauses WhatsApp; the next send is skipped and the journal says so.
 */
chain("X19", async ({ asRole }) => {
  const owner = await asRole("owner");
  const journal = async () => (await (await apiGet(owner, "/api/v1/audit")).json()) as Entry[];
  await apiSend(owner, "post", "/api/v1/billing/whatsapp-pause", { paused: false });

  try {
    await owner.goto(routes.subscription);
    await owner.getByRole("button", { name: "Pause WhatsApp" }).click();
    await expect(owner.getByRole("button", { name: "Resume WhatsApp" })).toBeVisible();
    const seen = new Set((await journal()).map((e) => e.id));

    const title = `E2E X19 ${RUN_ID}`;
    await owner.goto(routes.announce);
    await owner.getByRole("button", { name: "+ New Announcement" }).click();
    await owner.getByRole("textbox", { name: "Title" }).fill(title);
    await owner.getByRole("button", { name: "Publish", exact: true }).click();
    await expect(owner.locator(".list__i").filter({ hasText: title })).toBeVisible();

    const dispatches = (await journal()).filter((e) => !seen.has(e.id) && e.action === "notify.dispatch");
    expect(dispatches.length, "the announcement should have been journalled").toBeGreaterThan(0);
    for (const entry of dispatches) {
      expect((entry.payload.sent || []).filter((s) => s.channel === "whatsapp"), "nothing may be sent").toEqual([]);
      expect(entry.payload.skipped || []).toContainEqual(
        expect.objectContaining({ channel: "whatsapp", reason: "whatsapp_pause" }),
      );
    }

    await owner.goto(routes.audit);
    await expect(owner.locator(".list__i .t").first()).toHaveText("notify.dispatch");
  } finally {
    await apiSend(owner, "post", "/api/v1/billing/whatsapp-pause", { paused: false });
  }
});
