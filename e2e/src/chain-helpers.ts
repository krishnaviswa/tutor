import type { Page } from "@playwright/test";
import { expect } from "./chains";
import { env, routes } from "./env";

/** Shared steps for chain specs. Selectors follow the screens' own labels. */

/** Seeded teacher windows are Mon–Fri 16:00–17:30 and 18:00–20:00 IST (seed_internal_v2.py:153). */
export const SLOTS = ["16:00", "16:15", "16:30", "16:45", "17:00", "18:00", "18:15", "18:30", "18:45", "19:00", "19:15", "19:30"];
export const WEEKDAYS = /^(Mon|Tue|Wed|Thu|Fri)\b/;
/** ShellControls polls the inbox every 15s; this is one poll plus slack. */
export const NOTICE_TIMEOUT = 45_000;

export function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Whether the browser holds a session cookie. Presence only, so a report never prints the token. */
export async function hasSessionCookie(page: Page): Promise<boolean> {
  const cookies = await page.context().cookies(env.apiBase);
  return cookies.some((c) => c.name === "tutoros_token");
}

/** A phone number no earlier run has used. */
export function uniquePhone(): string {
  return `+9198${String(Date.now()).slice(-8)}`;
}

/** Rupee amount as the screens print it. */
export function inr(rupees: number) {
  return `₹${rupees.toLocaleString("en-IN")}`;
}

/** An amount no other invoice in the run is likely to share. */
export function uniqueRupees(): number {
  return 1000 + Math.floor(Math.random() * 8000);
}

export type Issued = { id: string; code: string; receipt: string; studentId: string };

