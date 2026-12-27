// Interactive Playwright driver for manual visual QA. No DOM assertions or API shortcuts.
// Accept JSON action arrays, one batch per line, and inspect the resulting screenshots.
import { chromium } from 'playwright';
import { createInterface } from 'node:readline';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const origin = process.env.QA_ORIGIN ?? 'http://127.0.0.1:3000';
if (!['127.0.0.1','localhost'].includes(new URL(origin).hostname)) throw Error('Use an offline local QA instance');
const output = fileURLToPath(new URL('../screenshots/', import.meta.url));
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL ?? 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
page.setDefaultTimeout(7000);
page.on('pageerror', (err) => console.log('Page error', err.message.slice(0, 120)));
page.on('response', (r) => { if (r.status() >= 400) console.log(r.status(), new URL(r.url()).pathname); });

export async function perform([action, a, b, c]) {
  const target = (role) => page.getByRole(role, { name: a, exact: true }).nth(c ?? 0);
  const label = () => page.getByLabel(a, { exact: true }).nth(c ?? 0);
  switch (action) {
    case 'go': return page.goto(new URL(a,origin).href);
    case 'back': return page.goBack();
    case 'reload': return page.reload();
    case 'wait': return page.waitForTimeout(a);
    case 'click': return page.mouse.click(a,b);
    case 'wheel': return page.mouse.wheel(0,a);
    case 'key': return page.keyboard.press(a);
    case 'type': return page.keyboard.insertText(a);
    case 'size': return page.setViewportSize({width:a,height:b});
    case 'link': return target('link').click();
    case 'button': return target('button').click();
    case 'text': return page.getByText(a, {exact:true}).nth(c ?? 0).click();
    case 'fill': return label().fill(b);
    case 'select': return label().selectOption(b);
    case 'shot':
      if (!/^[\w-]+$/.test(a)) throw Error('Invalid screenshot name');
      await page.waitForTimeout(650);
      await page.screenshot({path:output+a+'.jpg', quality:86, fullPage:b !== false, animations:'disabled'});
      console.log('Saved', a);
      return;
    default: throw Error('Unknown action');
  }
}

const lines = createInterface({ input: process.stdin, terminal: false });
console.log('Browser ready');
for await (const line of lines) {
  if (line.trim() === 'quit') break;
  try {
    for (const action of JSON.parse(line)) await perform(action);
    console.log('Ready');
  } catch (error) {
    console.log(error.message.slice(0,300));
    await perform(['shot','failure']);
  }
}
await browser.close();
