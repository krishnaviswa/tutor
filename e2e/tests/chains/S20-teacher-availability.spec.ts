import { chain, expect } from "../../src/chains";
import { apiGet, apiSend, istDay, studentId, WEEKDAYS, weekdayOf } from "../../src/chain-helpers";
import type { Page } from "@playwright/test";

/**
 * S20 — same-role, teacher (a student is read once for the booking check).
 * The teacher paints time off on one date, saves, and a 1-on-1 in that hour is refused;
 * removing it lets the same booking through. Overlapping windows are refused and an
 * assistant cannot change the teacher's hours.
 * (availability.py; internal_v2.py staff_available; AvailabilityScreen.)
 */
chain("S20", async ({ asRole }) => {
  const student = await asRole("student");
  const teacher = await asRole("teacher");
  const learner = await studentId(student);
  // A weekday far enough out that no other chain books it; it differs from run to run.
  let ahead = 90 + (Math.floor(Date.now() / 1000) % 200);
  while (!WEEKDAYS.test(weekdayOf(istDay(ahead)))) ahead += 1;
  const date = istDay(ahead);

  const openDate = async () => {
    await teacher.goto("/app/faculty/availability");
    await expect(teacher.getByRole("heading", { name: "Availability" })).toBeVisible();
    await expect(teacher.locator(".avail-block").first(), "the weekly hours should load").toBeVisible();
    await teacher.getByRole("button", { name: "One date" }).click();
    await teacher.getByLabel("Date", { exact: true }).fill(date);
  };
  const off = teacher.locator('.avail-block[aria-label$="time off"]');

  await openDate();
  await expect(off).toHaveCount(0);
  const column = teacher.locator(".avail-cal__col");
  const tick = teacher.locator(".avail-cal__tick").getByText("16:00", { exact: true });
  await tick.scrollIntoViewIfNeeded();
  const [col, at] = [await column.boundingBox(), await tick.boundingBox()];
  // The tick label is centred on its line, so its middle plus a little is inside 16:00.
  await column.click({ position: { x: col!.width / 2, y: at!.y + at!.height / 2 - col!.y + 2 } });
  await expect(off).toHaveAttribute("aria-label", /16:00 to 17:00 time off/);
  await save(teacher);
  await openDate();
  await expect(off).toHaveCount(1);

  const booking = { student_id: learner, title: `E2E S20 ${date}`, starts_at: `${date}T16:00:00+05:30` };
  const refused = await apiSend(teacher, "post", "/api/v1/sessions", booking);
  expect(refused.status(), "time off should refuse a 1-on-1").toBe(400);

  await off.click();
  await teacher.getByRole("button", { name: "Remove" }).click();
  await save(teacher);
  await openDate();
  await expect(off).toHaveCount(0);
  const accepted = await apiSend(teacher, "post", "/api/v1/sessions", booking);
  expect(accepted.ok(), `the same booking should now be accepted, got ${accepted.status()}`).toBe(true);
  const { id } = (await accepted.json()) as { id: string };
  await apiSend(teacher, "patch", `/api/v1/sessions/${id}`, { status: "cancelled" });

  // Refusals that must leave the hours as they are.
  const me = ((await (await apiGet(teacher, "/api/v1/auth/me")).json()) as { id: string }).id;
  const hours = async () => (await (await apiGet(teacher, "/api/v1/availability")).json()) as { windows: unknown[] };
  const before = await hours();
  const overlap = {
    windows: [
      { weekday: "Mon", start: "09:00", end: "11:00" },
      { weekday: "Mon", start: "10:00", end: "12:00" },
    ],
    blocks: [],
  };
  const put = (page: Page) =>
    page.context().request.put(`${new URL(accepted.url()).origin}/api/v1/staff/${me}/availability`, {
      headers: { "X-TutorOS-Cookie": "1" },
      data: overlap,
    });
  expect((await put(teacher)).status(), "overlapping windows are refused").toBe(400);
  expect((await put(await asRole("assistant"))).status(), "an assistant cannot edit a teacher's hours").toBe(403);
  expect((await hours()).windows).toEqual(before.windows);
});

async function save(teacher: Page) {
  await teacher.getByRole("button", { name: "Save availability" }).click();
  await expect(teacher.getByText("Saved.")).toBeVisible();
}
