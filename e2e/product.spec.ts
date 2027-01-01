import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const fixture = (name: string) => ({ name, mimeType: "", buffer: readFileSync(`tests/fixtures/${name}`) });
const password = "correct horse battery";
const shots = process.env.SHOTS;
const shot = async (page: Page, name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };

test("a company signs up, asks about its documents and works as a team", async ({ page, browser }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/status of (4|5)/.test(m.text())) problems.push(m.text()); });

  await test.step("anyone can create an account", async () => {
    await page.goto("/app");
    await expect(page).toHaveURL(/signin/);
    await page.goto("/signup");
    await page.getByLabel("Your name").fill("Rosa Diaz");
    await page.getByLabel("Company").fill("Northfield Builders");
    await page.getByLabel("Work email").fill("rosa@example.com");
    await expect(page.getByLabel(/code/i)).toHaveCount(0);
    await shot(page, "signup");
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("heading", { name: "What do you need, Rosa?" })).toBeVisible();
    await shot(page, "chat-empty");
  });

  await test.step("documents are read on upload", async () => {
    await page.getByRole("link", { name: "Add documents" }).click();
    await expect(page.getByRole("heading", { name: "Knowledge" })).toBeVisible();
    await page.locator("input[type=file]").setInputFiles([fixture("contract.pdf"), fixture("budget.xlsx"), { name: "broken.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 nothing") }, { name: "tool.exe", mimeType: "x", buffer: Buffer.from("MZ") }]);
    const uploads = page.locator(".uploads");
    await expect(uploads.locator("li").filter({ hasText: "contract.pdf" })).toContainText("Ready");
    await expect(uploads.locator("li").filter({ hasText: "broken.pdf" })).toContainText("damaged");
    await expect(uploads.locator("li").filter({ hasText: "tool.exe" })).toContainText("isn't supported");
    await expect(page.getByRole("link", { name: "budget.xlsx" })).toBeVisible();
    await page.getByRole("button", { name: "Delete broken.pdf" }).click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page.getByRole("link", { name: "broken.pdf" })).toHaveCount(0);
    await page.getByLabel("Who can see budget.xlsx").selectOption("admins");
    await expect(page.getByLabel("Who can see budget.xlsx")).toBeEnabled();
    await shot(page, "knowledge");
  });

  await test.step("a large file arrives in parts and downloads unchanged", async () => {
    const big = Buffer.concat([fixture("contract.pdf").buffer, Buffer.alloc(9_000_000, " ")]);
    const sizes: number[] = [];
    page.on("request", (r) => { if (r.url().includes("/documents/parts")) sizes.push(Number(r.headers()["content-length"] ?? 0)); });
    await page.locator("input[type=file]").setInputFiles({ name: "large.pdf", mimeType: "application/pdf", buffer: big });
    const link = page.getByRole("link", { name: "large.pdf" });
    await expect(link).toBeVisible({ timeout: 20_000 });
    expect(sizes.length).toBe(3);
    const copy = await page.request.get((await link.getAttribute("href"))!);
    expect(big.equals(await copy.body())).toBe(true);
    await page.getByRole("button", { name: "Delete large.pdf" }).click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(link).toHaveCount(0);
  });

  await test.step("an answer shows its source", async () => {
    await page.getByRole("link", { name: "New chat" }).click();
    await page.getByLabel("Message MAESTRO").fill("What are the payment terms with Smith Concrete?");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/app\/c\//);
    const cite = page.getByRole("button", { name: /^Source 1: contract.pdf, Page 1/ }).first();
    await cite.click();
    await expect(page.getByRole("complementary", { name: "Source 1" })).toContainText("Invoices are due within 30 days");
    await shot(page, "chat-source");
    const opened = await page.request.get((await page.getByRole("link", { name: "Open the file" }).getAttribute("href"))!);
    expect(opened.headers()["content-type"]).toBe("application/pdf");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("complementary", { name: "Source 1" })).toHaveCount(0);
    await page.reload();
    await expect(cite).toBeVisible();
  });

  await test.step("a follow-up with an attachment, then a report", async () => {
    await page.locator("input[type=file]").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("Meeting notes: the crane arrives Monday.") });
    await expect(page.locator(".box .chip")).toHaveText("notes.txt");
    await page.getByLabel("Message MAESTRO").fill("Write a report on the payment terms");
    await page.getByRole("button", { name: "Send" }).click();
    const file = page.getByRole("link", { name: "Payment terms summary.docx" });
    await expect(file).toBeVisible();
    await expect(page.locator(".said")).toHaveCount(2);
    const doc = await page.request.get((await file.getAttribute("href"))!);
    expect(doc.headers()["content-disposition"]).toContain("attachment");
    await shot(page, "chat-report");
  });

  await test.step("unsafe output is neutralised and Stop keeps the partial answer", async () => {
    await page.getByRole("link", { name: "New chat" }).click();
    await expect(page.getByRole("heading", { name: /What do you need/ })).toBeVisible();
    await page.getByLabel("Message MAESTRO").fill("hello");
    await page.keyboard.press("Enter");
    await expect(page.locator(".md")).toContainText("Hello.");
    await expect(page.getByRole("button", { name: "Send" })).toBeVisible();
    await expect(page.locator(".md img, .md .cite")).toHaveCount(0);
    await page.getByRole("link", { name: "New chat" }).click();
    await expect(page.getByRole("heading", { name: /What do you need/ })).toBeVisible();
    await page.getByLabel("Message MAESTRO").fill("Go slowly");
    await page.keyboard.press("Enter");
    await expect(page.locator(".md")).toContainText("One moment.");
    await page.getByRole("button", { name: "Stop" }).click();
    await expect(page).toHaveURL(/\/app\/c\//);
    await page.reload();
    await expect(page.locator(".md")).toContainText("One moment.");
  });

  await test.step("a failure is explained and the question can be asked again", async () => {
    await page.getByLabel("Message MAESTRO").fill("broken key");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("alert").filter({ hasText: "AI access" })).toBeVisible();
  });

  await test.step("a chat can be deleted", async () => {
    await page.getByRole("button", { name: "Delete this chat" }).click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page.getByRole("heading", { name: /What do you need/ })).toBeVisible();
    await expect(page.getByRole("link", { name: "Go slowly" })).toHaveCount(0);
  });

  let link = "";
  await test.step("a colleague is invited", async () => {
    await page.getByRole("link", { name: "Settings" }).click();
    await page.getByLabel("About the company").fill("We build schools in Texas.");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Saved.")).toBeVisible();
    await expect(page.getByLabel("About the company")).toHaveValue("We build schools in Texas.");
    await page.getByLabel("Email").fill("lee@example.com");
    await page.getByRole("button", { name: "Create invitation link" }).click();
    link = await page.getByLabel("Invitation link").inputValue();
    await shot(page, "settings");
  });

  const other = await browser.newContext();
  const lee = await other.newPage();
  await test.step("the colleague joins and sees only what is shared", async () => {
    await lee.goto(link);
    await lee.getByLabel("Your name").fill("Lee Park");
    await lee.getByLabel("Password").fill(password);
    await lee.getByRole("button", { name: "Create account and join" }).click();
    await lee.getByRole("link", { name: "Knowledge" }).click();
    await expect(lee.getByRole("link", { name: "contract.pdf" })).toBeVisible();
    await expect(lee.getByRole("link", { name: "budget.xlsx" })).toHaveCount(0);
    await expect(lee.getByRole("link", { name: "notes.txt" })).toHaveCount(0);
    await expect(lee.getByRole("button", { name: "Delete contract.pdf" })).toHaveCount(0);
    await lee.goto(page.url().replace(/settings$/, "settings"));
    await expect(lee.getByText("Owners and admins manage")).toBeVisible();
    await lee.goto(link);
    await expect(lee.getByText("This invitation no longer works")).toBeVisible();
  });

  await test.step("the log shows it, and removal takes effect at once", async () => {
    await page.getByRole("link", { name: "Activity" }).click();
    await expect(page.getByText("Lee Park joined the company")).toBeVisible();
    await expect(page.getByText("MAESTRO wrote a report for Rosa Diaz")).toBeVisible();
    await expect(page.getByText("notes.txt")).toHaveCount(0);
    await shot(page, "activity");
    await page.getByRole("link", { name: "Settings" }).click();
    await page.getByRole("button", { name: "Remove", exact: true }).click();
    await page.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(page.getByText("lee@example.com")).toHaveCount(0);
    await lee.goto("/app/knowledge");
    await expect(lee).toHaveURL(/welcome/);
  });

  await test.step("connections are shown as planned", async () => {
    await page.getByRole("link", { name: "Connections" }).click();
    await page.getByText("Procore", { exact: true }).click();
    await expect(page.getByText("Not available yet").filter({ visible: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /^connect$/i })).toHaveCount(0);
    await shot(page, "connections");
  });

  await test.step("signing out and in again", async () => {
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goto("/signin?next=https://evil.example");
    await page.getByLabel("Email").fill("rosa@example.com");
    await page.getByLabel("Password").fill("wrong password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("The email or password is wrong.")).toBeVisible();
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { name: /What do you need/ })).toBeVisible();
  });
  expect(problems).toEqual([]);
});

