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
  await page.getByLabel("Early-access code").fill("opening-night");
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
  await page.getByLabel("Early-access code").fill("opening-night");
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
