import { randomUUID } from "node:crypto";
import { devices, expect, test } from "@playwright/test";
import { checked, cleanupFixture, createFixture, save, squad } from "../functional/fixture.mjs";

const settingsSelector = 'summary[aria-label="Open settings"]';
const installLabel = { name: "Install app", exact: true };
const notificationsLabel = { name: "Notifications", exact: true };
const installGuideHref = "/dashboard/overview?install=1";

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
    await expect(page.locator('head link[rel="apple-touch-startup-image"][href="/branding/apple-startup/1179x2556.png"]'))
      .toBeAttached();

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
    const install = page.getByRole("button", installLabel);
    const notifications = page.getByRole("button", notificationsLabel);
    const hint = page.getByRole("tooltip", { name: "App can be installed on phone" });
    await expect(install).toBeDisabled();
    await expect(notifications).toHaveCount(0);
    expect(await page.evaluate(() => dispatchEvent(new Event("beforeinstallprompt", { cancelable: true })))).toBe(true);
    await expect(hint).toBeHidden();
    await install.hover();
    await expect(hint).toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath("squad-install-tooltip-desktop-1440.png") });
    await page.mouse.move(2, 2);
    await expect(hint).toBeHidden();
    await install.focus();
    await expect(hint).toBeVisible();
    await install.press("Enter");
    await expect(page.getByRole("dialog", installLabel)).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(install).toBeDisabled();
    await expect(notifications).toHaveCount(0);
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

test("phone Settings respect the Notifications flag alongside the iPhone or Android install flow", async ({ browser, page }, testInfo) => {
  test.slow();
  const pushEnabled = process.env.TEST_PUSH_NOTIFICATIONS_ENABLED === "true";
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
        expect(await iphone.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        const notifications = iphone.getByRole("button", notificationsLabel);
        const pushDialog = iphone.getByRole("dialog", notificationsLabel);
        if (pushEnabled) {
          const closeNotifications = pushDialog.getByRole("button", { name: "Close notifications" });
          await notifications.click();
          await expect(pushDialog).toContainText(
            "Install Pingisligan Fantasy to receive Gameweek reminders and competition notifications on your phone.",
          );
          await expect(iphone.locator("body")).toHaveCSS("overflow", "hidden");
          await expect(pushDialog).toBeInViewport({ ratio: 1 });
          await expect(closeNotifications).toBeFocused();
          await iphone.screenshot({ path: testInfo.outputPath("squad-notifications-dialog-iphone-390.png") });
          await closeNotifications.click();
          await expect(pushDialog).toBeHidden();
          await expect(notifications).toBeFocused();
          await expect(iphone.locator("body")).not.toHaveCSS("overflow", "hidden");

          await notifications.click();
          await iphone.touchscreen.tap(4, 422);
          await expect(pushDialog).toBeHidden();
          await expect(notifications).toBeFocused();

          await iphone.setViewportSize({ width: 320, height: 320 });
          await notifications.click();
          await expect(pushDialog).toBeInViewport({ ratio: 1 });
          await iphone.keyboard.press("Escape");
          await expect(pushDialog).toBeHidden();
          await iphone.setViewportSize({ width: 390, height: 844 });
        } else {
          await expect(notifications).toHaveCount(0);
        }
        await expect(install).toBeVisible();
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
        if (!pushEnabled) {
          await expect(notifications).toHaveCount(0);
          return;
        }
        await expect(notifications).toBeVisible();

        await iphone.setViewportSize({ width: 390, height: 844 });
        await iphone.addInitScript(() => Object.defineProperty(window, "isSecureContext", { value: false }));
        await iphone.reload();
        await iphone.locator(settingsSelector).click();
        await notifications.click();
        await expect(pushDialog).toContainText("Notifications require HTTPS.");
        await expect(pushDialog.getByRole("button", { name: "Enable on this device" })).toHaveCount(0);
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
        const notifications = android.getByRole("button", notificationsLabel);
        if (pushEnabled) await expect(notifications).toBeVisible();
        else await expect(notifications).toHaveCount(0);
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

    await test.step("iPad offers installation without the phone notification settings", async () => {
      const context = await browser.newContext({ ...devices["iPad (gen 7)"], storageState });
      try {
        const ipad = await context.newPage();
        await ipad.goto("/dashboard");
        const install = await openInstallSettings(ipad);
        await expect(install).toBeEnabled();
        await expect(ipad.getByRole("button", notificationsLabel)).toHaveCount(0);
      } finally {
        await context.close();
      }
    });

    expect(pageErrors).toEqual([]);
  } finally {
    await cleanupFixture(fixture);
  }
});

