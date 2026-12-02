import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

type State = { orderId: string; machines: { id: string; serialNo: string }[] };
const state = (): State => JSON.parse(readFileSync("tests/e2e/.state.json", "utf8"));

async function login(page: Page, username: string, secret: string, opts: { expectFail?: boolean } = {}) {
  await page.goto("/login");
  await page.fill("input[name=username]", username);
  await page.fill("input[name=secret]", secret);
  await page.click("button[type=submit]");
  if (!opts.expectFail) await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

test.describe.configure({ mode: "serial" });

test("username stays filled in after a wrong PIN", async ({ page }) => {
  await login(page, "ravi", "0000", { expectFail: true });
  await expect(page.locator("p[role=alert]")).toHaveText("Wrong username or password/PIN.");
  await expect(page.locator("input[name=username]")).toHaveValue("ravi");
  await page.fill("input[name=secret]", "4821");
  await page.click("button[type=submit]");
  await expect(page).toHaveURL(/\/floor$/);
});

test("shop-floor user sees machine in Fabrication, taps Move, stage shows Assembly", async ({ page }) => {
  const [m1] = state().machines;
  await login(page, "ravi", "4821");
  await expect(page).toHaveURL(/\/floor$/);
  await expect(page.getByText(m1.serialNo)).toBeVisible();
  await page.getByText(m1.serialNo).click();
  await expect(page.getByTestId("current-stage")).toHaveText("Fabrication");
  await page.getByRole("button", { name: /Move to Assembly/ }).click();
  await expect(page.getByTestId("current-stage")).toHaveText("Assembly");
  await expect(page.getByRole("button", { name: /Move to Testing\/QC/ })).toBeVisible();
});

test("double-tap on Move moves exactly one stage", async ({ page }) => {
  const [, m2] = state().machines;
  await login(page, "ravi", "4821");
  await page.goto(`/floor/machines/${m2.id}`);
  await expect(page.getByTestId("current-stage")).toHaveText("Fabrication");
  await page.getByRole("button", { name: /Move to Assembly/ }).dblclick();
  await expect(page.getByTestId("current-stage")).toHaveText("Assembly");
  await page.reload();
  await expect(page.getByTestId("current-stage")).toHaveText("Assembly");
  await expect(page.locator("ol li", { hasText: "Assembly" })).toHaveCount(1);
});

test("shop floor never sees order value", async ({ page }) => {
  const s = state();
  await login(page, "ravi", "4821");
  await expect(page).toHaveURL(/\/floor$/);
  await page.goto(`/orders/${s.orderId}`);
  await expect(page).toHaveURL(/\/floor$/);
  await page.goto(`/floor/machines/${s.machines[0].id}`);
  const html = await page.content();
  expect(html).not.toContain("750000");
  expect(html).not.toContain("750,000");
  expect(html).not.toContain("INR");
});

test("QR link opens the machine; unknown serial shows a clear message", async ({ page }) => {
  const [m1] = state().machines;
  await login(page, "ravi", "4821");
  await expect(page).toHaveURL(/\/floor$/);
  await page.goto(`/m/${m1.serialNo.toLowerCase()}`);
  await expect(page).toHaveURL(new RegExp(`/floor/machines/${m1.id}$`));
  await page.goto("/m/NOPE-0001");
  await expect(page.locator("p[role=alert]")).toContainText('No machine with serial "NOPE-0001"');
  await page.fill("input[name=serial]", m1.serialNo);
  await page.getByRole("button", { name: "Open" }).click();
  await expect(page).toHaveURL(new RegExp(`/floor/machines/${m1.id}$`));
});

test("store user can view a machine but has no Move button", async ({ page }) => {
  const [m1] = state().machines;
  await login(page, "sita", "1234");
  await expect(page).toHaveURL(/\/floor$/);
  await page.goto(`/floor/machines/${m1.id}`);
  await expect(page.getByTestId("current-stage")).toBeVisible();
  await expect(page.getByRole("button", { name: /Move to/ })).toHaveCount(0);
});

test("admin prints QR labels for an order", async ({ page }) => {
  const s = state();
  await login(page, "admin", "admin-password-1");
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto(`/orders/${s.orderId}/labels`);
  await expect(page.locator(".label")).toHaveCount(2);
  await expect(page.locator(".label svg").first()).toBeVisible();
});

test("after a move the phone says where the machine went", async ({ page }) => {
  const [m1] = state().machines;
  await login(page, "ravi", "4821");
  await page.goto(`/floor/machines/${m1.id}`);
  const stage = await page.getByTestId("current-stage").textContent();
  const button = page.getByRole("button", { name: /Move to/ });
  const target = ((await button.textContent()) ?? "").replace(/^Move to /, "").replace(/ →$/, "").trim();
  await button.click();
  await expect(page.getByRole("status")).toHaveText(`Moved to ${target}.`);
  expect(stage).not.toBe(target);
});

test("two phones: the second one is told the machine was already moved", async ({ browser }) => {
  const [, m2] = state().machines;
  const phoneA = await (await browser.newContext()).newPage();
  const phoneB = await (await browser.newContext()).newPage();
  for (const p of [phoneA, phoneB]) {
    await login(p, "ravi", "4821");
    await p.goto(`/floor/machines/${m2.id}`);
  }
  await phoneA.getByRole("button", { name: /Move to/ }).click();
  await expect(phoneA.getByRole("status")).toBeVisible();
  await phoneB.getByRole("button", { name: /Move to/ }).click();
  await expect(phoneB.locator("p[role=alert]")).toHaveText("This machine was already moved — showing the latest.");
  await expect(phoneB.getByTestId("current-stage")).toHaveText((await phoneA.getByTestId("current-stage").textContent())!);
});

test("admin can correct a stage, but only with a note", async ({ page }) => {
  const [m1] = state().machines;
  await login(page, "admin", "admin-password-1");
  await page.goto(`/floor/machines/${m1.id}`);
  const form = page.getByTestId("admin-stage-form");
  await form.locator("select[name=toStageId]").selectOption({ label: "Design" });
  await form.getByRole("button", { name: "Change stage" }).click();
  await expect(form.locator("p[role=alert]")).toHaveText("Write why you are skipping or going back.");
  await form.locator("input[name=note]").fill("Drawing revised by customer");
  await form.getByRole("button", { name: "Change stage" }).click();
  await expect(page.getByTestId("current-stage")).toHaveText("Design");
  await expect(page.getByText("“Drawing revised by customer”")).toBeVisible();
});

test("shop floor does not get the admin stage correction form", async ({ page }) => {
  const [m1] = state().machines;
  await login(page, "ravi", "4821");
  await page.goto(`/floor/machines/${m1.id}`);
  await expect(page.getByTestId("current-stage")).toBeVisible();
  await expect(page.getByTestId("admin-stage-form")).toHaveCount(0);
});

test("admin records a later advance, then cancels and reopens the order", async ({ page }) => {
  const s = state();
  await login(page, "admin", "admin-password-1");
  await page.goto(`/orders/${s.orderId}`);
  await page.getByText("Edit order").click();
  await page.fill("input[name=advanceReceived]", "2,00,000");
  await page.getByRole("button", { name: "Save" }).first().click();
  await expect(page.locator("dl")).toContainText("INR 200,000");
  await expect(page.locator("dl")).toContainText("INR 550,000");
  await page.getByText("Edit order").click();
  await page.getByRole("button", { name: "Cancel order" }).click();
  await expect(page.locator("p[role=alert]")).toHaveText("Give a reason.");
  await page.fill("input[name=reason]", "Customer withdrew");
  await page.getByRole("button", { name: "Cancel order" }).click();
  await expect(page.locator("h1 + .badge")).toHaveText("Cancelled");
  await page.getByText("Edit order").click();
  await page.fill("input[name=reason]", "Customer came back");
  await page.getByRole("button", { name: "Reopen order" }).click();
  await expect(page.locator("h1 + .badge")).toHaveText("Open");
});
