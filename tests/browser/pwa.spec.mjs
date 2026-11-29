import { devices, expect, test } from "@playwright/test";
import { checked, cleanupFixture, createFixture, save, squad } from "../functional/fixture.mjs";

const settingsSelector = 'summary[aria-label="Open settings"]';
const installLabel = { name: "Install app", exact: true };

async function signIn(page, fixture) {
  await page.getByLabel("Email").fill(fixture.email);
  await page.getByLabel("Password").fill(fixture.password);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/overview$/);
}

test("regular browser keeps dashboard navigation and cookie-based sign-in and sign-out", async ({ page }, testInfo) => {
  const fixture = await createFixture();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  try {
    checked(await save(fixture, squad(fixture.players)), "Save browser test squad");
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login$/);
    await signIn(page, fixture);

    await page.goto("/");
    await expect(page).toHaveURL(/\/dashboard\/overview$/);
    const manifest = page.locator('link[rel="manifest"]');
    await expect(manifest).toHaveCount(1);
    await expect(manifest).toHaveAttribute("href", "/manifest.webmanifest");

    const navigation = page.getByRole("navigation", { name: "Dashboard" });
    const documentStart = await page.evaluate(() => performance.timeOrigin);
    await navigation.getByRole("link", { name: "Squad", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(navigation.getByRole("link", { name: "Squad", exact: true }))
      .toHaveAttribute("aria-current", "page");
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentStart);

    await page.reload();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(navigation).toBeVisible();
    expect(await page.evaluate(() => matchMedia("(display-mode: standalone)").matches)).toBe(false);
    await page.evaluate(() => document.fonts.ready);
    for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
      await page.setViewportSize(viewport);
      await expect(navigation).toHaveCSS("padding-bottom", "0px");
      await expect(navigation).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath(`squad-browser-${viewport.width}.png`) });
    }

    await page.locator(settingsSelector).click();
    await expect(page.getByRole("button", installLabel)).toHaveCount(0);
    // A desktop browser can offer installation independently of the Settings row.
    expect(await page.evaluate(() => dispatchEvent(new Event("beforeinstallprompt", { cancelable: true })))).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("squad-settings-desktop-1440.png") });
    await page.getByRole("button", { name: "Log out", exact: true }).click();
    await expect(page).toHaveURL(new URL("/", page.url()).href);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login$/);
    expect(pageErrors).toEqual([]);
  } finally {
    await cleanupFixture(fixture);
  }
});

async function openInstallSettings(page) {
  await page.locator(settingsSelector).click();
  const settings = page.getByRole("region", { name: "Settings", exact: true });
  const button = settings.getByRole("region", { name: "App installation" }).getByRole("button", installLabel);
  await expect(button).toBeVisible();
  await expect(settings.getByRole("button").first()).toHaveAccessibleName(installLabel.name);
  return button;
}

async function offerAndroidPrompt(page, outcome) {
  return page.evaluate((outcome) => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    event.prompt = async () => {
      document.body.dataset.testInstallPrompt = outcome;
      if (outcome === "failed") throw new Error("The simulated prompt expired");
    };
    event.userChoice = Promise.resolve({ outcome });
    return !dispatchEvent(event);
  }, outcome);
}

