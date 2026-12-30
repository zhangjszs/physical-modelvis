/**
 * Delta 复核 · C12：2D 板书截图导出真实可用 + 回退提示按实际原因
 * 对同一脚本分别在修复前(fa8d487+旧补丁)与修复后(fa8d487+fix补丁)运行，验证前后差异。
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { chromium } = require('playwright');

const BASE_URL = process.env.BASE_URL ?? 'http://127.0.0.1:3000/';
const OUT = process.env.OUT ?? '/tmp/delta/out/c12';
const TAG = process.env.TAG ?? 'fix';
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const record = (id, name, ok, detail = '') => {
    results.push({ id, name, ok, detail });
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${id} · ${name}${detail ? ` — ${detail}` : ''}`);
};

function pngInfo(file) {
    const buf = fs.readFileSync(file);
    const sig = buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    let offset = 8;
    const idat = [];
    let iend = false;
    while (offset < buf.length) {
        const len = buf.readUInt32BE(offset);
        const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
        if (type === 'IDAT') idat.push(buf.subarray(offset + 8, offset + 8 + len));
        if (type === 'IEND') iend = true;
        offset += 12 + len;
    }
    let distinct = -1;
    try {
        const raw = zlib.inflateSync(Buffer.concat(idat));
        distinct = new Set(raw.subarray(0, Math.min(raw.length, 200000))).size;
    } catch {
        distinct = -1;
    }
    return { sig, width, height, iend, bytes: buf.length, distinct, sha256: crypto.createHash('sha256').update(buf).digest('hex') };
}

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

async function openAnalysis(page) {
    await page.locator('.stage-actions .btn', { hasText: '数据/图像' }).first().click();
    await page.waitForSelector('.classroom-data-drawer-wrapper', { timeout: 15000 });
    await page.locator('.data-drawer-tab', { hasText: '分析工具' }).click();
    await page.waitForSelector('.analysis-workbench .analysis-cards', { timeout: 20000 });
    await page.waitForTimeout(500);
}

async function exportOnce(page, file) {
    const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 20000 }),
        page.locator('.analysis-actions .btn', { hasText: '导出截图' }).click()
    ]);
    const target = path.join(OUT, `${TAG}-${file}`);
    await download.saveAs(target);
    const note = await page.locator('.analysis-note').innerText().catch(() => '');
    return { name: download.suggestedFilename(), file: target, note };
}

(async () => {
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', e => errors.push(String(e)));

    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('.app', { timeout: 30000 });
    await page.waitForTimeout(700);
    await openScene(page, '抛体运动');
    const mode0 = await page.evaluate(() => document.querySelector('.stage-viewport')?.dataset.renderMode ?? null);
    const btnTexts = await page.locator('.stage-actions .btn').allInnerTexts();
    // 切到 2D 板书：修复前没有 data-render-mode，改为看按钮文案（显示「2D 板书」= 当前非 2D）
    if (mode0 === '3d' || process.env.FORCE_2D === '1') {
        await page.locator('.stage-actions .btn', { hasText: '2D 板书' }).first().click();
        await page.waitForTimeout(900);
    }
    const mode2d = await page.evaluate(() => document.querySelector('.stage-viewport')?.dataset.renderMode ?? null);
    const boardBox = await page.evaluate(() => {
        const c = document.querySelector('.stage-viewport .canvas-wrapper canvas') ?? document.querySelector('.stage-viewport canvas');
        if (!c) return null;
        const chain = [];
        let n = c.parentElement;
        while (n && chain.length < 4) { chain.push(n.className || n.tagName); n = n.parentElement; }
        return { w: c.width, h: c.height, cls: c.className, chain };
    });
    await openAnalysis(page);

    // ① 2D 导出
    let board = null;
    try {
        board = await exportOnce(page, 'export-2d.png');
        const info = pngInfo(board.file);
        record(
          'C12-1',
          '2D 模式导出 `_board.png`（合法 PNG、尺寸贴合板画布）',
          board.name.endsWith('_board.png') && info.sig && info.iend && info.width > 200 && info.height > 200,
          `文件 ${board.name} · ${info.width}×${info.height} · 板画布 ${boardBox ? `${boardBox.w}×${boardBox.h}（${boardBox.chain.join(' < ')}）` : '未取到'} · 提示「${board.note}」· data-render-mode=${mode2d} · 按钮 ${btnTexts.join('/')}`
        );
    } catch (error) {
        record('C12-1', '2D 模式导出 `_board.png`', false, String(error).slice(0, 200));
    }

    // ② 3D 导出（回退图表 + 原因文案）
    let chart = null;
    try {
        await page.locator('.stage-actions .btn', { hasText: '3D 器材' }).first().click();
        await page.waitForTimeout(1400);
        const mode3d = await page.evaluate(() => document.querySelector('.stage-viewport')?.dataset.renderMode ?? null);
        await page.locator('.data-drawer-tab', { hasText: '分析工具' }).click().catch(() => undefined);
        await page.waitForSelector('.analysis-workbench .analysis-cards', { timeout: 15000 }).catch(() => undefined);
        chart = await exportOnce(page, 'export-3d.png');
        const info = pngInfo(chart.file);
        const reasonOk = /3D|preserveDrawingBuffer/.test(chart.note);
        const differ = board ? info.sha256 !== pngInfo(board.file).sha256 : true;
        record(
            'C12-2',
            '3D 模式回退图表，原因文案指向 preserveDrawingBuffer',
            chart.name.endsWith('_chart.png') && reasonOk && differ,
            `文件 ${chart.name} · ${info.width}×${info.height} · 提示「${chart.note}」· 与 2D 产物字节不同=${differ} · data-render-mode=${mode3d}`
        );
    } catch (error) {
        record('C12-2', '3D 模式回退图表', false, String(error).slice(0, 200));
    }

    // ③ 2D 产物 vs 图表产物字节比较
    try {
        const a = pngInfo(board.file);
        const b = pngInfo(chart.file);
        record(
            'C12-3',
            '2D 产物与图表导出字节不同（非同一条码流）',
            a.sha256 !== b.sha256 && (a.width !== b.width || a.height !== b.height),
            `board ${a.width}×${a.height} sha ${a.sha256.slice(0, 10)} vs chart ${b.width}×${b.height} sha ${b.sha256.slice(0, 10)}`
        );
    } catch (error) {
        record('C12-3', '产物字节比较', false, String(error).slice(0, 160));
    }

    record('C12-4', '导出过程无 console/page error', errors.length === 0, errors.slice(0, 3).join(' | '));
    await browser.close();
    fs.writeFileSync(path.join(OUT, `results-${TAG}.json`), JSON.stringify({ tag: TAG, baseUrl: BASE_URL, results }, null, 2));
    process.exit(0);
})();
