// Parent Friends tab (Friends MVP 5/N). Local / non-production Supabase only (guard.js refuses production).
// Needs NEXT_PUBLIC_SERVER_AUTH=true and NEXT_PUBLIC_STUDENT_FRIENDS_ENABLED=true at build time.
// Peer requests (a second child asking to be friends) are created through the student API by the e2e setup, not by this spec.
const { test, expect } = require("@playwright/test");
const { shot, setupFamily, assertLocalOnly } = require("./helpers");

const PARENT = { name: "Mrs Lim", email: "mrs.lim.friends.e2e@example.test", password: "Testpass1" };
const CHILD = { username: "friends_e2e", name: "Mei Lim", school: "E2E Primary" };

test.describe.configure({ mode: "serial" });

test("parent Friends tab: default OFF, consent, approvals toggle, name validation, read-only mailbox, OFF is immediate", async ({ page }) => {
  assertLocalOnly();
  await setupFamily(page, { parent: PARENT, child: CHILD });
  await page.getByRole("button", { name: "Friends", exact: true }).click();

  // Default OFF with explanation and consent step.
  await expect(page.getByText(/Friends for .*: OFF/)).toBeVisible();
  await expect(page.getByText(/no free text, no photos and no chat/i)).toBeVisible();
  const on = page.getByRole("button", { name: "Turn Friends ON" });
  await expect(on).toBeDisabled();
  await shot(page, "friends-parent-off");

  // Consent tick enables the button; ON.
  await page.getByLabel("I understand how Friends works").check();
  await expect(on).toBeEnabled();
  await on.click();
  await expect(page.getByText(/Friends for .*: ON/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Turn Friends OFF now" })).toBeVisible();

  // Approve-new-friends defaults ON; toggle off and on.
  const approve = page.getByLabel("Approve new friends");
  await expect(approve).toBeChecked();
  await approve.uncheck();
  await expect(approve).not.toBeChecked();
  await approve.check();
  await expect(approve).toBeChecked();

  // Bad friend name shows the server message; good name saves.
  await page.getByLabel("Friend name").fill("!");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByRole("status")).toContainText(/2-24 letters/i);
  await page.getByLabel("Friend name").fill("Star Mei");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByRole("status")).toContainText("Friend name saved.");

  // Waiting approvals + mailbox are read-only sections; no send controls.
  await expect(page.getByText(/Waiting approvals \(\d+\)/)).toBeVisible();
  await expect(page.getByText("Mailbox (read only)")).toBeVisible();
  await expect(page.getByRole("button", { name: /send/i })).toHaveCount(0);
  await shot(page, "friends-parent-on");

  // OFF is one tap, immediate.
  await page.getByRole("button", { name: "Turn Friends OFF now" }).click();
  await expect(page.getByText(/Friends for .*: OFF/)).toBeVisible();
});
