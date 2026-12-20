import {
  test,
  expect,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import { istToday } from "../src/lib/format";

const headers = { "X-Requested-With": "BookMyBus" };
const api = "/api/v1";
const date = new Date(Date.parse(istToday()) + 86400000)
  .toISOString()
  .slice(0, 10);
const search = "/search?from=delhi&to=jaipur&date=" + date;

async function register(request: APIRequestContext) {
  const username = "test_" + crypto.randomUUID().slice(0, 8);
  const res = await request.post(api + "/auth/register", {
    headers,
    data: {
      username,
      email: username + "@example.com",
      name: "Test Rider",
      password: crypto.randomUUID(),
    },
  });
  expect(res.status()).toBe(201);
}
async function openSeats(page: Page) {
  await page.goto(search);
  await page.getByLabel("Bus type").selectOption("AC Seater");
  await page.getByRole("link", { name: "Choose seats" }).click();
  await expect(
    page.getByRole("heading", { name: "Choose seats" }),
  ).toBeVisible();
  return Number(new URL(page.url()).pathname.split("/").pop());
}
async function fits(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
}
test("guest selection survives registration and mobile checkout", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openSeats(page);
  await fits(page);
  const free = page.locator(".coach-grid button:enabled");
  await free.nth(4).click();
  await free.nth(5).click();
  await page.screenshot({ path: info.outputPath("seats.png"), fullPage: true });
  await page.getByRole("link", { name: "Sign in to continue" }).click();
  await page
    .getByRole("link", { name: "Create an account", exact: true })
    .click();
  const username = "test_" + crypto.randomUUID().slice(0, 8);
  await page.locator("#register-name").fill("Test Rider");
  await page.locator("#register-email").fill(username + "@example.com");
  await page.locator("#register-username").fill(username);
  await page.locator("#register-password").fill("Rider1" + crypto.randomUUID());
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.locator(".coach-grid .picked")).toHaveCount(2);
  await page.getByRole("button", { name: "Hold seats" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("timer")).toBeVisible();
  await page.getByLabel("Boarding point").selectOption({ index: 1 });
  await page.getByLabel("Drop-off point").selectOption({ index: 2 });
  await page.getByLabel("Lead passenger").fill("Sample Rider");
  await page.getByRole("button", { name: "Review booking" }).click();
  await expect(page.getByText("Sample Rider")).toBeVisible();
  await expect(page.getByText("₹1,598")).toBeVisible();
  await page.screenshot({
    path: info.outputPath("review.png"),
    fullPage: true,
  });
  await fits(page);
  await page.getByRole("button", { name: "Edit details" }).click();
  await expect(page.getByLabel("Lead passenger")).toHaveValue("Sample Rider");
  await page.getByRole("button", { name: "Review booking" }).click();
  await page.getByRole("button", { name: "Confirm demo booking" }).click();
  await expect(page.getByText("Demo booking confirmed")).toBeVisible();
  await page.screenshot({
    path: info.outputPath("receipt.png"),
    fullPage: true,
  });
  await fits(page);
  const href = await page
    .getByRole("link", { name: "Download ticket" })
    .getAttribute("href");
  const response = await page.request.get(href!);
  expect((await response.body()).subarray(0, 4).toString()).toBe("%PDF");
  await page.reload();
  await expect(page.getByText("Demo booking confirmed")).toBeVisible();
  await page.locator("main").getByText("My trips").click();
  await expect(page.getByText(/PNR BMB/)).toBeVisible();
  expect(
    (
      await page.request.post(href!.replace("/ticket", "/cancel"), { headers })
    ).ok(),
  ).toBeTruthy();
});

test("competing holds, release and countdown expiry", async ({
  page,
  request,
}, info) => {
  await register(page.request);
  await register(request);
  const trip_id = await openSeats(page);
  const seat = page.locator(".coach-grid button:enabled").first();
  const number = Number(await seat.innerText());
  await seat.click();
  const other = await request.post(api + "/holds", {
    headers,
    data: { trip_id, seats: [number] },
  });
  expect(other.status()).toBe(201);
  const id = (await other.json()).id;
  await page.getByRole("button", { name: "Hold seats" }).click();
  await expect(page.getByText(/Unavailable seats/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Hold seats" })).toBeDisabled();
  await page.screenshot({
    path: info.outputPath("conflict.png"),
    fullPage: true,
  });
  await request.post(api + "/holds/" + id + "/release", { headers });
  await page.getByRole("button", { name: "Refresh" }).click();
  await page.getByRole("button", { name: "Hold seats" }).click();
  await page.getByRole("button", { name: "Release and change seats" }).click();
  await expect(page.getByRole("button", { name: "Hold seats" })).toBeDisabled();
  await seat.click();
  await page.getByRole("button", { name: "Hold seats" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
  const hold = new URL(page.url()).searchParams.get("hold");
  await page.getByLabel("Lead passenger").fill("Keep Me");
  await page.request.post(api + "/holds/" + hold + "/release", { headers });
  await page.clock.setFixedTime(new Date(Date.now() + 310000));
  await expect(page.getByText("Your hold expired")).toBeVisible();
  await page.getByRole("button", { name: "Choose seats again" }).click();
  await expect(
    page.getByRole("heading", { name: "Choose seats" }),
  ).toBeVisible();
  await page.clock.setFixedTime(new Date());
  await seat.click();
  await page.getByRole("button", { name: "Hold seats" }).click();
  await expect(page.getByLabel("Lead passenger")).toHaveValue("Keep Me");
  await page.getByRole("button", { name: "Release and change seats" }).click();
  await expect(
    page.getByRole("heading", { name: "Choose seats" }),
  ).toBeVisible();
});
