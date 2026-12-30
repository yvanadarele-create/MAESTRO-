import { expect, test, type Page } from "@playwright/test";

// Runs against a second server that has email, Google and the bot check switched on.
test.use({ baseURL: "http://localhost:3101" });

const password = "correct horse battery";
type Mail = { to: { email: string }[]; subject: string; textContent: string };
const mail = async (page: Page, to: string) => ((await (await page.request.get("http://127.0.0.1:4011/outbox")).json()) as Mail[]).filter((m) => m.to[0].email === to);
const codeIn = (m: Mail) => m.textContent.match(/\b\d{6}\b/)![0];
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };

/** Plays the part of Cloudflare's script, which the tests can't reach. */
async function cloudflare(page: Page, answer = "human") {
  await page.route("https://challenges.cloudflare.com/**", (r) => r.fulfill({
    contentType: "text/javascript",
    body: `window.turnstile = { render(el) { el.innerHTML = '<input type="hidden" name="cf-turnstile-response" value="${answer}">'; return "1"; }, remove() {}, reset() {} };`,
  }));
}
const ready = (page: Page) => expect(page.locator("[name=cf-turnstile-response]")).toHaveCount(1);

async function askForCode(page: Page, email: string) {
  await page.goto("/signup");
  await ready(page);
  await page.getByLabel("Work email").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByLabel("Code from the email")).toBeVisible();
}

test("sign-up emails a code, and only the right one works", async ({ page, browser }) => {
  await cloudflare(page);
  await askForCode(page, "leo@example.com");
  await shot(page, "signup-code");
  const first = codeIn((await mail(page, "leo@example.com"))[0]);
  const fill = async (code: string) => {
    await page.getByLabel("Code from the email").fill(code);
    await page.getByLabel("Your name").fill("Leo Park");
    await page.getByLabel("Company").fill("Park Build");
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Create account" }).click();
  };
  await fill(first === "000000" ? "000001" : "000000");
  await expect(page.getByRole("alert").filter({ hasText: "wrong or has expired" })).toBeVisible();
  await expect(page.getByLabel("Company")).toHaveValue("Park Build");

  await page.getByRole("button", { name: "Send a new code" }).click();
  await expect(page.getByText("Only the newest one works.")).toBeVisible();
  const sent = await mail(page, "leo@example.com");
  expect(sent).toHaveLength(2);
  if (codeIn(sent[1]) !== first) {
    await fill(first);
    await expect(page.getByRole("alert").filter({ hasText: "wrong or has expired" })).toBeVisible();
  }
  await fill(codeIn(sent[1]));
  await expect(page.getByRole("heading", { name: "What do you need, Leo?" })).toBeVisible();

  await test.step("an invitation is emailed", async () => {
    await page.goto("/app/settings");
    await page.getByLabel("Email", { exact: true }).fill("mia@example.com");
    await page.getByRole("button", { name: /invit/i }).click();
    await expect(page.getByText("We emailed the invitation to mia@example.com.")).toBeVisible();
    const link = (await mail(page, "mia@example.com"))[0].textContent.match(/http:\S+\/join\/\S+/)![0];
    const other = await (await browser.newContext()).newPage();
    await cloudflare(other);
    await other.goto(link);
    await expect(other.getByRole("button", { name: "Continue with Google" })).toBeVisible();
    await ready(other);
    await other.getByRole("button", { name: "Email me a code" }).click();
    await expect(other.getByLabel("Code from the email")).toBeVisible();
    await other.getByLabel("Code from the email").fill(codeIn((await mail(page, "mia@example.com"))[1]));
    await other.getByLabel("Your name").fill("Mia Cole");
    await other.getByLabel("Password").fill(password);
    await other.getByRole("button", { name: "Create account and join" }).click();
    await expect(other.getByRole("heading", { name: "What do you need, Mia?" })).toBeVisible();
  });
});

test("a code stops working after five wrong tries", async ({ page }) => {
  await cloudflare(page);
  await askForCode(page, "guess@example.com");
  const right = codeIn((await mail(page, "guess@example.com"))[0]);
  for (let i = 0; i < 6; i++) {
    await page.getByLabel("Code from the email").fill(i < 5 ? (right === "111111" ? "222222" : "111111") : right);
    await page.getByLabel("Your name").fill("G");
    await page.getByLabel("Company").fill("G");
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("button", { name: "Create account" })).toBeEnabled();
    await expect(page.getByRole("alert").filter({ hasText: "wrong or has expired" })).toBeVisible();
  }
  await expect(page).toHaveURL(/signup/);
});

test("an existing address is told by email, not on the page", async ({ page }) => {
  await cloudflare(page);
  await askForCode(page, "leo@example.com");
  expect((await mail(page, "leo@example.com")).at(-1)!.subject).toBe("You already have a MAESTRO account");
});

test("a failed email is reported", async ({ page }) => {
  await cloudflare(page);
  await page.goto("/signup");
  await ready(page);
  await page.getByLabel("Work email").fill("undeliverable@example.com");
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "couldn't send the email" })).toBeVisible();
});

