import { chain, expect, RUN_ID } from "../../src/chains";
import { apiGet, apiSend, askDoubt } from "../../src/chain-helpers";

/**
 * S06 — same-role, student (the teacher only answers, so there is something to accept).
 * An empty question is not sent. Two questions wait in the queue; once answered, the
 * student accepts one and dismisses the other, and both choices survive a reload.
 * A doubt that is still open cannot be accepted.
 * (comms.py doubts; services/doubts.py notice; DoubtStudentScreen.)
 */
chain("S06", async ({ asRole }) => {
  const first = `E2E S06 ${RUN_ID} a: why is the normal force smaller on a slope?`;
  const second = `E2E S06 ${RUN_ID} b: which formula gives the friction limit?`;

  const student = await asRole("student");
  await student.goto("/app/student/doubt-student");
  await expect(student.getByRole("heading", { name: "Ask Your Teacher & Track Clarifications" })).toBeVisible();
  let posts = 0;
  student.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname === "/api/v1/doubts") posts += 1;
  });
  await student.getByRole("button", { name: "Send to Teacher Queue" }).click();
  await expect(student.getByLabel("Your Question")).toBeFocused();
  expect(posts, "an empty question must not be sent").toBe(0);

  await askDoubt(student, first);
  await askDoubt(student, second);
  const card = (text: string) => student.locator(".card").filter({ has: student.locator(".t", { hasText: text }) });
  await expect(card(first)).toContainText("In Teacher Queue");
  await expect(card(first).getByRole("button", { name: "Accept Clarification" })).toHaveCount(0);

  const listed = (await (await apiGet(student, "/api/v1/doubts")).json()) as { id: string; body: string }[];
  const idOf = (text: string) => listed.find((d) => d.body.includes(text))!.id;
  const early = await apiSend(student, "post", `/api/v1/doubts/${idOf(first)}/notice`, { action: "accept" });
  expect(early.status(), "an open doubt cannot be accepted").toBe(400);

  const teacher = await asRole("teacher");
  for (const [text, answer] of [
    [first, `E2E S06 ${RUN_ID} answer a`],
    [second, `E2E S06 ${RUN_ID} answer b`],
  ]) {
    const res = await apiSend(teacher, "patch", `/api/v1/doubts/${idOf(text)}`, { status: "answered", answer });
    expect(res.ok(), "the teacher's answer should be accepted").toBe(true);
  }

  await student.reload();
  await expect(card(first)).toContainText(`E2E S06 ${RUN_ID} answer a`);
  await card(first).getByRole("button", { name: "Accept Clarification" }).click();
  await expect(card(first)).toContainText("Marked Helpful");
  await card(second).getByRole("button", { name: "Dismiss" }).click();
  await expect(card(second)).toContainText("Dismissed");

  await student.reload();
  await expect(card(first)).toContainText("Marked Helpful");
  await expect(card(second)).toContainText("Dismissed");
  for (const text of [first, second]) await expect(card(text).getByRole("button")).toHaveCount(0);
});
