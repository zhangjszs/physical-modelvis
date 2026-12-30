/**
 * Delta 复核 · 关键帧越界：机械能守恒 t=2s → 1.4286s，提示显示实际时刻
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE_URL = process.env.BASE_URL ?? 'http://127.0.0.1:3000/';
const OUT = process.env.OUT ?? '/tmp/delta/out/keyframe';
const TAG = process.env.TAG ?? 'fix';
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const record = (id, name, ok, detail = '') => {
    results.push({ id, name, ok, detail });
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${id} · ${name}${detail ? ` — ${detail}` : ''}`);
};

async function openScene(page, name) {
    const trigger = page.locator('.directory-drawer-trigger');
    if (await trigger.isVisible().catch(() => false)) {
        await trigger.click();
        await page.waitForTimeout(300);
    }
    const search = page.locator('.directory-search-input').first();
    await search.waitFor({ timeout: 15000 });
    await search.fill(name);
    await page.waitForTimeout(400);
    await page.evaluate(target => {
        const hit = [...document.querySelectorAll('.directory-scene')].find(el => {
            const r = el.getBoundingClientRect();
            return (el.textContent ?? '').trim().startsWith(target) && r.width > 0 && r.height > 0;
        });
        if (!hit) throw new Error(`找不到可见场景：${target}`);
        hit.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }, name);
    await page.waitForTimeout(700);
    await search.fill('').catch(() => undefined);
}

(async () => {
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('.app', { timeout: 30000 });
    await page.waitForTimeout(700);
    await openScene(page, '机械能守恒');
    const tab = page.locator('.inspector-tab-btn', { hasText: '课堂教案' });
    await tab.click();
    await page.waitForSelector('.classroom-script-panel', { timeout: 15000 });
    await page.locator('select[aria-label="选择教学段"]').selectOption('6');
    await page.waitForTimeout(400);

    const frames = page.locator('.teach-keyframe');
    const n = await frames.count();
    let landingText = '';
    let buttonOk = false;
    for (let i = 0; i < n; i++) {
        const txt = await frames.nth(i).innerText();
        if (/t = 2\b|t = 2 s/.test(txt)) {
            landingText = txt.replace(/\s+/g, ' ');
            const btn = frames.nth(i).locator('.btn', { hasText: '定位' });
            await btn.click();
            buttonOk = true;
            break;
        }
    }
    await page.waitForTimeout(500);
    const note = await page.locator('.classroom-script-panel .analysis-note').innerText().catch(() => '');
    const st = await page.evaluate(() => {
        const s = window.__physvisStore.getState();
        const tr = s.simulationResult?.trajectories ?? [];
        return { time: s.currentTime, physical: tr[0]?.length ? tr[0][tr[0].length - 1].t : 0 };
    });
    const showsActual = /1\.43/.test(landingText) || /实际 1\.43/.test(note);
    const clarified = /超出/.test(note) || /超出/.test(landingText);
    record(
        'KF-1',
        '机械能守恒关键帧 t=2s 标注实际时刻（列表或提示）',
        buttonOk && clarified && showsActual,
        `列表「${landingText}」· 提示「${note}」`
    );
    record(
        'KF-2',
        '定位后 currentTime 夹取到物理时长 1.4286s，且不再声称「已定位到 t = 2 s」',
        Math.abs(st.time - st.physical) < 1e-6 && Math.abs(st.time - 1.4286) < 1e-3 && !/已定位到 t = 2 s/.test(note),
        `store currentTime=${st.time} · 物理时长=${st.physical} · 提示「${note}」`
    );

    await browser.close();
    fs.writeFileSync(path.join(OUT, `results-${TAG}.json`), JSON.stringify({ tag: TAG, baseUrl: BASE_URL, results }, null, 2));
    process.exit(0);
})();