test("a forgotten password is replaced through a link that works once", async ({ page, browser }) => {
  await cloudflare(page);
  const old = await (await browser.newContext()).newPage();
  await cloudflare(old);
  const signIn = async (p: Page, pass: string) => {
    await p.goto("/signin");
    await ready(p);
    await p.getByLabel("Email").fill("leo@example.com");
    await p.getByLabel("Password").fill(pass);
    await p.getByRole("button", { name: "Sign in" }).click();
  };
  await signIn(old, password);
  await expect(old).toHaveURL(/\/app/);

  await page.goto("/signin");
  await shot(page, "signin");
  await page.getByRole("link", { name: "Forgot your password?" }).click();
  // Without this wait, the email can land in the sign-in form that is about to disappear.
  await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
  await ready(page);
  await page.getByLabel("Email").fill("leo@example.com");
  await page.getByRole("button", { name: "Email me a link" }).click();
  await expect(page.getByText("If leo@example.com has an account")).toBeVisible();
  const link = (await mail(page, "leo@example.com")).at(-1)!.textContent.match(/http:\S+\/reset\/\S+/)![0];
  await page.goto(link);
  await page.getByLabel("New password").fill("a brand new password");
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByText("Your new password is saved.")).toBeVisible();
  await old.goto("/app");
  await expect(old).toHaveURL(/signin/);
  await signIn(page, password);
  await expect(page.getByRole("alert").filter({ hasText: "wrong" })).toBeVisible();
  await signIn(page, "a brand new password");
  await expect(page).toHaveURL(/\/app/);
  const again = await (await browser.newContext()).newPage();
  await again.goto(link);
  await again.getByLabel("New password").fill("another password here");
  await again.getByRole("button", { name: "Save new password" }).click();
  await expect(again.getByRole("alert").filter({ hasText: "expired or was already used" })).toBeVisible();
});

test("bots are refused", async ({ page }) => {
  await cloudflare(page, "robot");
  await page.goto("/signin");
  await ready(page);
  await page.getByLabel("Email").fill("leo@example.com");
  await page.getByLabel("Password").fill("a brand new password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "security check" })).toBeVisible();
});

test("Google sign-in goes to Google with the right return address", async ({ page }) => {
  let asked: URL | undefined;
  await cloudflare(page);
  await page.route("https://accounts.google.com/**", (r) => { asked = new URL(r.request().url()); return r.fulfill({ body: "Google" }); });
  await page.goto("/signin");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect.poll(() => asked?.searchParams.get("redirect_uri")).toBe("http://localhost:3101/api/auth/callback/google");
  expect(asked!.searchParams.get("scope")!.split(" ").sort()).toEqual(["email", "openid", "profile"]);
  await page.goto("/api/auth/callback/google?code=forged&state=forged");
  await expect(page).toHaveURL(/\/signin\?error=/);
  await expect(page.getByRole("alert").filter({ hasText: "Google sign-in didn't work" })).toBeVisible();
});

test("files from Google Drive are brought in, kept up to date and removed", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (m) => { if (/Content Security Policy/i.test(m.text())) problems.push(m.text()); });
  await cloudflare(page);
  await page.goto("/signin");
  await ready(page);
  await page.getByLabel("Email").fill("leo@example.com");
  await page.getByLabel("Password").fill("a brand new password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/app/);

  // Google's sign-in page: answers with whatever code the test wants.
  let code = "code=unticked", asked = new URL("http://x");
  await page.route("https://accounts.google.com/**", (r) => {
    asked = new URL(r.request().url());
    return r.fulfill({ status: 302, headers: { location: `${asked.searchParams.get("redirect_uri")}?state=${asked.searchParams.get("state")}&${code}` } });
  });
  // Google's file window: picks both files at once.
  await page.route("https://apis.google.com/js/api.js", (r) => r.fulfill({ contentType: "text/javascript", body: `
    const chain = () => new Proxy(function () {}, { get: (_, k) => k === "build" ? () => ({ setVisible: () => window.answer({ action: "picked", docs: [{ id: "site-notes-1", name: "Site notes.txt" }, { id: "video-1", name: "Tour.mp4" }] }) }) : (...a) => { (window.said ??= {})[k] = a[0]; if (k === "setCallback") window.answer = a[0]; return window.builder; }, construct: () => window.builder });
    window.builder = chain();
    window.gapi = { load: (_, o) => { window.google = { picker: { DocsView: chain(), PickerBuilder: chain(), ViewId: {}, DocsViewMode: {}, Feature: {}, Action: { PICKED: "picked", CANCEL: "cancel" } } }; o.callback(); } };` }));

  await page.getByRole("link", { name: "Connections" }).click();
  await expect(page.getByRole("link", { name: /Google Drive.*Connect/ })).toBeVisible();
  await shot(page, "connections-drive");
  await page.getByRole("link", { name: /Google Drive/ }).click();
  await shot(page, "drive-start");
  await page.getByRole("button", { name: "Connect Google Drive" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "access wasn't allowed" })).toBeVisible();
  expect(asked.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/drive.file");
  await page.goto("/api/connections/google/callback?code=good&state=forged");
  await expect(page.getByRole("button", { name: "Connect Google Drive" })).toBeVisible();

  code = "code=good";
  await page.getByRole("button", { name: "Connect Google Drive" }).click();
  await expect(page.getByText("Connected as leo.drive@example.com")).toBeVisible();
  await page.getByLabel("Visible to").selectOption("private");
  await page.getByRole("button", { name: "Choose files" }).click();
  const uploads = page.locator(".uploads li");
  await expect(uploads.filter({ hasText: "Site notes.txt" })).toContainText("Ready");
  await expect(uploads.filter({ hasText: "Tour.mp4" })).toContainText("isn't supported");
  expect(await page.evaluate(() => ["setOAuthToken", "setDeveloperKey", "setAppId"].map((k) => (window as unknown as { said: Record<string, string> }).said[k]))).toEqual(["short", "test-google-key", "test"]);
  const file = page.getByRole("link", { name: "Site notes.txt" });
  await expect(file).toBeVisible();
  await expect(page.getByLabel("Who can see Site notes.txt")).toHaveValue("private");
  await shot(page, "drive-files");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await shot(page, "drive-phone");
  await page.setViewportSize({ width: 1280, height: 720 });

  const change = (data: object) => page.request.post("http://127.0.0.1:4011/drive-test", { data: { id: "site-notes-1", ...data } });
  const read = async () => (await page.request.get((await file.getAttribute("href"))!)).text();
  await page.getByRole("button", { name: "Check for changes" }).click();
  await expect(page.getByText("Nothing new to bring in.")).toBeVisible();
  await change({ md5Checksum: "a2", text: "The crane inspection moved to Friday." });
  await page.getByRole("button", { name: "Check for changes" }).click();
  await expect(page.getByText("1 file was updated.")).toBeVisible();
  expect(await read()).toContain("Friday");
  await change({ trashed: true });
  await page.getByRole("button", { name: "Check for changes" }).click();
  await expect(page.getByText("This file is in the trash in Drive. This is the last copy MAESTRO has.")).toBeVisible();
  expect(await read()).toContain("Friday");

  await page.getByRole("button", { name: "Disconnect Google Drive" }).click();
  await shot(page, "drive-disconnect");
  await page.getByRole("button", { name: "Disconnect and delete the file" }).click();
  await expect(page.getByRole("button", { name: "Connect Google Drive" })).toBeVisible();
  await expect(file).toHaveCount(0);
  expect((await (await page.request.get("http://127.0.0.1:4011/drive-test")).json()).revoked).toBe(1);
  expect(problems).toEqual([]);
});