/** The owner issues a custom-amount invoice to the seeded learner from the Billing screen. */
export async function issueInvoice(owner: Page, rupees: number): Promise<Issued> {
  await owner.goto(routes.billing);
  await expect(owner.getByRole("heading", { name: "Billing", exact: true })).toBeVisible();
  await owner.getByRole("combobox", { name: /^Student\b/ }).selectOption({ label: env.studentDisplayName });
  await owner.getByRole("checkbox", { name: /Automatically calculate/ }).uncheck();
  await owner.getByRole("combobox", { name: /^Fee amount/ }).selectOption("custom");
  await owner.getByRole("spinbutton", { name: /Custom amount/ }).fill(String(rupees));
  const posted = owner.waitForResponse(
    (r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/v1/invoices",
  );
  await owner.getByRole("button", { name: "Issue invoice" }).click();
  const res = await posted;
  expect(res.ok(), "the invoice should be accepted").toBe(true);
  const row = (await res.json()) as { id: string; student_id: string };
  const tail = row.id.slice(-4).toUpperCase();
  return { id: row.id, code: `INV-${tail}`, receipt: `RCT-${tail}`, studentId: row.student_id };
}

export type InvoiceState = {
  status: string;
  amount_cents: number;
  events: { event_type: string; amount_cents: number }[];
};

/** The invoice as the API holds it, read with the page's own session. */
export async function invoiceState(page: Page, id: string): Promise<InvoiceState> {
  const res = await page.context().request.get(`${env.apiBase}/api/v1/invoices/${id}`);
  expect(res.ok(), `invoice ${id} should be readable, got ${res.status()}`).toBe(true);
  return (await res.json()) as InvoiceState;
}

/** The Pay button for one invoice, whether it is the "due" card or a later row. */
export function payButton(page: Page, code: string) {
  return page
    .locator(".list__i, .card:not(:has(.list__i))")
    .filter({ hasText: code })
    .getByRole("button", { name: /^Pay / });
}

/** The learner opens Payments and pays one invoice; returns once the checkout is accepted. */
export async function payInvoice(student: Page, code: string) {
  await student.goto(routes.payments);
  await expect(student.getByRole("heading", { name: /Tuition Fees, Lesson Pack/ })).toBeVisible();
  const paid = student.waitForResponse(
    (r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/v1/payments/checkout",
  );
  await payButton(student, code).click();
  expect((await paid).ok(), "the payment should be accepted").toBe(true);
  await expect(payButton(student, code)).toHaveCount(0);
}

/** A POST or PATCH sent with the page's own session, for set-up and for calls a screen does not offer. */
export async function apiSend(page: Page, method: "post" | "patch" | "put", path: string, data: unknown) {
  return page.context().request[method](`${env.apiBase}${path}`, { headers: { "X-TutorOS-Cookie": "1" }, data });
}

export async function apiGet(page: Page, path: string) {
  return page.context().request.get(`${env.apiBase}${path}`);
}

/** The learner's own student id. */
export async function studentId(student: Page): Promise<string> {
  const res = await apiGet(student, "/api/v1/me/dashboard");
  expect(res.ok(), "the student dashboard should load").toBe(true);
  return ((await res.json()) as { student_id: string }).student_id;
}

/** A class the learner is in, and a new empty class they are not in. */
export async function classesFor(teacher: Page, learnerId: string, otherName: string) {
  const list = await apiGet(teacher, "/api/v1/cohorts");
  const rows = (await list.json()) as { id: string; name: string; student_ids: string[] }[];
  const own = rows.find((c) => c.student_ids.includes(learnerId));
  expect(own, "the seeded learner should be in a class").toBeTruthy();
  const made = await apiSend(teacher, "post", "/api/v1/cohorts", { name: otherName });
  expect(made.ok(), "a new class should be accepted").toBe(true);
  return { own: own!, other: (await made.json()) as { id: string; name: string } };
}

/** The teacher's week grid, `weeks` weeks from this one. */
export async function openWeek(teacher: Page, weeks: number) {
  await teacher.goto(routes.schedule);
  await expect(teacher.getByRole("heading", { name: "This week" })).toBeVisible();
  for (let i = 0; i < weeks; i += 1) await teacher.getByRole("button", { name: "next week ›" }).click();
}

/** The week grid's block for one session title, with its Reschedule and Cancel buttons. */
export function sessionRow(teacher: Page, title: string) {
  const link = teacher.getByRole("link", { name: new RegExp(escapeRe(title)) });
  return teacher.locator("div").filter({ has: link }).filter({ has: teacher.getByRole("button", { name: "Cancel" }) }).last();
}

/** Morning slots, clear of the 1-on-1 windows other chains book into. */
export const CLASS_SLOTS = ["07:00", "08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00"];

/** Creates a class session on the week that is open, trying slots until one is free. */
export async function createClassSession(teacher: Page, title: string, cohortId: string): Promise<string> {
  await teacher.getByRole("button", { name: "+ New session" }).click();
  await teacher.getByRole("textbox", { name: "Title", exact: true }).fill(title);
  await teacher.getByRole("combobox", { name: /^Cohort\b/ }).selectOption(cohortId);
  const day = teacher.getByLabel("Day of week");
  const values = await day.locator("option").evaluateAll((nodes) => nodes.map((n) => (n as HTMLOptionElement).value));
  for (const value of values) {
    for (const slot of CLASS_SLOTS) {
      await day.selectOption(value);
      await teacher.getByLabel("15-min time slot (IST)").selectOption(slot);
      const posted = teacher.waitForResponse(
        (r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/v1/sessions",
      );
      await teacher.getByRole("button", { name: "Create session" }).click();
      const res = await posted;
      if (res.ok()) {
        await expect(teacher.getByRole("link", { name: new RegExp(escapeRe(title)) })).toBeVisible();
        return ((await res.json()) as { id: string }).id;
      }
      expect(res.status(), "a class may only be refused for a clash").toBe(409);
    }
  }
  throw new Error("No free class slot on that week.");
}

/** Moves a class (and optionally renames it) to the first free slot on its day; returns the slot. */
export async function moveSession(teacher: Page, title: string, newTitle?: string): Promise<string> {
  await sessionRow(teacher, title).getByRole("button", { name: "Reschedule" }).click();
  await expect(teacher.getByRole("heading", { name: "Reschedule" })).toBeVisible();
  if (newTitle) await teacher.getByRole("textbox", { name: "Title", exact: true }).fill(newTitle);
  for (const slot of ["15:00", "20:00", "21:00", "14:30", "13:30", "12:30", "11:30"]) {
    await teacher.getByLabel("15-min time slot (IST)").selectOption(slot);
    const patched = teacher.waitForResponse(
      (r) => r.request().method() === "PATCH" && new URL(r.url()).pathname.startsWith("/api/v1/sessions/"),
    );
    await teacher.getByRole("button", { name: "Save time" }).click();
    const res = await patched;
    if (res.ok()) return slot;
    expect(res.status(), "a move may only be refused for a clash").toBe(409);
  }
  throw new Error("No free slot to move the class to.");
}

export type SessionJson = {
  id: string;
  title: string;
  status: string;
  starts_at: string;
  cohort_id: string | null;
  student_id: string | null;
  teacher_user_id: string;
};

/** A `YYYY-MM-DD` `days` after today, as India sees it. */
export function istDay(days: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() + days * 86_400_000));
}

/** `Mon`…`Sun` for a `YYYY-MM-DD`. */
export function weekdayOf(ymd: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short" }).format(new Date(`${ymd}T12:00:00Z`));
}

/** The learner books their own 1-on-1 (no screen offers this), about `daysAhead` days out. */
export async function bookOwnSession(student: Page, title: string, daysAhead: number): Promise<SessionJson> {
  const me = await studentId(student);
  for (let day = daysAhead; day < daysAhead + 14; day += 1) {
    const ymd = istDay(day);
    if (!WEEKDAYS.test(weekdayOf(ymd))) continue;
    for (const slot of SLOTS) {
      const res = await apiSend(student, "post", "/api/v1/sessions", {
        student_id: me,
        title,
        starts_at: `${ymd}T${slot}:00+05:30`,
        book: true,
      });
      if (res.ok()) return (await res.json()) as SessionJson;
      expect([400, 409], `unexpected booking refusal ${res.status()}`).toContain(res.status());
    }
  }
  throw new Error("No free 1-on-1 slot to book.");
}

/** The student-dashboard "Cannot attend" step that both S12 and X04 cannot complete yet. */
export async function declineFromDashboard(student: Page) {
  await student.goto(routes.studentDash);
  await expect(student.getByRole("heading", { name: /^Hi,/ })).toBeVisible();
  await student.getByRole("button", { name: "Cannot attend (unwell)" }).click();
  await expect(student.getByText("Marked as unwell."), "the student should be able to decline from their home screen").toBeVisible();
}

/** A two-choice question of this run's own; `right` is the correct choice. */
export async function makeQuestion(teacher: Page, stem: string) {
  const right = `right ${stem}`;
  const wrong = `wrong ${stem}`;
  const res = await apiSend(teacher, "post", "/api/v1/questions", { stem, choices: [wrong, right], answer: right });
  expect(res.ok(), "the teacher should be able to add a question").toBe(true);
  return { id: ((await res.json()) as { id: string }).id, right, wrong };
}

/** A practice set (`practice-sets`) or a test (`tests`) holding these questions. */
export async function makeSet(teacher: Page, kind: "practice-sets" | "tests", title: string, questionIds: string[]) {
  const res = await apiSend(teacher, "post", `/api/v1/${kind}`, { title, question_ids: questionIds });
  expect(res.ok(), `the teacher should be able to create ${kind}`).toBe(true);
  return ((await res.json()) as { id: string }).id;
}

/** Answers a one-question practice set on the Practice screen and submits it. */
export async function submitPractice(student: Page, title: string, choice: string) {
  await student.goto(routes.practicePlay);
  await student.getByRole("button", { name: new RegExp(escapeRe(title)) }).click();
  await student.getByRole("button", { name: new RegExp(escapeRe(choice)) }).click();
  await student.getByRole("button", { name: "Submit Practice Set" }).click();
  await expect(student).toHaveURL(/practice-result\?attempt=/);
}

/** Grades one submission on the Grade screen and returns once it is saved. */
export async function gradeSubmission(teacher: Page, assignment: string, who: RegExp, grade: string, feedback: string) {
  await teacher.goto(routes.assignGrade);
  await teacher.getByRole("combobox", { name: /^Assignment/ }).selectOption({ label: assignment });
  await teacher.locator(".grid.g2 > div").first().getByRole("button", { name: who }).click();
  await teacher.getByRole("combobox", { name: /^Grade/ }).selectOption(grade);
  await teacher.getByRole("textbox", { name: /^Feedback/ }).fill(feedback);
  const posted = teacher.waitForResponse((r) => r.request().method() === "POST" && /\/grade$/.test(new URL(r.url()).pathname));
  await teacher.getByRole("button", { name: "Return to student" }).click();
  expect((await posted).ok(), "the grade should be accepted").toBe(true);
}

/** The on/off switch for one audience and channel on the Notifications screen. */
export function prefSwitch(page: Page, who: string, channel: string) {
  return page
    .locator(".card")
    .filter({ has: page.locator(".k", { hasText: new RegExp(`^${who}$`) }) })
    .locator(".list__i")
    .filter({ has: page.locator(".t", { hasText: new RegExp(`^${channel}$`) }) })
    .getByRole("button");
}

/** Flips a switch and checks it stays flipped after a reload; returns the old label. */
export async function flipSwitch(page: Page, who: string, channel: string): Promise<string> {
  const button = prefSwitch(page, who, channel);
  await expect(button).toBeVisible();
  const was = await button.innerText();
  const now = was === "on" ? "off" : "on";
  await button.click();
  await expect(button).toHaveText(now);
  await page.reload();
  await expect(button).toHaveText(now);
  return was;
}

/** Saves the profile through its one-time code; a wrong code is tried first and refused. */
export async function saveProfile(page: Page) {
  const save = page.getByRole("button", { name: "Save profile" });
  await save.click();
  const code = page.getByRole("textbox", { name: "One-time code" });
  await expect(code).toBeVisible();
  const email = page.getByRole("textbox", { name: "Email code" });
  if (await email.count()) await email.fill(env.otp);
  await code.fill(env.otp === "000000" ? "111111" : "000000");
  const refused = page.waitForResponse((r) => r.request().method() === "PUT" && new URL(r.url()).pathname === "/api/v1/profile");
  await save.click();
  expect((await refused).ok(), "a wrong code is refused").toBe(false);
  await expect(page.getByText("Saved.", { exact: true })).toHaveCount(0);
  await code.fill(env.otp);
  await save.click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
}

/** Accepts a parent invite code on the Parent link screen. */
export async function acceptParentLink(parent: Page, token: string) {
  await parent.goto(routes.parentLink);
  await parent.getByText("Enter a different invite code").click();
  await parent.getByRole("textbox", { name: /^Invite code/ }).fill(token);
  await parent.getByRole("button", { name: "Accept & Link Child Account" }).click();
}

/** Puts one learner on a new class's roll, which starts empty (Pre-Class Setup does this). */
export async function putOnRoll(teacher: Page, sessionId: string, learnerId: string) {
  const res = await apiSend(teacher, "patch", `/api/v1/sessions/${sessionId}`, { student_ids: [learnerId] });
  expect(res.ok(), "the teacher should be able to choose who is in the class").toBe(true);
}

/** Ink pixels on the class whiteboard, as this person's screen shows it. */
export function inkOn(page: Page): Promise<number> {
  return page.getByLabel("Class whiteboard").evaluate((node) => {
    const canvas = node as HTMLCanvasElement;
    if (!canvas.width || !canvas.height) return 0;
    const data = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    let painted = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]) painted += 1;
    return painted;
  });
}