test("the server refuses strangers and other sites", async ({ request }) => {
  const body = { conversationId: null, text: "hi", fileIds: [] };
  expect((await request.post("/api/chat", { data: body, headers: { origin: "http://localhost:3100" } })).status()).toBe(401);
  expect((await request.post("/api/chat", { data: body, headers: { origin: "https://evil.example" } })).status()).toBe(403);
  expect((await request.post("/api/chat", { data: body })).status()).toBe(403);
  const part = "/api/documents/parts?upload=00000000-0000-4000-8000-000000000000&part=0";
  expect((await request.put(part, { data: "x", headers: { origin: "http://localhost:3100" } })).status()).toBe(401);
  expect((await request.put(part, { data: "x", headers: { origin: "https://evil.example" } })).status()).toBe(403);
  expect((await request.get("/api/documents/00000000-0000-4000-8000-000000000000")).status()).toBe(401);
  expect((await request.post("/api/auth/sign-up/email", { data: { email: "x@example.com", password, name: "x" } })).status()).toBe(404);
  expect(await (await request.get("/api/health")).json()).toEqual({ ok: true });
});

test("the website leads to sign-up and takes messages, on any screen", async ({ page }) => {
  await page.goto("/");
  for (const [name, width, height] of [["desktop", 1440, 900], ["tablet", 820, 1100], ["phone", 390, 844]] as const) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} scrolls sideways`).toBeLessThanOrEqual(0);
    await page.waitForTimeout(900);
    if (shots) await page.screenshot({ path: `${shots}/land-${name}.png`, fullPage: true });
  }
  await page.getByRole("link", { name: "Create your account" }).first().click();
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await page.goto("/");
  await page.getByLabel("Name").fill("Ana Cruz");
  await page.getByLabel("Work email").fill("ana@example.com");
  await page.getByLabel("Company").fill("Cruz Homes");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("We'll be in touch by email.")).toBeVisible();
});

test("light and dark follow the choice", async ({ page }) => {
  await page.goto("/");
  const ground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(await ground()).toBe("rgb(255, 255, 255)");
  await page.getByRole("button", { name: "Switch between light and dark" }).click();
  await expect.poll(ground).toBe("rgb(6, 10, 4)");
  await page.goto("/signin");
  expect(await ground()).toBe("rgb(6, 10, 4)");
  await page.getByRole("button", { name: "Switch between light and dark" }).click();
  await expect.poll(ground).toBe("rgb(255, 255, 255)");
});

test("the product works on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/signin");
  await page.getByLabel("Email").fill("rosa@example.com");
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByLabel("Message MAESTRO").fill("What are the payment terms?");
  await page.getByRole("button", { name: "Send" }).click();
  // The draft report also talks about payment terms, but the contract has to be the source.
  await page.getByRole("button", { name: /^Source 1: contract.pdf/ }).first().click();
  await expect(page.getByRole("complementary", { name: "Source 1" })).toBeInViewport();
  await shot(page, "phone-source");
  await page.getByRole("button", { name: "Close source" }).click();
  await page.getByRole("button", { name: "Open menu" }).click();
  await shot(page, "phone-menu");
  await page.getByRole("link", { name: "Knowledge" }).click();
  await expect(page.getByRole("heading", { name: "Knowledge" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Settings" })).toBeHidden();
  await shot(page, "phone-knowledge");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

/** Lets the real scene run on a test machine, which has no graphics card, with a clock that hides how slow that is. */
const drawable = () => {
  const ask = WebGL2RenderingContext.prototype.getParameter, frame = requestAnimationFrame.bind(window);
  let time = 0;
  WebGL2RenderingContext.prototype.getParameter = function (name) { return name === 0x9246 ? "A graphics card" : ask.call(this, name); };
  window.requestAnimationFrame = (run) => frame(() => run((time += 33)));
};

// Each of these once left a still picture on the website, or scenes that faded into each other.
for (const [name, options, real] of [
  ["Windows has its animations switched off", { reducedMotion: "reduce" }, true],
  ["there is no graphics card", {}, false],
  ["the graphics card gives up", {}, true],
] as const) test(`the 3D scene follows the scroll and never stands still when ${name}`, async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await browser.newPage({ ...options, viewport: { width: 800, height: 500 } });
  if (real) await page.addInitScript(drawable);
  await page.goto("/");
  if (real) await expect(page.locator(".story.ready")).toBeVisible({ timeout: 30_000 });
  if (name.endsWith("gives up")) await page.evaluate(() => document.querySelector("canvas")!.getContext("webgl2")!.getExtension("WEBGL_lose_context")!.loseContext());
  if (!name.startsWith("Windows")) await expect(page.locator(".story.filmed")).toBeVisible({ timeout: 30_000 });
  const look = () => page.screenshot({ clip: { x: 400, y: 80, width: 400, height: 400 } });
  await page.waitForTimeout(1500); // past the fade-in
  // At rest, then after each small scroll between the first two steps.
  for (let i = 0, before = await look(); i < 7; i++) {
    if (i > 2) await page.mouse.wheel(0, 100);
    await page.waitForTimeout(700);
    const after = await look();
    expect(after.equals(before)).toBe(false);
    before = after;
  }
  await page.close();
});
