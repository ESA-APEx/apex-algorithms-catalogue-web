import { expect, type Page } from "@playwright/test";
import { test } from "./utils.ts";

const openService = async (page: Page, name: string) => {
    await expect(page.getByTestId("service-card").first()).toBeVisible();

    await page
      .getByRole("textbox", { name: /Search algorithms/i })
      .fill(name);

    const serviceCard = page.getByTestId("service-card").getByText(name).first();
    await expect(serviceCard).toBeVisible();
    await serviceCard.click();
};

test.describe("Service Details Test", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
  });

  test("Should open the details page", async ({ page }) => {
    await openService(page, "ESA worldcereal global crop type detector");
    await page.waitForURL("**/apps/worldcereal_crop_type");
    await expect(page.getByTestId("certification-badge")).toBeVisible();
  });

  test("Should show the correct links for an openEO service", async ({
    page,
  }) => {
    await openService(page, "Multi output gaussian process regression");

    await expect(
      page.getByRole("link").getByText("Open documentation"),
    ).toHaveAttribute("href", "https://open-eo.github.io/FuseTS/");
    await expect(
      page.getByRole("link").getByText("Show code repository"),
    ).toHaveAttribute(
      "href",
      "https://github.com/VITObelgium/openeo_algorithm_catalog",
    );
    const executeLink = page.getByRole("link", { name: "Execute service" });
    if (await executeLink.count()) {
      await expect(executeLink).toHaveAttribute(
        "href",
        "https://editor.openeo.org/?wizard=UDP&wizard~process=mogpr_s1s2&wizard~processUrl=https://raw.githubusercontent.com/VITObelgium/openeo_algorithm_catalog/refs/heads/main/mogpr_s1s2/openeo_udp/mogpr_s1s2.json&server=https://openeofed.dataspace.copernicus.eu",
      );
    } else {
      await expect(page.getByTestId("webapp-select").first()).toContainText(
        "Execute service",
      );
    }
  });

  test("Should show the correct links for an OGC API Process service", async ({
    page,
  }) => {
    await openService(page, "Burned Area Severity (BAS) analysis");

    await expect(
      page.getByRole("link").getByText("Open documentation"),
    ).toHaveAttribute(
      "href",
      "https://geohazards-tep.gitlab.io/gep-docs/services/burned-area-severity/service-specs/",
    );
    await expect(
      page.getByRole("link").getByText("Request access"),
    ).toHaveAttribute("href", "https://geohazards-tep.eu/#!web_store");

    const executeLink = page.getByRole("link", { name: "Execute service" });
    if (await executeLink.count()) {
      await expect(executeLink).toHaveAttribute(
        "href",
        "https://geohazards-tep.eu/geobrowser/?id=opt-bas-app",
      );
    } else {
      await expect(page.getByTestId("webapp-select").first()).toContainText(
        "Execute service",
      );
    }
  });

  test("Should show warning for restricted OGC API Process services", async ({
    page,
  }) => {
    await openService(page, "Burned Area Severity (BAS) analysis");

    const legacyWarning = page.getByTestId("service-access-warning");
    if (await legacyWarning.count()) {
      await expect(legacyWarning).toBeVisible();
    } else {
      await page.getByTestId("webapp-select").first().click();
      await expect(page.getByText(/requires a valid account/i).first()).toBeVisible();
    }
  });

  test("Should not show warning for openEO services", async ({ page }) => {
    await openService(page, "Multi output gaussian process regression");

    await expect(page.getByTestId("service-access-warning")).not.toBeVisible();

    const webAppTrigger = page.getByTestId("webapp-select").first();
    if (await webAppTrigger.count()) {
      await webAppTrigger.click();
      await expect(page.getByText(/requires a valid account/i)).not.toBeVisible();
    }
  });

  test("Should show benchmark status", async ({ page }) => {
    await openService(page, "Max NDVI Composite based on Sentinel-2 data");

    await expect(page.getByText("Benchmark status")).toBeVisible();

    const statusBadge = page.getByTestId("benchmark-status-sidenav");

    await expect(statusBadge).toBeVisible();

    const statusBadgeLabel = statusBadge.getByText("Healthy");

    await statusBadgeLabel.waitFor({ state: "visible", timeout: 50000 });
    await expect(statusBadgeLabel).toBeVisible({ timeout: 50000 });
  });

  test("Should truncate the lengthy description and display 'read more' to show complete text", async ({
    page,
  }) => {
    await openService(page, "Multi output gaussian process regression");

    const desc = page.getByTestId("collapsible-text");
    await expect(desc).toContainText("...");

    const readMoreButton = desc.getByRole("button");
    await readMoreButton.click();

    await expect(desc).not.toContainText("...");
    await expect(readMoreButton).not.toBeVisible();
  });

  test("Should display powered by logo in detail page", async ({ page }) => {
    await openService(page, "Multi output gaussian process regression");

    const poweredByLogo = page.getByTestId("powered-by");
    await expect(poweredByLogo).toBeVisible();

    await expect(poweredByLogo.getByText("Powered by")).toBeVisible();

    const logoImage = poweredByLogo.locator("img");
    await expect(logoImage).toBeVisible();
    await expect(logoImage).toHaveAttribute("alt");
    await expect(logoImage).toHaveAttribute("src");
  });

  test("Should display provided by logo in detail page", async ({ page }) => {
    await openService(page, "Multi output gaussian process regression");

    const providedByLogo = page.getByTestId("provided-by");
    await expect(providedByLogo).toBeVisible();

    await expect(providedByLogo.getByText("Provided by")).toBeVisible();

    const logoImage = providedByLogo.locator("img");
    await expect(logoImage).toBeVisible();
    await expect(logoImage).toHaveAttribute("alt");
    await expect(logoImage).toHaveAttribute("src");
  });

  test("Should have clickable logo links in detail page", async ({ page }) => {
    await openService(page, "Multi output gaussian process regression");

    const poweredByLink = page.getByTestId("powered-by").locator("a");
    await expect(poweredByLink).toHaveAttribute("href");
    await expect(poweredByLink).toHaveAttribute("target", "__blank");

    const providedByLink = page.getByTestId("provided-by").locator("a");
    await expect(providedByLink).toHaveAttribute("href");
    await expect(providedByLink).toHaveAttribute("target", "__blank");
  });
});