/** Draws one pen line across the whiteboard and saves it. */
export async function drawAndSave(teacher: Page) {
  const board = teacher.getByLabel("Class whiteboard");
  await board.scrollIntoViewIfNeeded();
  const box = (await board.boundingBox())!;
  await teacher.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.3);
  await teacher.mouse.down();
  await teacher.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.6, { steps: 12 });
  await teacher.mouse.up();
  await teacher.getByRole("button", { name: "Save", exact: true }).click();
  await expect(teacher.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
}

/** Marks the learner attended and the teacher present on the Record screen, and saves. */
export async function saveClassRecord(teacher: Page, sessionId: string, notes: string) {
  await teacher.goto(`${routes.record}?session=${sessionId}`);
  const learner = teacher.locator(".list__i").filter({ hasText: env.studentDisplayName });
  await learner.getByRole("button", { name: "Attended", exact: true }).click();
  await teacher.locator(".list__i").filter({ hasText: "Lead Teacher" }).getByRole("button", { name: "Present" }).click();
  await teacher.getByRole("textbox", { name: /^Class Summary/ }).fill(notes);
  await teacher.getByRole("button", { name: "Save Class Record" }).click();
  await expect(teacher.getByText(/^Saved · Published to [1-9]\d* student feeds?$/)).toBeVisible();
}

