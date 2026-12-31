import { chain, expect } from "../../src/chains";
import { apiSend, istDay, openWeek } from "../../src/chain-helpers";
import { env, routes } from "../../src/env";

/**
 * X17 — cross-role: parent → teacher.
 * The parent books an open hour; the teacher's week shows that 1-on-1, with the learner's
 * name, at the same India time the parent was offered.
 */
chain("X17", async ({ asRole }) => {
  const parent = await asRole("parent");
  await parent.goto(routes.parentHome);
  const slots = parent.getByRole("combobox", { name: /^Available 60-minute slots/ });
  await expect(slots).toBeVisible();
  const option = slots.locator("option").nth((await slots.locator("option").count()) - 1);
  const start = (await option.getAttribute("value"))!;
  const offered = ((await option.textContent()) || "").match(/(\d{1,2}:\d{2})/)![1];
  await slots.selectOption(start);
  const posted = parent.waitForResponse(
    (r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/v1/parent/bookings",
  );
  await parent.getByRole("button", { name: "Book Slot" }).click();
  const res = await posted;
  expect(res.ok(), "the booking should be accepted").toBe(true);
  const booked = (await res.json()) as { id?: string; session_id?: string };
  const id = booked.id ?? booked.session_id;

  // Which week of the teacher's grid holds that day.
  const india = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(start));
  const monday = (ymd: string) => {
    const at = new Date(`${ymd}T12:00:00Z`);
    at.setUTCDate(at.getUTCDate() - ((at.getUTCDay() + 6) % 7));
    return at.getTime();
  };
  const weeks = Math.round((monday(india) - monday(istDay(0))) / (7 * 86_400_000));

  const teacher = await asRole("teacher");
  await openWeek(teacher, weeks);
  // The week grid's row; "Open tonight's session" can link to the same session.
  const block = teacher.locator(`a.hot--row[href="/app/faculty/session-pre?session=${id}"]`);
  await expect(block).toContainText(`1-on-1 · ${env.studentDisplayName}`);
  await expect(block).toContainText(offered);

  const freed = await apiSend(teacher, "patch", `/api/v1/sessions/${id}`, { status: "cancelled" });
  expect(freed.ok(), "the teacher frees the slot again").toBe(true);
});
