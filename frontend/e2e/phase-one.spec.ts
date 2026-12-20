import { test, expect } from "@playwright/test";

for (const width of [1280, 360]){
  test(`search as a guest at ${width}px`, async ({page}, info)=>{
    await page.setViewportSize({ width,height:850 });
    await page.goto("/");
    await expect(page.locator("header [data-slot=skeleton]")).toHaveCount(0);
    await page.evaluate(()=>document.fonts.ready);
    await page.screenshot({path:info.outputPath("home.png")});
    await expect(page.getByRole("heading",{name:/headed/})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if(width===360){
      await expect(page.locator("#search-from")).toHaveCSS("font-size","16px");
      await page.getByRole("button",{name:"Open menu"}).click();
      await expect(page.getByRole("dialog").getByText("Create account")).toBeVisible();
      await page.keyboard.press("Escape");
    }
    for(const [name,city] of [["from","Delhi"],["to","Jaipur"]]){
      await page.locator("#search-"+name).fill(city);
      await page.getByRole("option",{name:city}).click();
    }
    await page.getByRole("button",{name:"Search buses"}).click();
    await expect(page.getByText("Aravali Express")).toBeVisible();
    await expect(page.getByText("Nightline")).toBeVisible();
    await page.screenshot({path:info.outputPath("search.png")});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("account creation, session restore, logout and login",async ({page})=>{
  const username="rider_"+Date.now();
  const email=username+"@example.com";
  const password="Synthetic1_"+crypto.randomUUID();
  await page.goto("/register");
  await page.locator("#register-name").fill("Demo Rider");
  await page.locator("#register-email").fill(email);
  await page.locator("#register-username").fill(username);
  await page.locator("#register-password").fill(password);
  await page.getByRole("button",{name:"Create account"}).click();
  await page.waitForURL("/");
  await page.reload();
  const account=page.getByRole("button",{name:/Account menu for Demo Rider/});
  await account.click();
  await page.getByRole("menuitem",{name:"Sign out"}).click();
  await expect(page.locator("header").getByText("Sign in")).toBeVisible();
  await page.locator("header").getByText("Sign in").click();
  await page.locator("#login-email").fill(email);
  await page.locator("#login-password").fill(password);
  await page.getByRole("button",{name:"Sign in"}).click();
  await expect(account).toBeVisible();
});
