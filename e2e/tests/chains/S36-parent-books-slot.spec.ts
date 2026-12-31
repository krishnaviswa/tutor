import { chain, expect } from "../../src/chains";
import { apiGet, apiSend } from "../../src/chain-helpers";
import { routes } from "../../src/env";

/**
 * S36 — same-role, parent (the teacher only frees the slot again and lists their hours).
 * The parent books an open hour: it is confirmed, leaves the list, cannot be booked twice
 * and costs no pack hours yet.
 * Known gap: hours are offered outside the teacher's, because open slots are built in
 * UTC while the hours are India time (lesson_packs.py _clock).
 */
chain("S36", async ({ asRole, atGap }) => {
  const parent = await asRole("parent");
  await parent.goto(routes.parentHome);
  await expect(parent.getByRole("heading", { name: "Family Overview" })).toBeVisible();
  const slots = parent.getByRole("combobox", { name: /^Available 60-minute slots/ });
  await expect(slots).toBeVisible();
  const balance = parent.locator(".stat__v").filter({ hasText: "remaining" });
  const before = await balance.textContent();
  const offered = await slots.locator("option").evaluateAll((nodes) => nodes.map((n) => (n as HTMLOptionElement).value));
  const start = offered[offered.length - 1];
  await slots.selectOption(start);

  const posted = parent.waitForResponse(
    (r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/v1/parent/bookings",
  );
  await parent.getByRole("button", { name: "Book Slot" }).click();
  const res = await posted;
  expect(res.ok(), "the booking should be accepted").toBe(true);
  const booked = (await res.json()) as { id?: string; session_id?: string };
  await expect(parent.getByText(/^Booked .+Your pack balance stays intact/)).toBeVisible();
  await expect(slots.locator(`option[value="${start}"]`)).toHaveCount(0);
  await parent.reload();
  await expect(slots).toBeVisible();
  await expect(slots.locator(`option[value="${start}"]`)).toHaveCount(0);
  await expect(balance).toHaveText(before!);
  const again = await apiSend(parent, "post", "/api/v1/parent/bookings", { start });
  expect(again.status(), "the same hour cannot be booked twice").toBe(400);

  const teacher = await asRole("teacher");
  const freed = await apiSend(teacher, "patch", `/api/v1/sessions/${booked.id ?? booked.session_id}`, { status: "cancelled" });
  expect(freed.ok(), "the teacher frees the slot again").toBe(true);

  const hours = (await (await apiGet(teacher, "/api/v1/availability")).json()) as {
    windows: { weekday: string; start: string; end: string }[];
    blocks: { date: string; start: string; end: string; available: boolean }[];
  };
  const india = (at: Date, options: Intl.DateTimeFormatOptions, locale = "en-GB") =>
    new Intl.DateTimeFormat(locale, { timeZone: "Asia/Kolkata", ...options }).format(at);
  const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
  // A whole hour inside one weekly window or one extra slot, all in India time.
  const inside = (value: string) => {
    const at = new Date(value);
    const weekday = india(at, { weekday: "short" });
    const date = india(at, {}, "en-CA");
    const begins = minutes(india(at, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }));
    return [
      ...hours.windows.filter((w) => w.weekday === weekday),
      ...hours.blocks.filter((b) => b.date === date && b.available),
    ].some((w) => minutes(w.start) <= begins && begins + 60 <= minutes(w.end));
  };
  atGap();
  expect(
    offered.filter((value) => !inside(value)).map((value) => india(new Date(value), { weekday: "short", hour: "2-digit", minute: "2-digit" })),
    "offered hours that are outside the teacher's hours (India time)",
  ).toEqual([]);
});
