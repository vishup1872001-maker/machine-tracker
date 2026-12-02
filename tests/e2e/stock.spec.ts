import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

type State = { orderId: string; machines: { id: string; serialNo: string }[]; cableId: string; bearingId: string };
const state = (): State => JSON.parse(readFileSync("tests/e2e/.state.json", "utf8"));

async function login(page: Page, username: string, secret: string) {
  await page.goto("/login");
  await page.fill("input[name=username]", username);
  await page.fill("input[name=secret]", secret);
  await page.click("button[type=submit]");
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

test.describe.configure({ mode: "serial" });

test("store scans a bin, sees stock in both units, issues 12.5 m taken by Ramesh", async ({ page }) => {
  const [m1] = state().machines;
  await login(page, "sita", "1234");
  await page.goto("/b/cab-4c");
  await expect(page.getByTestId("on-hand")).toHaveText("300 m (= 3 roll)");
  await page.getByRole("button", { name: "Issue" }).click();
  const form = page.getByTestId("issue-form");
  await form.locator("input[name=qty]").fill("12.5");
  await form.locator("select[name=machineId]").selectOption({ label: `${m1.serialNo} — Anil Sharma` });
  await form.locator("select[name=personId]").selectOption({ label: "Ramesh (Assembly)" });
  await form.getByRole("button", { name: "Issue" }).click();
  await expect(page.getByRole("status")).toHaveText(`Done: −12.5 m to ${m1.serialNo}, taken by Ramesh.`);
  await expect(page.getByTestId("on-hand")).toHaveText("287.5 m (= 2.875 roll)");
});

test("issuing without choosing who took it is refused", async ({ page }) => {
  const [m1] = state().machines;
  await login(page, "sita", "1234");
  await page.goto(`/floor/stock/${state().cableId}`);
  await page.getByRole("button", { name: "Issue" }).click();
  const form = page.getByTestId("issue-form");
  await form.locator("input[name=qty]").fill("1");
  await form.locator("select[name=machineId]").selectOption({ label: `${m1.serialNo} — Anil Sharma` });
  await form.getByRole("button", { name: "Issue" }).click();
  await expect(form.locator("p[role=alert]")).toHaveText("Choose who took it.");
  await expect(page.getByTestId("on-hand")).toHaveText("287.5 m (= 2.875 roll)");
});

test("store receives 1 roll in the purchase unit", async ({ page }) => {
  await login(page, "sita", "1234");
  await page.goto(`/floor/stock/${state().cableId}`);
  await page.getByRole("button", { name: "Receive" }).click();
  const form = page.getByTestId("receive-form");
  await form.locator("input[name=qty]").fill("1");
  await form.locator("select[name=unit]").selectOption("roll");
  await form.getByRole("button", { name: "Receive" }).click();
  await expect(page.getByRole("status")).toHaveText("Done: +100 m received.");
  await expect(page.getByTestId("on-hand")).toHaveText("387.5 m (= 3.875 roll)");
});

test("store counts the bin; a difference needs a reason", async ({ page }) => {
  await login(page, "sita", "1234");
  await page.goto(`/floor/stock/${state().cableId}`);
  await page.getByRole("button", { name: "Count" }).click();
  const form = page.getByTestId("count-form");
  await form.locator("input[name=counted]").fill("387");
  await form.getByRole("button", { name: "Save count" }).click();
  await expect(form.locator("p[role=alert]")).toHaveText("Say why the count is different.");
  await form.locator("input[name=reason]").fill("Offcut thrown away");
  await form.getByRole("button", { name: "Save count" }).click();
  await expect(page.getByRole("status")).toHaveText("Done: count saved (−0.5 m).");
  await expect(page.getByTestId("on-hand")).toHaveText("387 m (= 3.87 roll)");
});

test("shop floor sees the parts issued to a machine and cannot move stock", async ({ page }) => {
  const s = state();
  await login(page, "ravi", "4821");
  await page.goto(`/floor/machines/${s.machines[0].id}`);
  await expect(page.getByTestId("parts-issued")).toContainText("CAB-4C");
  await expect(page.getByTestId("parts-issued")).toContainText("12.5 m");
  await expect(page.getByTestId("parts-issued")).toContainText("Ramesh");
  await page.goto(`/floor/stock/${s.cableId}`);
  await expect(page.getByTestId("on-hand")).toBeVisible();
  await expect(page.getByRole("button", { name: "Issue" })).toHaveCount(0);
});

test.describe("office (desktop)", () => {
test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

test("admin filters history by person and reverses the issue", async ({ page }) => {
  await login(page, "admin", "admin-password-1");
  await page.goto(`/materials/${state().cableId}`);
  await page.locator("select[name=person]").selectOption({ label: "Ramesh" });
  await page.getByRole("button", { name: "Filter" }).click();
  const rows = page.locator("[data-testid=history] tbody tr");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("−12.5");
  await rows.first().locator("input[name=reason]").fill("Wrong machine");
  await rows.first().getByRole("button", { name: "Reverse" }).click();
  await expect(page.getByTestId("on-hand")).toHaveText("399.5 m (= 3.995 roll)");
});

test("admin sees low stock on the dashboard and in the materials list", async ({ page }) => {
  await login(page, "admin", "admin-password-1");
  await expect(page.getByTestId("low-stock")).toContainText("BRG-6205");
  await page.goto("/materials?low=1");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText("BRG-6205");
});

test("bin label sheet shows QR codes for materials", async ({ page }) => {
  await login(page, "admin", "admin-password-1");
  await page.goto("/materials/labels");
  // seed: BF-200, BRG-6205, CAB-4C, CH-100 (sorted by part no.)
  await expect(page.locator(".label")).toHaveCount(4);
  await expect(page.locator(".label").nth(1)).toContainText("BRG-6205");
});

test("admin imports a parts list: bad rows are listed, a good file imports", async ({ page }) => {
  await login(page, "admin", "admin-password-1");
  await page.goto("/materials/import");
  const tpl = await page.request.get("/api/import/template/materials");
  expect(tpl.status()).toBe(200);
  expect(tpl.headers()["content-type"]).toContain("spreadsheetml");
  await page.getByTestId("import-file").setInputFiles({ name: "bad.csv", mimeType: "text/csv", buffer: Buffer.from("part_no,name,stock_unit\nNEW-1,New part,pcs\nNEW-2,Bad unit,kgs\n") });
  await page.getByRole("button", { name: "Check file" }).click();
  await expect(page.getByTestId("import-report")).toContainText("3");
  await expect(page.getByTestId("import-report")).toContainText("Unknown unit");
  await page.getByTestId("import-file").setInputFiles({ name: "good.csv", mimeType: "text/csv", buffer: Buffer.from("part_no,name,stock_unit,opening_stock\nNEW-1,New part,pcs,5\nNEW-2,Grease,kg,2.5\n") });
  await page.getByRole("button", { name: "Check file" }).click();
  await expect(page.getByText("No problems found.")).toBeVisible();
  await page.getByRole("button", { name: "Import 2 rows" }).click();
  await expect(page.getByRole("status")).toHaveText("Imported: 2 new, 0 updated.");
  await page.goto("/materials?q=NEW-");
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await expect(page.locator("tbody tr", { hasText: "NEW-2" })).toContainText("2.5 kg");
});
});
