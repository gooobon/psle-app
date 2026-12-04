// Student Friends + Mailbox E2E (issue #161): two students (A, B) of one parent. TEST SUPABASE PROJECT ONLY.
// Needs NEXT_PUBLIC_SERVER_AUTH=true NEXT_PUBLIC_CLEWQUEST_ENABLED=true NEXT_PUBLIC_STUDENT_FRIENDS_ENABLED=true (tools/e2e/run-local.sh sets them)
// and the friends migrations applied to the test project. Refuses to run against production (tests/e2e/guard.js).
const { test, expect } = require("@playwright/test");
const { dbGet, shot, assertLocalOnly, signUpParent, addChild, CHILD_CODE, pickPictures, openLogin } = require("./helpers");

const STAMP = Date.now().toString(36).slice(-6);
const PARENT = { name: "Mdm Lim", email: `friends-parent-${STAMP}@example.test`, password: "e2e-pass-" + STAMP };
const A = "Fra" + STAMP, B = "Frb" + STAMP;

async function ctxPage(browser) {
  const ctx = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport: { width: 390, height: 844 } });
  return { ctx, page: await ctx.newPage() };
}
async function studentLogin(page, username) {
  await page.goto("/"); await openLogin(page);
  await page.getByTestId("login-form").waitFor(); await page.getByTestId("login-role-student").click();
  await page.getByTestId("pic-username").fill(username); await pickPictures(page, CHILD_CODE); await page.getByTestId("pic-submit").click();
  const seen = await Promise.race([
    page.getByTestId("cq-builder").waitFor({ timeout: 30000 }).then(() => "builder"),
    page.getByTestId("cq-landing").waitFor({ timeout: 30000 }).then(() => "landing"),
  ]);
  if (seen === "builder") { await page.getByTestId("cq-save").click(); await page.getByTestId("cq-landing").waitFor({ timeout: 20000 }); }
}
const idOf = async (u) => (await dbGet("profiles?select=id&username=eq." + u))[0].id;

