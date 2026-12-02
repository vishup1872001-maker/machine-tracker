import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

type State = { machines: { id: string; serialNo: string }[]; channelId: string; frameId: string };
const state = (): State => JSON.parse(readFileSync("tests/e2e/.state.json", "utf8"));

async function login(page: Page, username: string, secret: string) {
  await page.goto("/login");
  await page.fill("input[name=username]", username);
  await page.fill("input[name=secret]", secret);
  await page.click("button[type=submit]");
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

test.describe.configure({ mode: "serial" });

test.describe("office (desktop)", () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

  test("admin makes the M-200 parts list, previews and releases it", async ({ page }) => {
    await login(page, "admin", "admin-password-1");
    await page.goto("/models");
    await page.getByRole("link", { name: "M-200" }).click();
    await page.getByRole("button", { name: "New draft" }).click();
    await expect(page.getByRole("heading", { name: /M-200 — v1/ })).toBeVisible();
    const add = page.getByTestId("add-line");
    await add.locator("select[name=materialId]").selectOption({ label: "CAB-4C — Control cable 4-core (m)" });
    await add.locator("input[name=qty]").fill("12.5");
    await add.getByRole("button", { name: "Add" }).click();
    await expect(page.getByTestId("bom-lines")).toContainText("CAB-4C");
    await add.locator("select[name=materialId]").selectOption({ label: "BF-200 — Base frame BF-200 (pcs)" });
    await add.locator("input[name=qty]").fill("1");
    await add.getByRole("button", { name: "Add" }).click();
    await expect(page.getByTestId("bom-lines")).toContainText("BF-200");
    await page.getByRole("link", { name: "Preview release" }).click();
    await expect(page.getByTestId("switching")).toContainText("2");
    await expect(page.getByTestId("added")).toContainText("BF-200");
    await page.getByRole("button", { name: "Release v1" }).click();
    await expect(page.getByTestId("bom-panel")).toContainText("v1");
    await expect(page.getByTestId("bom-panel")).toContainText("Current");
  });
});

test("shop floor sees needed vs issued on a machine", async ({ page }) => {
  const [m1] = state().machines;
  await login(page, "ravi", "4821");
  await page.goto(`/floor/machines/${m1.id}`);
  const t = page.getByTestId("parts-issued");
  await expect(t).toContainText("BF-200");
  await expect(t.locator("tr", { hasText: "BF-200" })).toContainText("1 pcs");
});

test("store: a frame build is refused while steel is short, then starts, then 1 frame goes to a machine", async ({ page }) => {
  const s = state();
  const [m1] = s.machines;
  await login(page, "sita", "1234");
  await page.goto("/b/BF-200");
  const start = page.getByTestId("start-build");
  await start.locator("input[name=qty]").fill("2");
  await start.locator("select[name=personId]").selectOption({ label: "Suresh (Fabrication)" });
  await start.getByRole("button", { name: "Start build" }).click();
  await expect(start.locator("p[role=alert]")).toContainText("CH-100");
  await expect(start.locator("p[role=alert]")).toContainText("need 28 m, have 0 m");

  await page.goto(`/floor/stock/${s.channelId}`);
  await page.getByRole("button", { name: "Receive" }).click();
  const rec = page.getByTestId("receive-form");
  await rec.locator("input[name=qty]").fill("5");
  await rec.locator("select[name=unit]").selectOption("length");
  await rec.getByRole("button", { name: "Receive" }).click();
  await expect(page.getByRole("status")).toHaveText("Done: +30 m received.");

  await page.goto("/b/BF-200");
  await start.locator("input[name=qty]").fill("2");
  await start.locator("select[name=personId]").selectOption({ label: "Suresh (Fabrication)" });
  await start.getByRole("button", { name: "Start build" }).click();
  await page.waitForURL(/\/floor\/builds\//);
  await expect(page.getByRole("heading", { name: /B-0001/ })).toBeVisible();
  const fin = page.getByTestId("finish-build");
  await fin.locator("input[name=qty]").fill("1");
  await fin.locator("select[name=machineId]").selectOption({ label: `${m1.serialNo} — Anil Sharma` });
  await fin.locator("select[name=personId]").selectOption({ label: "Ramesh (Assembly)" });
  await fin.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("status")).toHaveText(`Done: 1 finished, issued to ${m1.serialNo}.`);
  await expect(page.getByTestId("build-progress")).toHaveText("1 of 2 finished");
});

test.describe("office buying (desktop)", () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

  test("buying page shows what to build and buy, with URGENT, and downloads as Excel", async ({ page }) => {
    await login(page, "admin", "admin-password-1");
    await page.goto("/planning");
    // the open build (B-0001) already covers the frames still needed, so nothing new to build
    await expect(page.getByTestId("build-rows")).toBeVisible();
    await expect(page.getByTestId("build-rows")).not.toContainText("BF-200");
    await expect(page.getByTestId("buy-rows")).toContainText("BRG-6205");
    await expect(page.getByTestId("buy-rows").locator("tr", { hasText: "BRG-6205" })).toContainText("URGENT");
    const x = await page.request.get("/api/planning/xlsx");
    expect(x.status()).toBe(200);
    expect(x.headers()["content-type"]).toContain("spreadsheetml");
  });
});
