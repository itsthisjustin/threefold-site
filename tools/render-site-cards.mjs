// Run with node tools/render-site-cards.mjs when the hero artwork changes.
// Both stills are served as ordinary images, including to clients without CSS or JS.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { serve } from '../packages/preview/automation/session.mjs';

const site = new URL('../site/', import.meta.url);
const browser = await chromium.launch();
const server = await serve([['/', fileURLToPath(site)]]);
try {
  const page = await browser.newPage({ viewport: { width: 1536, height: 1024 }, reducedMotion: 'reduce' });
  await page.goto('http://127.0.0.1:' + server.address().port + '/');
  await page.addStyleTag({ content: `
    html, body { background: transparent; }
    .devices::before { display: none; }
    .brand, .brand-mark, .brand-mark::after { animation: none; }
  ` });
  // The transparent hardware and first video frame use the live SVG screen mask.
  await page.evaluate(async () => {
    const devices = document.querySelector('.devices');
    const brand = document.querySelector('header .brand');
    devices.innerHTML = '<img src="images/threefold-devices.webp"><img class="device-screens" src="images/showcase.webp">';
    brand.hidden = true;
    document.body.replaceChildren(devices, brand);
    await Promise.all([...document.images].map(img => img.decode()));
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  const { data } = await session.send('Page.captureScreenshot', { format: 'webp', quality: 92 });
  fs.writeFileSync(new URL('images/threefold-showcase.webp', site), Buffer.from(data, 'base64'));

  // Keep the wordmark and all five games in the middle for square link previews.
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.addStyleTag({ content: `
    body {
      position: relative; isolation: isolate; height: 630px;
      background: radial-gradient(ellipse 850px 470px at 86% 60%, #62329a62, transparent 78%),
                  radial-gradient(ellipse 820px 440px at 15% 68%, #005b8387, transparent 70%), var(--bg);
    }
    body::before {
      content: ""; position: absolute; inset: 0;
      background: radial-gradient(circle, #caecff42 1px, transparent 1.4px) 0 0 / 16px 16px;
      mask: radial-gradient(ellipse 65% 74% at 50% 56%, #000, transparent);
    }
    .devices { position: absolute; width: 894px; left: 153px; top: 17px; }
    .devices::before { display: block; }
    .devices::after {
      content: ""; position: absolute; inset: 4% 15% 50% 5%;
      background: linear-gradient(transparent, #05091e59, transparent);
    }
    .brand {
      position: absolute; left: 554px; top: 177px; transform: translate(-50%, -50%);
      color: white; font-size: 81px; font-weight: 600; letter-spacing: -.046em;
      gap: .26em; filter: drop-shadow(0 2px 14px #0807229c);
    }
    .brand-mark { width: 1.36em; height: 1.36em; }
  ` });
  await page.locator('.brand').evaluate(el => { el.hidden = false; });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: fileURLToPath(new URL('images/threefold-games.png', site)), animations: 'disabled' });
} finally {
  await browser.close();
  server.close();
}
