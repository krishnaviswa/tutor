import { chain, expect, RUN_ID } from "../../src/chains";
import { apiGet, apiSend, bookOwnSession, declineFromDashboard, istDay, SLOTS, WEEKDAYS, weekdayOf, type SessionJson } from "../../src/chain-helpers";

/**
 * S12 — same-role, student.
 * The student books two 1-on-1s, moves one and declines the other. A decline needs a
 * reason, a move cannot leave the teacher's hours, and Activity records the changes.
 * Booking and changing are sent to the API, because no screen reaches a 1-on-1.
 * Known gap: the home screen's "Cannot attend" and "Reschedule" act only on class
 * sessions, which the API refuses (progress.py student_dashboard).
 */
chain("S12", async ({ asRole, atGap }) => {
  const student = await asRole("student");
  const moveTitle = `E2E S12 ${RUN_ID} to move`;
  const skipTitle = `E2E S12 ${RUN_ID} to skip`;
  const toMove = await bookOwnSession(student, moveTitle, 35);
  const toSkip = await bookOwnSession(student, skipTitle, 35);
  const change = (id: string, data: unknown) => apiSend(student, "post", `/api/v1/sessions/${id}/student-change`, data);

  expect((await change(toSkip.id, { action: "decline", reason: "busy" })).status(), "an unknown reason is refused").toBe(400);
  expect(
    (await change(toMove.id, { action: "reschedule", starts_at: `${toMove.starts_at.slice(0, 10)}T03:00:00+05:30` })).status(),
    "a move outside the teacher's hours is refused",
  ).toBe(400);

  let moved: SessionJson | null = null;
  for (let day = 49; !moved && day < 63; day += 1) {
    const ymd = istDay(day);
    if (!WEEKDAYS.test(weekdayOf(ymd))) continue;
    for (const slot of SLOTS) {
      const res = await change(toMove.id, { action: "reschedule", starts_at: `${ymd}T${slot}:00+05:30` });
      if (res.ok()) {
        moved = (await res.json()) as SessionJson;
        break;
      }
    }
  }
  expect(moved, "the move should be accepted").toBeTruthy();
  // The API answers in UTC, so compare instants rather than strings.
  const instant = (iso?: string) => new Date(iso || 0).getTime();
  expect(instant(moved!.starts_at)).not.toBe(instant(toMove.starts_at));

  const declined = await change(toSkip.id, { action: "decline", reason: "unwell" });
  expect(declined.ok(), "the decline should be accepted").toBe(true);

  const mine = (await (await apiGet(student, "/api/v1/sessions")).json()) as SessionJson[];
  expect(mine.find((s) => s.id === toSkip.id)?.status).toBe("declined");
  expect(instant(mine.find((s) => s.id === toMove.id)?.starts_at)).toBe(instant(moved!.starts_at));

  await student.goto("/app/student/timeline");
  const events = student.locator(".history__item");
  await expect(events.filter({ hasText: `Session rescheduled: ${moveTitle}` })).toHaveCount(1);
  await expect(events.filter({ hasText: `Session declined (unwell): ${skipTitle}` })).toHaveCount(1);

  atGap();
  await declineFromDashboard(student);
});