test.describe("Notebook Execution Test", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("http://localhost:4321/apps/parcel_delineation");
  });

  test("Should render execute notebook action", async ({ page }) => {
    const nativeSelect = page.locator("#notebook-select");
    if (await nativeSelect.count()) {
      await expect(nativeSelect).toBeVisible();
      const options = nativeSelect.locator("option");
      await expect(options.first()).toHaveText("Execute notebook");
      expect(await options.count()).toBeGreaterThanOrEqual(2);
    } else {
      const notebookTrigger = page
        .getByRole("combobox")
        .filter({ hasText: "Execute notebook" });
      await expect(notebookTrigger).toBeVisible();
      await notebookTrigger.click();
      await expect(page.getByRole("option").first()).toBeVisible();
    }
  });

  test("Should open notebook in new tab with correct URL when option is selected", async ({
    page,
    context,
  }) => {
    const nativeSelect = page.locator("#notebook-select");

    if (await nativeSelect.count()) {
      const options = nativeSelect.locator("option");
      const notebookOption = options.nth(1);
      const notebookUrl = await notebookOption.getAttribute("value");
      expect(notebookUrl).toBeTruthy();

      const pagePromise = context.waitForEvent("page");
      await nativeSelect.selectOption({ index: 1 });
      const newPage = await pagePromise;
      expect(newPage.url()).toContain("?fromURL=");
      expect(newPage.url()).toContain(encodeURIComponent(notebookUrl!));
      await newPage.close();
    } else {
      const notebookTrigger = page
        .getByRole("combobox")
        .filter({ hasText: "Execute notebook" });
      await notebookTrigger.click();

      const notebookOption = page.getByRole("option").first();
      await expect(notebookOption).toBeVisible();
      const pagePromise = context.waitForEvent("page");
      await notebookOption.click();
      const newPage = await pagePromise;
      expect(newPage.url()).toContain("?fromURL=");
      await newPage.close();
    }
  });

  test("Should open the BSI notebook using the configured JupyterLite base URL", async ({
    page,
    context,
  }) => {
    const jupyterLiteBaseUrl = process.env.JUPYTER_LITE_BASE_URL;
    expect(jupyterLiteBaseUrl, "JUPYTER_LITE_BASE_URL must be configured when building and testing").toBeTruthy();

    await page.goto("/apps/bsi");
    await expect(page.getByRole("heading", { name: "Bare Soil Index (BSI)", exact: true })).toBeVisible();

    await context.route("**/*", (route) => {
      if (route.request().isNavigationRequest()) {
        return route.fulfill({ contentType: "text/html", body: "" });
      }
      return route.continue();
    });

    const nativeSelect = page.locator("#notebook-select");
    if (await nativeSelect.count()) {
      await expect(nativeSelect).toBeVisible();
      const notebookOption = nativeSelect.locator("option").filter({ hasText: /BSI|Bare Soil/i });
      await expect(notebookOption).toHaveCount(1);

      const notebookUrl = await notebookOption.getAttribute("value");
      expect(notebookUrl).toBeTruthy();

      const popupPromise = page.waitForEvent("popup");
      await nativeSelect.selectOption(notebookUrl!);
      const notebookPage = await popupPromise;
      await expect(notebookPage).toHaveURL(
        `${jupyterLiteBaseUrl}?fromURL=${encodeURIComponent(notebookUrl!)}`,
      );
      await expect(nativeSelect).toHaveValue("");
      await notebookPage.close();
    } else {
      const notebookTrigger = page
        .getByRole("combobox")
        .filter({ hasText: "Execute notebook" });
      await notebookTrigger.click();

      const notebookOption = page
        .getByRole("option")
        .filter({ hasText: /BSI|Bare Soil/i });
      await expect(notebookOption).toHaveCount(1);

      const popupPromise = page.waitForEvent("popup");
      await notebookOption.click();
      const notebookPage = await popupPromise;
      await expect(notebookPage.url()).toContain("?fromURL=");
      await notebookPage.close();
    }
  });
});

