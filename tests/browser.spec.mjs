import { test, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";

const app = pathToFileURL("dist/Petition-OCR.html").href;
const blocked = new WeakMap();
test.beforeEach(async ({ page }) => {
  const failures = [];
  blocked.set(page, failures);
  page.on("request", (req) => {
    if (/^https?:/.test(req.url())) failures.push(req.url());
  });
  page.on("pageerror", (e) => failures.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") failures.push(msg.text().slice(0, 120));
  });
  page.on("dialog", (d) => d.accept());
  await page.goto(app);
});
test.afterEach(async ({ page }) => expect(blocked.get(page)).toEqual([]));
const click = (page, name) =>
  page.getByRole("button", { name, exact: true }).click();
async function download(page, name) {
  const p = page.waitForEvent("download");
  await page.getByRole("button", { name }).click();
  const d = await p;
  return readFile(await d.path(), "utf8");
}
test("offline OCR, correction, duplicate flags, redacted exports and restore", async ({
  page,
}) => {
  await click(page, "Try a sample sheet");
  await click(page, "Find grid");
  await click(page, "Read this page");
  const name = page.locator(".fields input").first();
  await expect(name).toHaveValue("Mira Finch", { timeout: 30000 });
  await expect(page.getByText(/Same name and address/)).toBeVisible();
  await name.fill("Corrected draft");
  await page.getByLabel("Signature mark").selectOption("Present");
  await click(page, "Reviewed");
  await expect(page.getByText("Line 2 of 8")).toBeVisible();
  const raw = await download(page, "Save project");
  const p = JSON.parse(raw).pages[0];
  expect(p.rows[0].raw[0]).toBe("Mira Finch");
  expect(p.rows[0].values[0]).toBe("Corrected draft");
  expect(p.rows[0].mark).toBe("Present");
  for (const title of [
    "Totals only",
    "Page and line checklist",
    "Private register",
  ]) {
    await click(page, "Export");
    const csv = await download(page, new RegExp(title));
    if (title.startsWith("Private")) expect(csv).toContain("Corrected draft");
    else
      expect(csv).not.toMatch(
        /Corrected draft|DEMO-07|Finch|Sample Lane|Sample sheet/i,
      );
  }
  await click(page, "Petition OCR");
  await page
    .locator('input[type="file"]')
    .nth(1)
    .setInputFiles({
      name: "copy.json",
      mimeType: "application/json",
      buffer: Buffer.from(raw),
    });
  await click(page, "Back to page");
  await expect(name).toHaveValue("Corrected draft");
  await expect(
    page
      .getByText("OCR 96 · Mira Finch", { exact: false })
      .or(page.getByText(/OCR \d+ · Mira Finch/)),
  ).toBeVisible();
});
test("user-defined grid, Spanish OCR, no page data in saved layouts", async ({
  page,
}) => {
  await click(page, "Try a sample sheet");
  await page.getByLabel("OCR language").selectOption("spa");
  await click(page, "Read this page");
  await expect(page.locator(".fields input").first()).toHaveValue(/Mira/i, {
    timeout: 30000,
  });
  await click(page, "Reset layout and readings");
  await click(page, "Irving · 10 rows");
  const layout = JSON.parse(await download(page, "Save layout"));
  expect(Object.keys(layout).sort()).toEqual([
    "bottom",
    "columns",
    "count",
    "left",
    "right",
    "top",
  ]);
  expect(layout.columns.filter((c) => !c.skip)).toHaveLength(4);
  await click(page, "Enter lines manually");
  await expect(
    page.getByRole("heading", { name: "Line 1 of 10", exact: true }),
  ).toBeVisible();
  await page.getByLabel("DOB or voter number present?").selectOption("Present");
  await click(page, "Check again");
  await click(page, "Blank");
  await click(page, "Line 1");
  await expect(page.getByLabel("DOB or voter number present?")).toHaveValue(
    "Present",
  );
});
test("duplex PDF pages stay separate, identical source detection", async ({
  page,
  browser,
}) => {
  const source = await browser.newPage();
  await source.setContent(
    "<style>section{break-after:page}</style><section>Sample front</section>Sample reverse",
  );
  const buffer = await source.pdf();
  await source.close();
  const insert = () =>
    page.locator("input[type=file]").first().setInputFiles({
      name: "practice.pdf",
      mimeType: "application/pdf",
      buffer,
    });
  await insert();
  await expect(page.locator(".paper img")).toBeVisible({ timeout: 12000 });
  await click(page, "Sheet register");
  await click(page, "Identify even PDF pages as backs");
  await expect(page.getByText("Reference", { exact: true })).toBeVisible();
  await click(page, "Back to page");
  await click(page, "Enter lines manually");
  await insert();
  await click(page, "Sheet register");
  await expect(page.getByText(/Identical source page/).first()).toBeVisible();
  const { pages } = JSON.parse(await download(page, "Save project"));
  expect(pages.length).toBe(4);
  expect(pages[1].reference).toBe(true);
  expect(pages[0].rows.length).toBe(10);
});
test("phone layout and invalid project error", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .locator("input[type=file]")
    .nth(1)
    .setInputFiles({
      name: "bad.json",
      mimeType: "application/json",
      buffer: Buffer.from("{}"),
    });
  await expect(page.getByRole("alert")).toBeVisible();
  await click(page, "Try a sample sheet");
  for (const btn of [
    "Irving · 10 rows",
    "Enter lines manually",
    "Sheet register",
  ]) {
    await click(page, btn);
    expect(
      await page.evaluate(() => document.body.scrollWidth),
    ).toBeLessThanOrEqual(390);
  }
});
test("a second reading preserves machine output and reopens review", async ({
  page,
}) => {
  await click(page, "Try a sample sheet");
  await click(page, "Enter lines manually");
  await page.locator(".fields input").first().fill("First");
  await click(page, "Second reading");
  const modal = page.getByRole("dialog");
  await expect(modal.locator("input").first()).toHaveValue("");
  await modal.locator("input").first().fill("Second");
  await click(page, "Compare readings");
  await expect(modal.getByText(/Current entry · First/)).toBeVisible();
  await click(page, "Apply second reading");
  await expect(page.locator(".transcribe > .fields input").first()).toHaveValue(
    "Second",
  );
  const project = JSON.parse(await download(page, "Save project"));
  expect(project.pages[0].rows[0].raw[0]).toBe("");
  expect(project.pages[0].rows[0].status).toBe("Pending");
});
for (const earlier of [false, true]) {
  test(
    "ten-row preset reads only enabled cells on the " +
      (earlier ? "earlier" : "current") +
      " Irving grid",
    async ({ page }) => {
      const url = await page.evaluate((earlier) => {
        const doc = document.createElement("canvas");
        doc.width = 2048;
        doc.height = earlier ? 1250 : 1243;
        const ctx = doc.getContext("2d");
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, doc.width, doc.height);
        ctx.fillStyle = "#151515";
        ctx.font = "22px Arial, sans-serif";
        const edges = earlier
          ? [96, 237, 560, 913, 1362, 1513, 1676, 1946]
          : [73, 220, 550, 914, 1376, 1531, 1698, 1974];
        const step = earlier ? 52.3 : 56.85;
        for (let i = 0; i < 10; i++) {
          const top = (earlier ? 380 : 319.5) + i * step;
          const entry = [
            "02/12/26",
            "X",
            "Mira Example",
            110 + i + " Sample Lane",
            "IRVING, TX",
            "75000",
            "HIDDEN",
          ];
          entry.forEach((text, k) => {
            ctx.strokeRect(edges[k], top, edges[k + 1] - edges[k], step);
            if (i !== 4 || k === 4) ctx.fillText(text, edges[k] + 12, top + 34);
          });
        }
        return doc.toDataURL("image/png");
      }, earlier);
      await page
        .locator("input[type=file]")
        .first()
        .setInputFiles({
          name: "fictional.png",
          mimeType: "image/png",
          buffer: Buffer.from(url.split(",")[1], "base64"),
        });
      await click(page, "Irving · 10 rows");
      await click(page, "Read this page");
      await expect(
        page.getByRole("heading", { name: "Line 1 of 10", exact: true }),
      ).toBeVisible({ timeout: 30000 });
      const { rows, layout } = JSON.parse(await download(page, "Save project"))
        .pages[0];
      expect(layout.top).toBeCloseTo(earlier ? 380 / 1250 : 319.5 / 1243, 5);
      expect(layout.bottom).toBeCloseTo(earlier ? 903 / 1250 : 888 / 1243, 5);
      for (const [i, row] of rows.entries()) {
        expect(row.status).toBe("Pending");
        for (const k of [1, 4, 6]) expect(row.raw[k]).toBe("");
        if (i === 4) expect(row.raw.join("")).toBe("");
        else {
          expect(row.raw[2]).toContain("Mira");
          expect(row.raw[3]).toContain(String(110 + i));
        }
      }
    },
  );
}
