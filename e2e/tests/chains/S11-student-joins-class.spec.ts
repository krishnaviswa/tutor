import { chain, expect, RUN_ID } from "../../src/chains";
import { apiGet, apiSend, classesFor, createClassSession, openWeek, studentId } from "../../src/chain-helpers";
import { routes } from "../../src/env";
import type { Page } from "@playwright/test";

/**
 * S11 — same-role, student (the teacher only sets the class up and reads the roll).
 * With a class's invite code the student joins it: the roll shows them present and
 * Activity records it. A made-up code and a teacher are refused.
 * Known gap: picking a class in the join screen's list records a different one, because
 * the screen sends a built-in demo code (JoinScreen.tsx).
 */
chain("S11", async ({ asRole, atGap }) => {
  const title = `E2E S11 ${RUN_ID}`;
  const student = await asRole("student");
  const teacher = await asRole("teacher");
  const learner = await studentId(student);
  const { own } = await classesFor(teacher, learner, `E2E S11 class ${RUN_ID}`);
  await openWeek(teacher, 5);
  const id = await createClassSession(teacher, title, own.id);
  const link = await apiSend(teacher, "post", `/api/v1/sessions/${id}/video-link`, {});
  const { join_token: code } = (await link.json()) as { join_token: string };

  expect((await apiSend(student, "post", "/api/v1/join/no-such-code/enter", {})).status()).toBe(404);
  expect((await apiSend(teacher, "post", `/api/v1/join/${code}/enter`, {})).status()).toBe(403);

  await student.goto(`${routes.join}?token=${code}`);
  expect((await join(student)).session_id, "the invite code should record this class").toBe(id);
  await expect(student).toHaveURL(/live-student/);

  const record = (await (await apiGet(teacher, `/api/v1/sessions/${id}/record`)).json()) as {
    attendance: { student_id: string; status: string }[];
  };
  expect(record.attendance).toContainEqual({ student_id: learner, status: "present" });
  await student.goto("/app/student/timeline");
  await expect(student.locator(".history__item").filter({ hasText: `Joined ${title}` })).toHaveCount(1);

  await student.goto(routes.join);
  await student.getByRole("combobox", { name: /^Select upcoming session/ }).selectOption(id);
  atGap();
  expect((await join(student)).session_id, "joining should record the class the student picked").toBe(id);
});

async function join(student: Page): Promise<{ session_id?: string }> {
  const posted = student.waitForResponse(
    (r) => r.request().method() === "POST" && /\/api\/v1\/join\/[^/]+\/enter$/.test(new URL(r.url()).pathname),
  );
  await student.getByRole("button", { name: "Join Live Session" }).click();
  return (await (await posted).json()) as { session_id?: string };
}