test.describe("Detail page tabs", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
  });

  test("should display tabs", async ({ page }) => {
    await openService(page, "Max NDVI Composite based on Sentinel-2 data");

    await expect(page.locator('[role="tablist"]')).toBeVisible();

    await expect(
      page.getByRole("tab", { name: /execution information/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("tab", { name: /cost analysis/i }),
    ).toBeVisible();
  });

  test("should show generated Python openEO example for benchmarked service", async ({
    page,
  }) => {
    await openService(page, "Max NDVI Composite based on Sentinel-2 data");

    const examplePanel = page.getByTestId("openeo-python-example");
    await expect(examplePanel).toBeVisible();

    await examplePanel.getByText("Python openEO example").click();

    await expect(
      examplePanel.getByText(/auto-generated from UDP and benchmark scenario data/i),
    ).toBeVisible();

    const code = examplePanel.locator("code");
    await expect(code).toContainText("import openeo");
    await expect(code).toContainText("connection = openeo.connect(");
    await expect(code).toContainText('process_id="max_ndvi_composite"');
    await expect(code).toContainText(/out_format="(GTiff|GeoTIFF)"/);
  });

  test("Should show parameters in the details page for OpenEO service", async ({
    page,
  }) => {
    await openService(page, "ESA worldcereal global crop extent detector");

    const parametersTable = page.getByTestId("parameters-table");
    await expect(parametersTable).toBeVisible();

    const rows = parametersTable.locator("tr");
    await expect(rows).toHaveCount(10);

    // Check if the first row contains header information
    const headerCells = rows.first().locator("th");
    await expect(headerCells.nth(0)).toHaveText("Parameter");
    await expect(headerCells.nth(1)).toHaveText("Type");
    await expect(headerCells.nth(2)).toHaveText("Default");

    // Check if the content rows contain parameter information
    const contentCells = rows.nth(1).locator("td");
    await expect(contentCells.nth(0)).toContainText(
      "spatial_extent (required)",
    );
    await expect(contentCells.nth(1)).toHaveText("object/bounding-box");
    await expect(contentCells.nth(2)).toHaveText("");
  });

  // Skipped test due to no public OGC API Process service with parameters shown in the details page
  test.skip("Should show parameters in the details page for public OGC API Process service", async ({
    page,
  }) => {
    // Note: This test is working because the application url is patched for the test.
    // Adjusting reference to the application with public application url is necessary in the future.
    // (see scripts/setup-tests.mjs)
    await openService(page, "SAR-COIN - Coherence and Intensity Composite");

    const parametersTable = page.getByTestId("parameters-table");
    await expect(parametersTable).toBeVisible();

    const rows = parametersTable.locator("tr");
    await expect(rows).toHaveCount(3);

    // Check if the first row contains header information
    const headerCells = rows.first().locator("th");
    await expect(headerCells.nth(0)).toHaveText("Parameter");
    await expect(headerCells.nth(1)).toHaveText("Type");
    await expect(headerCells.nth(2)).toHaveText("Default");

    // Check if the content rows contain parameter information
    const contentCells = rows.nth(1).locator("td");
    await expect(contentCells.nth(0)).toContainText(
      "STAC item reference (required)",
    );
    await expect(contentCells.nth(1)).toHaveText("string");
    await expect(contentCells.nth(2)).toHaveText("");
  });

  test("Should not show parameters in the details page for protected OGC API Process service", async ({
    page,
  }) => {
    await openService(page, "Burned Area Severity (BAS) analysis");
    const parametersTable = page.getByTestId("parameters-table");
    await expect(parametersTable).not.toBeVisible();
  });

  test("Should show the service access label as public for OpenEO service", async ({
    page,
  }) => {
    await openService(page, "Multi output gaussian process regression");

    const accessLabel = page.getByTestId("service-access-label");
    await expect(accessLabel).toBeVisible();
    await expect(accessLabel).toHaveText("public");

    const executionLabel = page.getByTestId("execution-info-label");
    await expect(executionLabel.first()).toHaveText("Process ID");
    await expect(executionLabel.nth(1)).toHaveText("openEO Process");
    await expect(executionLabel.last()).toHaveText("openEO Backend");
  });

  test("Should show the service access label as protected for OGC API Process service", async ({
    page,
  }) => {
    await openService(page, "Burned Area Severity (BAS) analysis");

    const accessLabel = page.getByTestId("service-access-label");
    await expect(accessLabel).toBeVisible();
    await expect(accessLabel).toHaveText("protected");

    const executionLabel = page.getByTestId("execution-info-label");
    await expect(executionLabel.first()).toHaveText("OGC API Process");
    await expect(executionLabel.last()).toContainText(
      "CWL Definition protected",
    );
  });

  test("should switch to cost analysis tab and display benchmark data", async ({
    page,
  }) => {
    await openService(page, "Max NDVI Composite based on Sentinel-2 data");

    await page.getByRole("tab", { name: /cost analysis/i }).click();

    await expect(page.getByRole("tabpanel")).toBeVisible();

    await expect(page.getByText(/Based on .* benchmark runs/)).toBeVisible();
    await expect(page.getByText("Overview")).toBeVisible();

    await expect(
      page.getByText(/Average cost:.*platform credits \/ km²/).first(),
    ).toBeVisible();

    await expect(
      page.getByText(/Average benchmark duration:.*s/).first(),
    ).toBeVisible();
  });

  // Note: This test is skipped due to the lack of OpenEO service with multiple benchmark scenarios.
  test.skip("should display multiple scenarios section", async ({ page }) => {
    await openService(page, "Max NDVI Composite based on Sentinel-2 data");

    await page.getByRole("tab", { name: /cost analysis/i }).click();

    await expect(page.getByText("Overview")).toBeVisible();

    await expect(page.getByText(/Benchmark scenarios \(2\)/)).toBeVisible();

    await expect(page.getByTestId("benchmark-scenario-0")).toBeVisible();
    await expect(page.getByTestId("benchmark-scenario-1")).toBeVisible();
  });

  test("Should show the degressive license tab with exact prices", async ({
    page,
  }) => {
    await page.goto("/apps/sar_coin");

    const licenseTab = page.getByRole("tab", { name: "License" });
    await expect(licenseTab).toBeVisible();
    await licenseTab.click();

    const panel = page.getByRole("tabpanel", { name: "License" });
    await expect(panel).toBeVisible();
    const table = page.getByTestId("license-pricing-table");
    await expect(table).toContainText("0 – 1,000");
    await expect(table).toContainText("0.0004");
    await expect(table).toContainText("1,000 – 1,000,000");
    await expect(table).toContainText("0.12345");
  });

  test("Should not show the license tab without license data", async ({
    page,
  }) => {
    await page.goto("/apps/worldcereal_crop_type");
    await expect(page.getByRole("tab", { name: "License" })).toHaveCount(0);
  });
});
