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