test("an application is connected, used in a chat and disconnected", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (m) => { if (/Content Security Policy/i.test(m.text())) problems.push(m.text()); });
  await cloudflare(page);
  await page.goto("/signin");
  await ready(page);
  await page.getByLabel("Email").fill("leo@example.com");
  await page.getByLabel("Password").fill("a brand new password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/app/);
  const ask = async () => {
    await page.goto("/app");
    await page.getByRole("textbox").first().fill("What is overdue in ClickUp?");
    await page.keyboard.press("Enter");
  };
  await ask();
  await expect(page.getByText("ClickUp isn't connected.")).toBeVisible();

  await page.getByRole("link", { name: "Connections" }).click();
  await shot(page, "connections-apps");
  await page.getByRole("link", { name: /ClickUp.*Connect/ }).click();
  await expect(page.getByRole("heading", { name: "ClickUp", exact: true })).toBeVisible();
  await shot(page, "app-start");
  await page.getByRole("link", { name: "Connect ClickUp" }).click();
  await page.getByRole("link", { name: "Refuse" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "access wasn't allowed" })).toBeVisible();
  // A link from another site can neither start nor finish a connection.
  await page.goto("/api/connections/apps/clickup/start");
  await expect(page).toHaveURL(/\/app\/connections\/clickup$/);
  await page.goto("/api/connections/apps/callback?code=stolen&state=forged");
  await expect(page).toHaveURL(/\/app\/connections$/);

  await page.getByRole("link", { name: /ClickUp.*Connect/ }).click();
  await page.getByRole("link", { name: "Connect ClickUp" }).click();
  await page.getByRole("link", { name: "Allow" }).click();
  await expect(page.getByText("Search tasks")).toBeVisible();
  await expect(page.getByText(/delete_task|create_task/)).toHaveCount(0);
  await shot(page, "app-connected");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 720 });

  await ask();
  await expect(page.getByText("ClickUp says: Rosa's task: order the crane")).toBeVisible();
  await shot(page, "app-answer");

  await page.goto("/app/connections/clickup");
  await page.getByRole("button", { name: "Disconnect ClickUp" }).click();
  await page.getByRole("button", { name: "Disconnect", exact: true }).click();
  await expect(page.getByRole("link", { name: "Connect ClickUp" })).toBeVisible();
  expect(problems).toEqual([]);
});
