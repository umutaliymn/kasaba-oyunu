// Telefon boyutunda ekran görüntüleri: kasaba kur, rol al, sekmeleri gez.
import { chromium } from "/opt/node-tools/node_modules/playwright/index.mjs";

const out = "/home/user/kasaba/dev/ss";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const hatalar = [];
page.on("console", (m) => { if (m.type() === "error") hatalar.push(m.text()); });
page.on("pageerror", (e) => hatalar.push(String(e)));

await page.goto("http://localhost:8080/");
await page.screenshot({ path: `${out}/01-giris.png` });
await page.click("text=Yeni kasaba kur");
await page.fill("input >> nth=0", "Umut");
await page.fill("input >> nth=1", "Yeşilköy");
await page.click("button.ana");
await page.waitForSelector("text=Rolünü seç");
await page.screenshot({ path: `${out}/02-rol.png`, fullPage: false });
// Çiftlik ve Market al
await page.locator(".rol-kart", { hasText: "Çiftlik" }).locator("button").click();
await page.waitForSelector("text=Tarlalar");
await page.screenshot({ path: `${out}/03-ciftlik.png`, fullPage: false });
await page.locator(".tarla").first().locator("button").first().click();
await page.waitForTimeout(500);
await page.click(".alt >> text=Kasaba");
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/04-kasaba.png`, fullPage: false });
await page.click("text=Roller");
await page.locator(".rol-kart", { hasText: "Market" }).locator("button").click();
await page.waitForSelector("text=Raflar");
await page.screenshot({ path: `${out}/05-market.png`, fullPage: false });
await page.click(".alt >> text=Sipariş");
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/06-siparis.png`, fullPage: false });
await page.click("button:has-text('Sipariş ver')");
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/07-siparis-verildi.png` });
await page.click(".alt >> text=Gümrük");
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/08-gumruk.png`, fullPage: false });
console.log("hatalar:", hatalar);
await browser.close();