test("mobile Settings show iPhone steps or the Android prompt and fallback", async ({ browser, page }, testInfo) => {
  test.slow();
  const fixture = await createFixture();
  const pageErrors = [];

  try {
    checked(await save(fixture, squad(fixture.players)), "Save install test squad");
    await page.goto("/login");
    await signIn(page, fixture);
    const storageState = await page.context().storageState();

    await test.step("iPhone instructions and standalone visibility", async () => {
      const context = await browser.newContext({
        ...devices["iPhone 13"],
        deviceScaleFactor: 1,
        viewport: { width: 390, height: 844 },
        storageState,
      });
      try {
        const iphone = await context.newPage();
        iphone.on("pageerror", (error) => pageErrors.push(error.message));
        await iphone.goto("/dashboard");
        const install = await openInstallSettings(iphone);
        await iphone.evaluate(() => document.fonts.ready);
        await iphone.screenshot({ path: testInfo.outputPath("squad-settings-iphone-390.png") });
        await install.click();

        const guide = iphone.getByRole("dialog", installLabel);
        await expect(guide.getByRole("heading", { name: "On iPhone or iPad" })).toBeVisible();
        const steps = guide.getByRole("listitem");
        await expect(steps).toHaveCount(4);
        await expect(steps.nth(2)).toHaveText("Scroll down and tap Add to Home Screen.");
        await expect(guide.getByText("Open as Web App", { exact: true })).toBeVisible();
        await expect(guide.locator("img")).not.toHaveJSProperty("naturalWidth", 0);
        await iphone.screenshot({ path: testInfo.outputPath("squad-install-iphone-390.png") });
        await guide.getByRole("button", { name: "Done" }).click();
        await iphone.setViewportSize({ width: 320, height: 320 });
        await install.click();
        await expect(guide.getByRole("heading", installLabel)).toBeFocused();
        expect(await guide.evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth)).toBe(true);
        await expect(guide).toHaveJSProperty("scrollTop", 0);
        await guide.getByRole("button", { name: "Done" }).click();
        await expect(guide).toBeHidden();
        await expect(install).toBeFocused();

        await iphone.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
        await iphone.reload();
        await iphone.locator(settingsSelector).click();
        await expect(iphone.getByRole("button", installLabel)).toHaveCount(0);
      } finally {
        await context.close();
      }
    });

    await test.step("Android prompt survives navigation, then falls back after dismissal or failure", async () => {
      const context = await browser.newContext({ ...devices["Pixel 7"], deviceScaleFactor: 1, storageState });
      try {
        const android = await context.newPage();
        android.on("pageerror", (error) => pageErrors.push(error.message));
        await android.goto("/dashboard/overview");
        await openInstallSettings(android);
        expect(await offerAndroidPrompt(android, "dismissed")).toBe(true);
        await android.getByRole("navigation", { name: "Dashboard" })
          .getByRole("link", { name: "Squad", exact: true }).click();
        await expect(android).toHaveURL(/\/dashboard$/);

        const install = await openInstallSettings(android);
        const guide = android.getByRole("dialog", installLabel);
        await install.click();
        await expect(android.locator("body")).toHaveAttribute("data-test-install-prompt", "dismissed");
        await expect(guide).toBeHidden();

        await install.click();
        await expect(guide.getByRole("heading", { name: "On Android" })).toBeVisible();
        await expect(guide.getByText("Add to Home screen", { exact: true })).toBeVisible();
        await android.evaluate(() => document.fonts.ready);
        await android.screenshot({ path: testInfo.outputPath("squad-install-android-412.png") });
        await android.keyboard.press("Escape");
        await expect(guide).toBeHidden();

        expect(await offerAndroidPrompt(android, "failed")).toBe(true);
        await install.click();
        await expect(guide).toBeVisible();
        await guide.getByRole("button", { name: "Done" }).click();

        expect(await offerAndroidPrompt(android, "accepted")).toBe(true);
        await install.click();
        await expect(android.locator("body")).toHaveAttribute("data-test-install-prompt", "accepted");
        await expect(guide).toBeHidden();
        await install.click();
        await expect(guide).toBeVisible();
        await expect(android.locator("body")).toHaveCSS("overflow", "hidden");
        await android.evaluate(() => dispatchEvent(new Event("appinstalled")));
        await expect(install).toHaveCount(0);
        await expect(android.locator("body")).not.toHaveCSS("overflow", "hidden");
        await expect(android.getByRole("button", { name: "Log out", exact: true })).toBeVisible();
      } finally {
        await context.close();
      }
    });

    expect(pageErrors).toEqual([]);
  } finally {
    await cleanupFixture(fixture);
  }
});