test("announcement links open the install guide on eligible phones", async ({ browser, page }, testInfo) => {
  test.slow();
  const fixture = await createFixture();
  const installId = randomUUID();
  const nextId = randomUUID();
  const contexts = [];
  const errors = [];
  const title = "Install Pingisligan Fantasy";
  const cta = { name: "Show me how", exact: true };
  const announcementLabel = { name: "Announcement", exact: true };
  const published = { published: true, publish_at: new Date().toISOString(), popup_enabled: true };

  async function openInboxAnnouncement(device) {
    await device.getByRole("button", { name: /^Open announcements/ }).click();
    const inbox = device.getByRole("dialog", { name: "Announcements", exact: true });
    await inbox.getByRole("button", { name: new RegExp(title) }).click();
    return inbox;
  }

  try {
    checked(await save(fixture, squad(fixture.players)), "Save install announcement reader squad");
    checked(await fixture.admin.from("announcements").insert([
      { ...published, id: installId, title, body: "Open the guide for your phone.", priority: "high", cta_label: cta.name, cta_url: installGuideHref },
      { ...published, id: nextId, title: "Another announcement", body: "This announcement follows the install guide.", priority: "normal", cta_label: null, cta_url: null },
    ]), "Publish test announcements");
    await page.goto("/login");
    await signIn(page, fixture);
    const storageState = await page.context().storageState();

    await test.step("desktop visits go to Overview without an install dialog", async () => {
      await page.goto(installGuideHref);
      await expect(page.getByRole("dialog", announcementLabel)).toBeVisible();
      await expect(page.getByRole("dialog", installLabel)).toHaveCount(0);
    });

    await test.step("iPhone follows the popup button, then can open the guide again from the inbox", async () => {
      const iphoneContext = await browser.newContext({
        ...devices["iPhone 13"],
        deviceScaleFactor: 1,
        viewport: { width: 390, height: 844 },
        storageState,
      });
      contexts.push(iphoneContext);
      const iphone = await iphoneContext.newPage();
      iphone.on("pageerror", (error) => errors.push(error.message));
      const popup = iphone.getByRole("dialog", announcementLabel);
      const guide = iphone.getByRole("dialog", installLabel);

      await iphone.goto("/dashboard");
      await expect(popup.getByRole("heading", { name: title, exact: true })).toBeVisible();
      await popup.getByRole("link", cta).click();
      await expect(guide.getByRole("heading", { name: "On iPhone or iPad" })).toBeVisible();
      await expect(popup).toBeHidden();
      await expect(iphone).toHaveURL(/\/dashboard\/overview$/);
      await iphone.evaluate(() => document.fonts.ready);
      await iphone.screenshot({ path: testInfo.outputPath("overview-install-from-announcement-iphone-390.png") });
      await guide.getByRole("button", { name: "Done" }).click();
      await expect(popup.getByRole("heading", { name: "Another announcement", exact: true })).toBeVisible();
      await popup.getByRole("button", { name: "Close announcement" }).click();
      await expect(popup).toBeHidden();

      const inbox = await openInboxAnnouncement(iphone);
      await inbox.getByRole("link", cta).click();
      await expect(guide).toBeVisible();
      await expect(inbox).toBeHidden();
      await guide.getByRole("button", { name: "Done" }).click();

      await iphone.goto("/dashboard/overview?source=manual&install=1#home");
      await expect(guide).toBeVisible();
      await expect(iphone).toHaveURL(/\/dashboard\/overview\?source=manual#home$/);
      await guide.getByRole("button", { name: "Done" }).click();
      await iphone.reload();
      await expect(iphone.getByRole("button", { name: /^Open announcements/ })).toBeVisible();
      await expect(guide).toBeHidden();

      await iphone.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
      await iphone.goto(installGuideHref);
      await expect(iphone.getByRole("button", { name: /^Open announcements/ })).toBeVisible();
      await expect(guide).toHaveCount(0);
    });

    await test.step("Android uses a fresh tap for the native prompt", async () => {
      const androidContext = await browser.newContext({ ...devices["Pixel 7"], deviceScaleFactor: 1, storageState });
      contexts.push(androidContext);
      const android = await androidContext.newPage();
      android.on("pageerror", (error) => errors.push(error.message));
      await android.goto("/dashboard/overview");
      const inbox = await openInboxAnnouncement(android);
      expect(await offerAndroidPrompt(android, "dismissed")).toBe(true);
      await inbox.getByRole("link", cta).click();

      const guide = android.getByRole("dialog", installLabel);
      await expect(guide.getByRole("heading", { name: "On Android" })).toBeVisible();
      await expect(inbox).toBeHidden();
      await expect(android.locator("body")).not.toHaveAttribute("data-test-install-prompt");
      const nativeInstall = guide.getByRole("button", installLabel);
      await expect(nativeInstall).toBeVisible();
      await android.evaluate(() => document.fonts.ready);
      await android.screenshot({ path: testInfo.outputPath("overview-install-from-announcement-android-412.png") });
      await nativeInstall.click();
      await expect(android.locator("body")).toHaveAttribute("data-test-install-prompt", "dismissed");
      await expect(nativeInstall).toHaveCount(0);
      await expect(guide.getByText("Add to Home screen", { exact: true })).toBeVisible();
    });

    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
    checked(await fixture.admin.from("announcements").delete().in("id", [installId, nextId]), "Remove install test announcements");
    await cleanupFixture(fixture);
  }
});
