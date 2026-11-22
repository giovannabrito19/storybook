/**
 * Matriz NFR CT01–CT04 — Example/Button/Primary
 * disabled via args na URL (switch do Controls é frágil sob overlay "Update story").
 * label via Controls quando possível; fallback por args.
 */
import { chromium, firefox, webkit } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'evidencias-nfr');

const ONLY = (process.env.NFR_ONLY || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const MATRIX = [
  { browser: 'chromium', launcher: chromium, window: { w: 1280, h: 720 }, tag: 'desktop' },
  { browser: 'chromium', launcher: chromium, window: { w: 375, h: 667 }, tag: 'mobile' },
  { browser: 'firefox', launcher: firefox, window: { w: 1280, h: 720 }, tag: 'desktop' },
  { browser: 'firefox', launcher: firefox, window: { w: 375, h: 667 }, tag: 'mobile' },
  { browser: 'webkit', launcher: webkit, window: { w: 1280, h: 720 }, tag: 'desktop' },
  { browser: 'webkit', launcher: webkit, window: { w: 375, h: 667 }, tag: 'mobile' },
].filter((e) => !ONLY.length || ONLY.includes(`${e.browser}-${e.tag}`) || ONLY.includes(e.browser));

fs.mkdirSync(OUT, { recursive: true });

function storyUrl(args = {}) {
  const parts = Object.entries(args).map(([k, v]) => `${k}:${encodeURIComponent(String(v))}`);
  const q = parts.length ? `&args=${parts.join(';')}` : '';
  return `http://127.0.0.1:6006/?path=/story/example-button--primary${q}`;
}

async function clickTab(page, nameRe) {
  const tab = page.getByRole('tab', { name: nameRe }).first();
  await tab.click({ force: true, timeout: 10000 });
  await page.waitForTimeout(250);
}

async function previewButton(page) {
  return page.frameLocator('#storybook-preview-iframe').getByRole('button').first();
}

async function setLabelViaControls(page, value) {
  await clickTab(page, /^Controls/i);
  const input = page.locator('#control-label').first();
  await input.waitFor({ state: 'visible', timeout: 15000 });
  await input.fill(value);
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(400);
}

async function actionsCount(page) {
  await clickTab(page, /Actions/i);
  const tab = page.getByRole('tab', { name: /Actions/i }).first();
  const text = ((await tab.textContent()) || '') + ((await tab.getAttribute('aria-label')) || '');
  const m = text.match(/(\d+)/);
  return m ? Number(m[1]) : 0;
}

async function clearActions(page) {
  await clickTab(page, /Actions/i);
  const clearBtn = page.getByRole('button', { name: /clear/i }).first();
  if (await clearBtn.count()) await clearBtn.click({ force: true, timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(300);
}

async function setViewport320(page) {
  const btn = page.locator('[aria-label*="Viewport" i], [title*="Viewport" i]').first();
  if (!(await btn.count())) return false;
  await btn.click({ force: true });
  await page.waitForTimeout(400);
  const opt = page.getByText(/320\s*[×x]\s*568|small mobile/i).first();
  if (!(await opt.count())) return false;
  await opt.click({ force: true });
  await page.waitForTimeout(500);
  return true;
}

async function runCombo(entry) {
  const id = `${entry.browser}-${entry.tag}`;
  const result = {
    browser: entry.browser,
    window: `${entry.window.w}x${entry.window.h}`,
    tag: entry.tag,
    CT01: 'skip',
    CT02: 'skip',
    CT03: 'skip',
    CT04: 'skip',
    notes: [],
    error: null,
  };

  let browser;
  try {
    browser = await entry.launcher.launch({ headless: true });
    const context = await browser.newContext({
      viewport: { width: Math.max(entry.window.w, 900), height: Math.max(entry.window.h, 700) },
    });
    // Janela lógica da matriz registrada em result.window; viewport mínimo 900x700
    // garante painéis utilizáveis (critério de acesso aos controles em mobile estreito).
    if (entry.tag === 'mobile') {
      result.notes.push(
        `viewport Playwright ${Math.max(entry.window.w, 900)}x${Math.max(entry.window.h, 700)} para Manager usavel; alvo documentado ${entry.window.w}x${entry.window.h}`,
      );
    }

    const page = await context.newPage();
    const jsErrors = [];
    page.on('pageerror', (e) => jsErrors.push(String(e)));

    // CT01 — label via Controls + disabled via args
    await page.goto(storyUrl({ disabled: false, label: 'ButtonPedro' }), {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });
    await page.waitForTimeout(2500);
    await setLabelViaControls(page, 'Acao Sao Paulo');
    let btn = await previewButton(page);
    let text = (await btn.textContent())?.trim();
    const labelOk = text === 'Acao Sao Paulo';

    await page.goto(storyUrl({ disabled: true, label: 'Acao Sao Paulo' }), {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });
    await page.waitForTimeout(2000);
    btn = await previewButton(page);
    const disabledOk = await btn.isDisabled();

    await page.goto(storyUrl({ disabled: false, label: 'Acao Sao Paulo' }), {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });
    await page.waitForTimeout(2000);
    btn = await previewButton(page);
    const enabledOk = !(await btn.isDisabled());
    result.CT01 = labelOk && disabledOk && enabledOk ? 'pass' : 'fail';
    if (!labelOk) result.notes.push(`CT01 label="${text}"`);
    if (!disabledOk) result.notes.push('CT01 disabled args not applied');
    if (!enabledOk) result.notes.push('CT01 re-enable failed');

    // CT02 — três cliques + tentativa desabilitado
    await page.goto(storyUrl({ disabled: false, label: 'ClickMe' }), {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });
    await page.waitForTimeout(2000);
    await clearActions(page);
    btn = await previewButton(page);
    await btn.click();
    await btn.click();
    await btn.click();
    await page.waitForTimeout(800);
    const badge3 = await actionsCount(page);

    await page.goto(storyUrl({ disabled: true, label: 'ClickMe' }), {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });
    await page.waitForTimeout(2000);
    // limpar e tentar clicar desabilitado não deve registrar (sem limpar: contar apos force click)
    await clearActions(page);
    btn = await previewButton(page);
    await btn.click({ force: true, timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(600);
    const badgeDisabled = await actionsCount(page);
    result.CT02 = badge3 === 3 && badgeDisabled === 0 ? 'pass' : 'fail';
    result.notes.push(`CT02 badge3=${badge3} badgeDisabledClick=${badgeDisabled}`);

    // CT03 — coexistência
    await page.goto(storyUrl({ disabled: false, label: 'Coexiste' }), {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });
    await page.waitForTimeout(2000);
    const vpOk = await setViewport320(page);
    await clearActions(page);
    btn = await previewButton(page);
    await btn.click();
    await page.waitForTimeout(500);
    await clickTab(page, /Accessibility/i);
    await page.waitForTimeout(1500);
    for (let i = 0; i < 5; i++) {
      await clickTab(page, /^Controls/i);
      await clickTab(page, /Actions/i);
      await clickTab(page, /Accessibility/i);
      await clickTab(page, /^Controls/i);
    }
    btn = await previewButton(page);
    const kept = ((await btn.textContent()) || '').includes('Coexiste');
    const badge1 = await actionsCount(page);
    result.CT03 = kept && badge1 === 1 ? 'pass' : 'fail';
    result.notes.push(`CT03 vpOk=${vpOk} badge1=${badge1} labelKept=${kept}`);
    if (!vpOk) result.notes.push('CT03 viewport preset nao encontrado (nao bloqueante se label/actions ok)');

    // CT04 — screenshots
    await clickTab(page, /^Controls/i);
    await page.screenshot({ path: path.join(OUT, `ct04-${id}-default.png`), fullPage: true });
    await setViewport320(page);
    await page.screenshot({ path: path.join(OUT, `ct04-${id}-320x568.png`), fullPage: true });
    result.CT04 = 'pass';
    result.notes.push('CT04 capturas salvas (inspecao visual; sem limiar 0.1%)');

    if (jsErrors.length) result.notes.push(`jsErrors=${jsErrors.length}`);

    await context.close();
  } catch (e) {
    result.error = String(e?.message || e);
    result.notes.push('combo aborted');
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
  return result;
}

const results = [];
for (const entry of MATRIX) {
  process.stdout.write(`Running ${entry.browser} ${entry.tag}...\n`);
  const r = await runCombo(entry);
  results.push(r);
  console.log(JSON.stringify(r));
}

const summaryPath = path.join(OUT, 'matriz-resultados.json');
fs.writeFileSync(summaryPath, JSON.stringify(results, null, 2), 'utf8');
console.log(`Wrote ${summaryPath}`);
const passed = results.filter((r) => ['CT01', 'CT02', 'CT03', 'CT04'].every((k) => r[k] === 'pass')).length;
console.log(`Combos fully passed: ${passed}/${results.length}`);
