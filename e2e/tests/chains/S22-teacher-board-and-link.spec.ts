import { chain, expect, RUN_ID } from "../../src/chains";
import { apiGet, apiSend, classesFor, createClassSession, drawAndSave, inkOn, openWeek, studentId } from "../../src/chain-helpers";
import { routes } from "../../src/env";

/**
 * S22 — same-role, teacher (a student is read once to find a class).
 * The teacher saves a video link on the pre-class screen and draws on the whiteboard; both
 * are still there after a reload. A script address and a student are refused.
 * (sessions.py video-link and board; SessionPreScreen; SessionBoard.)
 */
chain("S22", async ({ asRole }) => {
  const student = await asRole("student");
  const teacher = await asRole("teacher");
  const { own } = await classesFor(teacher, await studentId(student), `E2E S22 class ${RUN_ID}`);
  await openWeek(teacher, 7);
  const id = await createClassSession(teacher, `E2E S22 ${RUN_ID}`, own.id);

  await teacher.goto(`${routes.sessionPre}?session=${id}`);
  await teacher.getByRole("combobox", { name: /^Select Classroom Room Preset/ }).selectOption("meet-a");
  await teacher.getByRole("button", { name: "Save pre-class setup" }).click();
  await expect(teacher.getByText("Saved.", { exact: true })).toBeVisible();
  await teacher.reload();
  await expect(teacher.getByText("Saved classroom link: ")).toContainText("Google Meet");
  const link = async () =>
    ((await (await apiGet(teacher, `/api/v1/sessions/${id}/video`)).json()) as { video_url: string }).video_url;
  expect(await link()).toBe("https://meet.google.com/tutor-room-a");

  const path = `/api/v1/sessions/${id}/video-link`;
  expect((await apiSend(teacher, "post", path, { video_url: "javascript:alert(1)" })).status()).toBe(400);
  expect((await apiSend(student, "post", path, { video_url: "https://example.com/mine" })).status()).toBe(403);
  expect(await link()).toBe("https://meet.google.com/tutor-room-a");

  await teacher.goto(`${routes.liveTeacher}?session=${id}`);
  await expect(teacher.getByLabel("Class whiteboard")).toBeVisible();
  expect(await inkOn(teacher)).toBe(0);
  await drawAndSave(teacher);
  await teacher.reload();
  await expect.poll(() => inkOn(teacher), { message: "the line should survive a reload" }).toBeGreaterThan(0);
});
