# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: floor.spec.ts >> store user can view a machine but has no Move button
- Location: tests/e2e/floor.spec.ts:76:1

# Error details

```
Error: expect(locator).toHaveCount(expected) failed

Locator:  getByRole('button', { name: /Move to/ })
Expected: 0
Received: 1
Timeout:  5000ms

Call log:
  - Expect "toHaveCount" getByRole('button', { name: /Move to/ }) with timeout 5000ms
  - waiting for getByRole('button', { name: /Move to/ })
    14 × locator resolved to 1 element
       - unexpected value "1"

```

# Page snapshot

```yaml
- generic [active] [ref=f1e1]:
  - generic [ref=f1e2]:
    - banner [ref=f1e3]:
      - generic [ref=f1e4]: Shop floor
      - generic [ref=f1e5]: Sita
      - button "Log out" [ref=f1e7]
    - main [ref=f1e8]:
      - generic [ref=f1e9]:
        - link "← All machines" [ref=f1e10] [cursor=pointer]:
          - /url: /floor
        - generic [ref=f1e11]:
          - generic [ref=f1e12]: M200-0001
          - generic [ref=f1e13]: "Model: M-200 — Mixer 200"
          - generic [ref=f1e14]: "Customer: Anil Sharma · Order: ORD-2026-0001"
          - generic [ref=f1e15]: "Target: 15-Feb-27"
          - generic [ref=f1e16]:
            - text: "Stage:"
            - strong [ref=f1e17]: Fabrication
        - generic [ref=f1e18]:
          - generic [ref=f1e19]:
            - text: Note (optional)
            - textbox "Note (optional)" [ref=f1e20]
          - button "Move to Assembly →" [ref=f1e21]
        - generic [ref=f1e22]:
          - heading "Photos & files" [level=2] [ref=f1e23]
          - button "📷 Add photo or file" [ref=f1e25]
          - paragraph [ref=f1e26]: No files yet.
        - generic [ref=f1e27]:
          - heading "History" [level=2] [ref=f1e28]
          - list [ref=f1e29]:
            - listitem [ref=f1e30]:
              - strong [ref=f1e31]: Order confirmed
              - text: · 01-Dec-26 · Owner
  - alert [ref=f1e32]
```

# Test source