test("two students: add by Friend ID, parent approval, stickers, study card, report, frozen thread", async ({ browser }) => {
  assertLocalOnly(); test.setTimeout(10 * 60 * 1000);
  const p = await ctxPage(browser), a = await ctxPage(browser), b = await ctxPage(browser);

  // Parent + two children
  await signUpParent(p.page, PARENT);
  await addChild(p.page, { first: "Aria", username: A });
  await p.page.getByTestId("ready-another").click();
  await addChild(p.page, { first: "Ben", username: B });
  await p.page.getByTestId("ready-dashboard").click();
  const [idA, idB] = [await idOf(A), await idOf(B)];

  // 1. Friends is OFF by default: calm state, no add / send controls
  await studentLogin(a.page, A);
  await expect(a.page.getByTestId("cq-friends-btn")).toBeVisible();
  await a.page.getByTestId("cq-friends-btn").click();
  await expect(a.page.getByText("Ask your parent to turn on Friends")).toBeVisible();
  expect(await a.page.getByTestId("fr-add-input").count()).toBe(0); await shot(a.page, "fr-01-off");

  // 2. Parent opts both children in (API, parent session)
  for (const c of [idA, idB]) {
    const r = await p.page.request.put("/api/parent/friends/settings", { data: { child: c, enabled: true, confirmFriends: true, friendName: c === idA ? "Aria" : "Ben" } });
    expect(r.ok()).toBeTruthy();
  }

  // 3. A adds B by Friend ID
  await a.page.reload(); await a.page.getByTestId("cq-friends-btn").click();
  await expect(a.page.getByTestId("fr-friend-id")).toBeVisible(); await shot(a.page, "fr-02-on");
  await studentLogin(b.page, B); await b.page.getByTestId("cq-friends-btn").click();
  const bId = (await b.page.getByTestId("fr-friend-id").innerText()).trim();
  expect(bId).toMatch(/^CQ-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
  await a.page.getByTestId("fr-add-input").fill("CQ-ZZZZ-ZZZZ"); await a.page.getByTestId("fr-add-send").click(); // generic miss
  await expect(a.page.getByTestId("fr-error")).toBeVisible();
  await a.page.getByTestId("fr-add-input").fill(bId); await a.page.getByTestId("fr-add-send").click();
  await expect(a.page.getByTestId("fr-outgoing")).toBeVisible(); await shot(a.page, "fr-03-request-sent");

  // 4. B accepts -> waiting for parent
  await b.page.reload(); await b.page.getByTestId("cq-friends-btn").click();
  await expect(b.page.getByTestId("fr-incoming")).toBeVisible(); await shot(b.page, "fr-04-incoming");
  await b.page.getByTestId("fr-accept").click();
  await expect(b.page.getByTestId("fr-waiting")).toContainText("Waiting for your parent"); await shot(b.page, "fr-05-waiting-parent");

  // 5. Parent approves (API)
  const fr = (await dbGet(`student_friendships?select=id&user_low=in.(${idA},${idB})`))[0];
  const ap = await p.page.request.post("/api/parent/friends/act", { data: { child: idB, id: fr.id, action: "approve" } });
  expect(ap.ok()).toBeTruthy();

  // 6. A sends a sticker and a study card
  await a.page.reload(); await a.page.getByTestId("cq-friends-btn").click();
  await a.page.getByTestId("fr-tabs-mailbox").click();
  await a.page.getByTestId(`fr-thread-${fr.id}`).click();
  await a.page.getByTestId("send-sticker_star").click();
  await expect(a.page.getByTestId("sticker-sticker_star")).toBeVisible();
  await a.page.getByTestId("fr-picker-tabs-phrase").click(); await a.page.getByTestId("send-phrase_nice_work").click();
  await a.page.getByTestId("fr-picker-tabs-card").click(); await a.page.getByTestId("send-card_did_homework").click();
  await shot(a.page, "fr-06-sent"); // a card that is not earned today is refused by the server: its message is shown, nothing is stored
  expect(await a.page.locator("input[type='text'], textarea").count()).toBe(0); // no free text in the thread

  // 7. B sees the unread badge, opens the thread, reports a message -> thread frozen
  await b.page.reload();
  await expect(b.page.getByTestId("cq-friends-badge")).toBeVisible();
  await b.page.getByTestId("cq-friends-btn").click(); await b.page.getByTestId("fr-tabs-mailbox").click();
  await expect(b.page.getByTestId("fr-unread")).toBeVisible(); await shot(b.page, "fr-07-mailbox");
  await b.page.getByTestId(`fr-thread-${fr.id}`).click();
  await expect(b.page.getByTestId("fr-msg").first()).toBeVisible();
  await b.page.getByTestId("fr-msg-report").first().click(); await b.page.getByTestId("report-other").click();
  await expect(b.page.getByTestId("fr-locked")).toBeVisible(); await shot(b.page, "fr-08-frozen");

  // 8. A can no longer send: server message shown, controls disabled
  await a.page.getByTestId("fr-picker-tabs-phrase").click(); await a.page.getByTestId("send-phrase_you_can_do_it").click();
  await expect(a.page.getByTestId("fr-locked")).toContainText("cannot send"); await shot(a.page, "fr-09-frozen-sender");
  await expect(a.page.getByTestId("fr-picker")).toHaveCount(0);

  // 8b. Reopen the frozen thread as sender and reporter: locked, no picker, before any send
  for (const [who, tag] of [[a, "sender"], [b, "reporter"]]) {
    await who.page.reload();
    await who.page.getByTestId("cq-friends-btn").click(); await who.page.getByTestId("fr-tabs-mailbox").click();
    await who.page.getByTestId(`fr-thread-${fr.id}`).click();
    await expect(who.page.getByTestId("fr-locked")).toBeVisible();
    await expect(who.page.getByTestId("fr-picker")).toHaveCount(0);
    await shot(who.page, `fr-09b-frozen-reopen-${tag}`);
  }

  // 9. Unblock path: A blocks then unblocks B from the Friends tab
  await a.page.reload(); await a.page.getByTestId("cq-friends-btn").click();
  await a.page.getByTestId("fr-block").click(); await a.page.getByTestId("fr-block-confirm").click();
  await expect(a.page.getByTestId("fr-blocked")).toBeVisible();
  await a.page.getByTestId("fr-unblock").click();
  await expect(a.page.getByTestId("fr-blocked")).toHaveCount(0);

  // Hidden on solve screens: the Friends entry exists only on the landing / home, and never in the bottom nav
  await a.page.getByTestId("fr-back").click();
  await a.page.getByTestId("cq-today").click();
  expect(await a.page.getByTestId("cq-friends-btn").count()).toBe(0);
  await p.ctx.close(); await a.ctx.close(); await b.ctx.close();
});