/** Opens the shell bell and returns its popup. The popup re-renders on each inbox poll. */
export async function openBell(page: Page) {
  const bell = page.getByRole("button", { name: /unread$/ }).first();
  await expect(bell, "notices bell should be on this screen").toBeVisible();
  await bell.click();
  const pop = page.locator(".notice-pop");
  await expect(pop).toBeVisible();
  return pop;
}

/** Walks weekday slots inside the teacher's windows until one is free, then creates a 1-on-1. */
export async function createOneOnOne(teacher: Page, title: string) {
  await teacher.getByRole("button", { name: "+ New session" }).click();
  await expect(teacher.getByRole("heading", { name: "New session" })).toBeVisible();
  await teacher.getByRole("textbox", { name: "Title", exact: true }).fill(title);
  await teacher.getByRole("button", { name: "1-on-1 student" }).click();
  // The wrapping label's name also carries the selected option ("Student Pick a student…").
  await teacher.getByRole("combobox", { name: /^Student\b/ }).selectOption({ label: env.studentDisplayName });

  const day = teacher.getByLabel("Day of week");
  const days = (
    await day.locator("option").evaluateAll((nodes) =>
      nodes.map((n) => ({ value: (n as HTMLOptionElement).value, label: n.textContent || "" })),
    )
  ).filter((d) => WEEKDAYS.test(d.label));
  expect(days.length, "the compose form should list weekdays").toBeGreaterThan(0);

  const created = teacher.getByRole("link", { name: new RegExp(escapeRe(title)) });
  const refused = teacher.getByText(/That slot conflicts with another class\.|That time is outside the teacher's availability\./);
  for (const d of days) {
    for (const slot of SLOTS) {
      await day.selectOption(d.value);
      await teacher.getByLabel("15-min time slot (IST)").selectOption(slot);
      // Observe the screen's own POST, so a stale refusal from the last try is not misread.
      const posted = teacher.waitForResponse(
        (r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/v1/sessions",
      );
      await teacher.getByRole("button", { name: "Create session" }).click();
      const res = await posted;
      if (res.ok()) {
        await expect(created).toBeVisible();
        return;
      }
      expect([400, 409], `unexpected create refusal ${res.status()}`).toContain(res.status());
      await expect(refused).toBeVisible();
    }
  }
  throw new Error("No free slot in the teacher's availability two weeks ahead.");
}

/** The student asks a doubt through the screen; returns once it shows in their own list. */
export async function askDoubt(student: Page, body: string) {
  await student.goto("/app/student/doubt-student");
  await expect(student.getByRole("heading", { name: "Ask Your Teacher & Track Clarifications" })).toBeVisible();
  // The form opens by default; the toggle reads "+ Ask a Question" only when it is closed.
  const open = student.getByRole("button", { name: "+ Ask a Question" });
  if ((await open.count()) > 0) await open.click();
  await student.getByLabel("Your Question").fill(body);
  await student.getByRole("button", { name: "Send to Teacher Queue" }).click();
  await expect(student.getByText(body)).toBeVisible();
}

/**
 * A class in a new cohort with the owner as its teacher. Handoff chains start here: the demo
 * workspace's one teacher holds the faculty-admin grant, and that grant cannot pick a substitute.
 */
export async function ownerClass(owner: Page, title: string): Promise<string> {
  const made = await apiSend(owner, "post", "/api/v1/cohorts", { name: title });
  expect(made.ok(), "a new class should be accepted").toBe(true);
  const cohort = ((await made.json()) as { id: string }).id;
  for (let day = 3; day < 45; day += 1) {
    for (const slot of SLOTS) {
      const res = await apiSend(owner, "post", "/api/v1/sessions", {
        cohort_id: cohort,
        title,
        starts_at: `${istDay(day)}T${slot}:00+05:30`,
      });
      if (res.ok()) return ((await res.json()) as SessionJson).id;
      expect([400, 409], `unexpected refusal ${res.status()}`).toContain(res.status());
    }
  }
  throw new Error("No free slot for the owner's class.");
}

/** Opens the Handoff picker on one upcoming class and returns the substitute list. */
export async function openHandoff(page: Page, title: string) {
  await page.goto(routes.sessions);
  const row = page
    .locator("div")
    .filter({ has: page.getByRole("link", { name: title, exact: true }) })
    .filter({ has: page.getByRole("button", { name: "Handoff", exact: true }) })
    .last();
  await row.getByRole("button", { name: "Handoff", exact: true }).click();
  const picker = page.getByRole("combobox", { name: /^Substitute teacher/ });
  await expect(picker).toBeVisible();
  return picker;
}