```ts
  1  | import { test, expect, type Page } from "@playwright/test";
  2  | import { readFileSync } from "node:fs";
  3  | 
  4  | type State = { orderId: string; machines: { id: string; serialNo: string }[] };
  5  | const state = (): State => JSON.parse(readFileSync("tests/e2e/.state.json", "utf8"));
  6  | 
  7  | async function login(page: Page, username: string, secret: string, opts: { expectFail?: boolean } = {}) {
  8  |   await page.goto("/login");
  9  |   await page.fill("input[name=username]", username);
  10 |   await page.fill("input[name=secret]", secret);
  11 |   await page.click("button[type=submit]");
  12 |   if (!opts.expectFail) await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  13 | }
  14 | 
  15 | test.describe.configure({ mode: "serial" });
  16 | 
  17 | test("username stays filled in after a wrong PIN", async ({ page }) => {
  18 |   await login(page, "ravi", "0000", { expectFail: true });
  19 |   await expect(page.locator("p[role=alert]")).toHaveText("Wrong username or password/PIN.");
  20 |   await expect(page.locator("input[name=username]")).toHaveValue("ravi");
  21 |   await page.fill("input[name=secret]", "4821");
  22 |   await page.click("button[type=submit]");
  23 |   await expect(page).toHaveURL(/\/floor$/);
  24 | });
  25 | 
  26 | test("shop-floor user sees machine in Fabrication, taps Move, stage shows Assembly", async ({ page }) => {
  27 |   const [m1] = state().machines;
  28 |   await login(page, "ravi", "4821");
  29 |   await expect(page).toHaveURL(/\/floor$/);
  30 |   await expect(page.getByText(m1.serialNo)).toBeVisible();
  31 |   await page.getByText(m1.serialNo).click();
  32 |   await expect(page.getByTestId("current-stage")).toHaveText("Fabrication");
  33 |   await page.getByRole("button", { name: /Move to Assembly/ }).click();
  34 |   await expect(page.getByTestId("current-stage")).toHaveText("Assembly");
  35 |   await expect(page.getByRole("button", { name: /Move to Testing\/QC/ })).toBeVisible();
  36 | });
  37 | 
  38 | test("double-tap on Move moves exactly one stage", async ({ page }) => {
  39 |   const [, m2] = state().machines;
  40 |   await login(page, "ravi", "4821");
  41 |   await page.goto(`/floor/machines/${m2.id}`);
  42 |   await expect(page.getByTestId("current-stage")).toHaveText("Fabrication");
  43 |   await page.getByRole("button", { name: /Move to Assembly/ }).dblclick();
  44 |   await expect(page.getByTestId("current-stage")).toHaveText("Assembly");
  45 |   await page.reload();
  46 |   await expect(page.getByTestId("current-stage")).toHaveText("Assembly");
  47 |   await expect(page.locator("ol li", { hasText: "Assembly" })).toHaveCount(1);
  48 | });
  49 | 
  50 | test("shop floor never sees order value", async ({ page }) => {
  51 |   const s = state();
  52 |   await login(page, "ravi", "4821");
  53 |   await expect(page).toHaveURL(/\/floor$/);
  54 |   await page.goto(`/orders/${s.orderId}`);
  55 |   await expect(page).toHaveURL(/\/floor$/);
  56 |   await page.goto(`/floor/machines/${s.machines[0].id}`);
  57 |   const html = await page.content();
  58 |   expect(html).not.toContain("750000");
  59 |   expect(html).not.toContain("750,000");
  60 |   expect(html).not.toContain("INR");
  61 | });
  62 | 
  63 | test("QR link opens the machine; unknown serial shows a clear message", async ({ page }) => {
  64 |   const [m1] = state().machines;
  65 |   await login(page, "ravi", "4821");
  66 |   await expect(page).toHaveURL(/\/floor$/);
  67 |   await page.goto(`/m/${m1.serialNo.toLowerCase()}`);
  68 |   await expect(page).toHaveURL(new RegExp(`/floor/machines/${m1.id}$`));
  69 |   await page.goto("/m/NOPE-0001");
  70 |   await expect(page.locator("p[role=alert]")).toContainText('No machine with serial "NOPE-0001"');
  71 |   await page.fill("input[name=serial]", m1.serialNo);
  72 |   await page.getByRole("button", { name: "Open" }).click();
  73 |   await expect(page).toHaveURL(new RegExp(`/floor/machines/${m1.id}$`));
  74 | });
  75 | 
  76 | test("store user can view a machine but has no Move button", async ({ page }) => {
  77 |   const [m1] = state().machines;
  78 |   await login(page, "sita", "1234");
  79 |   await expect(page).toHaveURL(/\/floor$/);
  80 |   await page.goto(`/floor/machines/${m1.id}`);
  81 |   await expect(page.getByTestId("current-stage")).toBeVisible();
> 82 |   await expect(page.getByRole("button", { name: /Move to/ })).toHaveCount(0);
     |                                                               ^ Error: expect(locator).toHaveCount(expected) failed
  83 | });
  84 | 
  85 | test("admin prints QR labels for an order", async ({ page }) => {
  86 |   const s = state();
  87 |   await login(page, "admin", "admin-password-1");
  88 |   await expect(page).toHaveURL(/\/dashboard$/);
  89 |   await page.goto(`/orders/${s.orderId}/labels`);
  90 |   await expect(page.locator(".label")).toHaveCount(2);
  91 |   await expect(page.locator(".label svg").first()).toBeVisible();
  92 | });
  93 | 
```