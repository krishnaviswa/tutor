import { chain, expect, RUN_ID } from "../../src/chains";
import { apiGet, apiSend, classesFor, createClassSession, moveSession, openWeek, sessionRow, studentId, type SessionJson } from "../../src/chain-helpers";

/**
 * S15 — same-role, teacher (a student is read once to find a class).
 * The teacher creates a class session, is refused a second one at the same time, moves and
 * renames it, then cancels it. Each step survives a reload.
 * (sessions.py create and patch; ScheduleScreen.)
 */
chain("S15", async ({ asRole }) => {
  const title = `E2E S15 ${RUN_ID}`;
  const renamed = `${title} moved`;
  const student = await asRole("student");
  const teacher = await asRole("teacher");
  const { own } = await classesFor(teacher, await studentId(student), `E2E S15 class ${RUN_ID}`);

  await openWeek(teacher, 3);
  const id = await createClassSession(teacher, title, own.id);
  const stored = async () => (await (await apiGet(teacher, `/api/v1/sessions/${id}`)).json()) as SessionJson;
  const first = await stored();

  const clash = await apiSend(teacher, "post", "/api/v1/sessions", {
    cohort_id: own.id,
    title: `${title} clash`,
    starts_at: first.starts_at,
  });
  expect(clash.status(), "two classes at one time are refused").toBe(409);

  const slot = await moveSession(teacher, title, renamed);
  await expect(teacher.getByRole("status")).toContainText("Hour stays");
  await openWeek(teacher, 3);
  await expect(teacher.getByRole("link", { name: renamed })).toContainText(slot.replace(/^0/, ""));
  expect((await stored()).title).toBe(renamed);

  teacher.once("dialog", (dialog) => void dialog.accept());
  const patched = teacher.waitForResponse(
    (r) => r.request().method() === "PATCH" && new URL(r.url()).pathname === `/api/v1/sessions/${id}`,
  );
  await sessionRow(teacher, renamed).getByRole("button", { name: "Cancel" }).click();
  expect((await patched).ok(), "cancel should be accepted").toBe(true);
  await openWeek(teacher, 3);
  const block = teacher.locator("div").filter({ has: teacher.getByRole("link", { name: renamed }) }).last();
  await expect(teacher.getByRole("link", { name: renamed })).toBeVisible();
  await expect(block.getByRole("button")).toHaveCount(0);
  expect((await stored()).status).toBe("cancelled");
});
