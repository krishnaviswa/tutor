import { chain, expect } from "../../src/chains";
import { apiGet, flipSwitch, prefSwitch } from "../../src/chain-helpers";
import { routes } from "../../src/env";

/**
 * S10 — same-role, student.
 * The student switches a notification channel and it stays switched after a reload.
 * Student WhatsApp stays off: the switch is locked and the API will not turn it on.
 */
chain("S10", async ({ asRole }) => {
  const student = await asRole("student");
  await student.goto(routes.notifPrefs);
  const was = await flipSwitch(student, "student", "push");

  const whatsapp = prefSwitch(student, "student", "whatsapp");
  await expect(whatsapp).toHaveText("off");
  await expect(whatsapp).toBeDisabled();
  const origin = student.waitForResponse((r) => new URL(r.url()).pathname === "/api/v1/notifications/prefs");
  await student.reload();
  const url = (await origin).url();
  const forced = await student.context().request.put(url, {
    headers: { "X-TutorOS-Cookie": "1" },
    data: { prefs: { student: { whatsapp: true, email: false, push: true } } },
  });
  expect(forced.ok()).toBe(true);
  const stored = (await (await apiGet(student, "/api/v1/notifications/prefs")).json()) as {
    student: { whatsapp: boolean };
  };
  expect(stored.student.whatsapp, "a student cannot turn WhatsApp on").toBe(false);

  // Leave the channel as it was found.
  await student.reload();
  if ((await prefSwitch(student, "student", "push").innerText()) !== was) {
    await prefSwitch(student, "student", "push").click();
    await expect(prefSwitch(student, "student", "push")).toHaveText(was);
  }
});
