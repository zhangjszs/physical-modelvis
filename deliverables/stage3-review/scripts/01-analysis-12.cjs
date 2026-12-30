/**
 * 第三阶段独立验收 · 分析侧 12 项能力逐项实测（真实浏览器）
 * 所有读数必须绑定物理量与单位；CSV 与截图落盘后可复核。
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { chromium } = require('playwright');

const BASE_URL = process.env.BASE_URL ?? 'http://127.0.0.1:3000/';
const OUT = process.env.OUT ?? '/tmp/acceptance/out/analysis';
const CSV_DIR = path.join(OUT, 'csv');
const PNG_DIR = path.join(OUT, 'png');
fs.mkdirSync(CSV_DIR, { recursive: true });
fs.mkdirSync(PNG_DIR, { recursive: true });

const results = [];
function record(id, name, ok, detail = '') {
    results.push({ id, name, ok, detail });
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${id} · ${name}${detail ? ` — ${detail}` : ''}`);
}
const near = (a, b, tol) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;

function inspectPng(file) {
    const buf = fs.readFileSync(file);
    const ihdrOk = buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    const colorType = buf[25];
    let offset = 8;
    const idat = [];
    let sawIEND = false;
    while (offset < buf.length) {
        const length = buf.readUInt32BE(offset);
        const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
        if (type === 'IDAT') idat.push(buf.subarray(offset + 8, offset + 8 + length));
        if (type === 'IEND') sawIEND = true;
        offset += 12 + length;
    }
    let distinct = 0;
    try {
        const raw = zlib.inflateSync(Buffer.concat(idat));
        const set = new Set();
        const bpp = colorType === 6 ? 4 : 3;
        const stride = width * bpp + 1;
        for (let row = 0; row < height; row += Math.max(1, Math.floor(height / 120))) {
            const start = row * stride + 1;
            for (let col = 0; col < width; col += Math.max(1, Math.floor(width / 120))) {
                const p = start + col * bpp;
                set.add(`${raw[p]},${raw[p + 1]},${raw[p + 2]}`);
            }
        }
        distinct = set.size;
    } catch {
        distinct = -1;
    }
    return { ihdrOk, width, height, colorType, distinct, sawIEND, bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex') };
}

/** 用目录搜索框切场景（1440 宽目录常显；窄屏先开抽屉），可复用且不受列表折叠影响 */
async function openScene(page, name) {
    const trigger = page.locator('.directory-drawer-trigger');
    if (await trigger.isVisible().catch(() => false)) {
        await trigger.click();
        await page.waitForTimeout(350);
    }
    const search = page.locator('.directory-search-input');
    await search.waitFor({ timeout: 15000 });
    await search.fill(name);
    await page.waitForTimeout(450);
    const first = page.locator('.directory-scene').first();
    await first.waitFor({ timeout: 15000 });
    await first.click();
    await page.waitForTimeout(650);
    const scene = await page.evaluate(() => window.__physvisStore.getState().currentScene);
    await search.fill('').catch(() => undefined);
    return scene;
}

async function openAnalysis(page) {
    await page.locator('.stage-actions .btn', { hasText: '数据/图像' }).first().click();
    await page.waitForSelector('.classroom-data-drawer-wrapper', { timeout: 15000 });
    await page.locator('.data-drawer-tab', { hasText: '分析工具' }).click();
    await page.waitForSelector('.analysis-workbench .analysis-cards', { timeout: 20000 });
    await page.waitForTimeout(500);
}

async function closeDrawer(page) {
    const btn = page.locator('.stage-actions .btn', { hasText: '收起数据' }).first();
    if (await btn.count()) {
        await btn.click();
        await page.waitForTimeout(350);
    }
}

const cardText = (page, label) => page.locator(`.analysis-card[aria-label="${label}"]`).innerText().catch(() => '');
const svgTexts = page =>
    page.evaluate(() => [...document.querySelectorAll('.analysis-chart svg text')].map(t => (t.textContent ?? '').trim()).filter(Boolean));
const xTicks = page =>
    page.evaluate(() =>
        [...document.querySelectorAll('.analysis-chart svg text')]
            .map(t => (t.textContent ?? '').trim())
            .filter(t => /^-?\d+(\.\d+)?$/.test(t))
    );

async function storeState(page) {
    return page.evaluate(() => {
        const s = window.__physvisStore.getState();
        const r = s.simulationResult;
        const charts = r?.charts ?? {};
        const seriesOf = key => {
            const c = charts[key];
            if (!c) return null;
            const pts = (c.data ?? c.points ?? []).map(p => ({ x: p.x, y: p.y }));
            return { key, xUnit: c.xUnit ?? c.series?.xUnit, yUnit: c.yUnit ?? c.series?.yUnit, yLabel: c.yLabel ?? c.series?.yLabel, points: pts };
        };
        return {
            scene: s.currentScene,
            params: s.parameters,
            currentTime: s.currentTime,
            isPlaying: s.isPlaying,
            compareMode: s.compareMode,
            compareCount: (s.compareResults ?? []).length,
            chartKeys: Object.keys(charts),
            x_t: seriesOf('x_t'),
            vx_t: seriesOf('vx_t')
        };
    });
}

const num = (text, pattern) => {
    const m = text.match(pattern);
    return m ? Number(m[1]) : NaN;
};

async function main() {
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const consoleErrors = [];
    page.on('console', m => m.type() === 'error' && consoleErrors.push(m.text()));
    page.on('pageerror', e => consoleErrors.push(String(e)));

    await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForSelector('.app', { timeout: 30000 });
    await page.waitForTimeout(600);
    await openScene(page, '抛体运动');
    await page.waitForFunction(() => Boolean(window.__physvisStore.getState().simulationResult), null, { timeout: 20000 });
    await openAnalysis(page);

    const st0 = await storeState(page);
    const v0 = st0.params.v0;
    const theta = (st0.params.angle * Math.PI) / 180;
    const vxTheory = v0 * Math.cos(theta);
    console.log(`# 场景 ${st0.scene} · v0=${v0} m/s θ=${st0.params.angle}° → vx=v₀cosθ=${vxTheory.toFixed(4)} m/s`);
    console.log(`# 引擎图表键：${st0.chartKeys.join(', ')}`);
    const xEnd = st0.x_t.points.at(-1);

    // ---------- 1 多物理量联动 ----------
    try {
        const chips = page.locator('.analysis-chip');
        const chipTexts = (await chips.allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim());
        const activeBefore = await page.locator('.analysis-chip.active').allInnerTexts();
        const texts = await svgTexts(page);
        const yAxisLabels = texts.filter(t => /\(.+\)$/.test(t));
        const activeTextsBefore = activeBefore.map(t => t.replace(/\s+/g, ' ').trim());
        // 点第 3 条：双轴最多 2 条，应替换而非新增
        const thirdIndex = 2;
        await chips.nth(thirdIndex).click();
        await page.waitForTimeout(400);
        const activeAfter = (await page.locator('.analysis-chip.active').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim());
        const textsAfter = await svgTexts(page);
        const changed = JSON.stringify(activeTextsBefore) !== JSON.stringify(activeAfter);
        record(
            'C1',
            '多物理量联动图表（曲线 chip + 双纵轴，均带物理量与单位）',
            chipTexts.length >= 4 && activeBefore.length === 2 && activeAfter.length === 2 && changed && yAxisLabels.length >= 2,
            `${chipTexts.length} 条曲线 [${chipTexts.join(' | ')}] · 激活 ${activeTextsBefore.join('+')} → ${activeAfter.join('+')} · 轴标签 ${yAxisLabels.slice(0, 4).join(' / ')} · 切换后文本 ${textsAfter.length} 条`
        );
        // 恢复为「水平位移 + 竖直位移」
        for (let attempt = 0; attempt < 6; attempt++) {
            const act = (await page.locator('.analysis-chip.active').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim());
            if (act.length === 2 && act.some(t => /水平位移/.test(t)) && act.some(t => /竖直位移/.test(t))) break;
            if (!act.some(t => /水平位移/.test(t))) await chips.nth(0).click();
            else if (!act.some(t => /竖直位移/.test(t))) await chips.nth(1).click();
            else await chips.nth(2).click();
            await page.waitForTimeout(250);
        }
    } catch (error) {
        record('C1', '多物理量联动图表', false, String(error).slice(0, 200));
    }

    // ---------- 2 缩放平移 ----------
    try {
        const before = await xTicks(page);
        const box = await page.locator('[data-testid="analysis-chart"]').boundingBox();
        await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
        await page.mouse.wheel(0, -420);
        await page.waitForTimeout(500);
        const zoomedTicks = await xTicks(page);
        const zoomed = before.join(',') !== zoomedTicks.join(',');
        await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5, { steps: 10 });
        await page.mouse.up();
        await page.waitForTimeout(500);
        const pannedTicks = await xTicks(page);
        const panned = zoomedTicks.join(',') !== pannedTicks.join(',');
        await page.locator('.analysis-actions .btn', { hasText: '复位缩放' }).click();
        await page.waitForTimeout(500);
        const resetTicks = await xTicks(page);
        record(
            'C2',
            '图表缩放与平移（物理量轴范围裁剪，可复位）',
            zoomed && panned && resetTicks.join(',') === before.join(','),
            `原 [${before.join(',')}] → 缩放 [${zoomedTicks.join(',')}] → 平移 [${pannedTicks.join(',')}] → 复位 [${resetTicks.join(',')}]`
        );
    } catch (error) {
        record('C2', '图表缩放与平移', false, String(error).slice(0, 200));
    }

    // ---------- 3 时间游标同步 ----------
    try {
        const timeInput = page.locator('input[aria-label="播放时间"]');
        const tTarget = Number((xEnd.x * 0.6).toFixed(4));
        await timeInput.evaluate((node, value) => {
            const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
            setter.call(node, String(value));
            node.dispatchEvent(new Event('input', { bubbles: true }));
            node.dispatchEvent(new Event('change', { bubbles: true }));
        }, tTarget);
        await page.waitForTimeout(500);
        const afterPlayback = await storeState(page);
        const cursorNumber = await page.locator('input.analysis-number[aria-label^="游标"]').first().inputValue();
        const box = await page.locator('[data-testid="analysis-chart"]').boundingBox();
        await page.mouse.click(box.x + box.width * 0.35, box.y + box.height * 0.5);
        await page.waitForTimeout(500);
        const afterClick = await storeState(page);
        const cursorAfterClick = await page.locator('input.analysis-number[aria-label^="游标"]').first().inputValue();
        record(
            'C3',
            '时间游标同步（播放时间 ↔ 分析游标，双向）',
            near(afterPlayback.currentTime, tTarget, 0.02) &&
                near(Number(cursorNumber), tTarget, 0.02) &&
                near(afterClick.currentTime, Number(cursorAfterClick), 0.02) &&
                Math.abs(afterClick.currentTime - tTarget) > 0.05,
            `播放 ${tTarget}s → store ${afterPlayback.currentTime.toFixed(4)}s / 游标 ${cursorNumber}s；图表点击 → 游标 ${cursorAfterClick}s / store ${afterClick.currentTime.toFixed(4)}s`
        );
    } catch (error) {
        record('C3', '时间游标同步', false, String(error).slice(0, 200));
    }

    // ---------- 4 任意位置读数 ----------
    try {
        const cursorInput = page.locator('input.analysis-number[aria-label^="游标"]').first();
        const tProbe = Number((xEnd.x * 0.37).toFixed(3));
        await cursorInput.fill(String(tProbe));
        await page.waitForTimeout(450);
        const readoutText = await cardText(page, '任意位置读数');
        const shown = num(readoutText, /水平位移（m）\s*([-\d.e+]+)\s*m/);
        const expected = vxTheory * tProbe;
        record(
            'C4',
            '任意位置读数（线性插值，物理量 + 单位在表头与数值双处）',
            near(shown, expected, 0.05) && /水平位移（m）/.test(readoutText),
            `t=${tProbe}s → 「${readoutText.replace(/\s+/g, ' ')}」 vs 解析 x=v₀cosθ·t=${expected.toFixed(4)} m`
        );
    } catch (error) {
        record('C4', '任意位置读数', false, String(error).slice(0, 200));
    }

    // ---------- 5 两点差值 ----------
    try {
        const cursorInput = page.locator('input.analysis-number[aria-label^="游标"]').first();
        const tA = Number((xEnd.x * 0.2).toFixed(3));
        const tB = Number((xEnd.x * 0.8).toFixed(3));
        await cursorInput.fill(String(tA));
        await page.waitForTimeout(250);
        await page.locator('.analysis-ab .btn', { hasText: 'A ← 游标' }).click();
        await cursorInput.fill(String(tB));
        await page.waitForTimeout(250);
        await page.locator('.analysis-ab .btn', { hasText: 'B ← 游标' }).click();
        await page.waitForTimeout(450);
        const deltaText = await cardText(page, '两点差值');
        const dt = num(deltaText, /Δ时间 = ([-\d.]+) s/);
        const dx = num(deltaText, /Δ水平位移 = ([-\d.]+) m/);
        const slope = num(deltaText, /割线斜率 ([-\d.]+) m\/s/);
        record(
            'C5',
            '两点差值 A→B（Δx/Δy 与割线斜率各自带推导单位）',
            near(dt, tB - tA, 0.01) && near(dx, vxTheory * (tB - tA), 0.06) && near(slope, vxTheory, 0.03),
            `Δt=${dt}s（期望 ${(tB - tA).toFixed(3)}s）· Δx=${dx} m（期望 ${(vxTheory * (tB - tA)).toFixed(4)}m）· 割线斜率 ${slope} m/s（期望 ${vxTheory.toFixed(4)}）`
        );
    } catch (error) {
        record('C5', '两点差值', false, String(error).slice(0, 200));
    }

    // ---------- 6 切线斜率 ----------
    try {
        const cursorInput = page.locator('input.analysis-number[aria-label^="游标"]').first();
        await cursorInput.fill(String(Number((xEnd.x * 0.5).toFixed(3))));
        await page.waitForTimeout(450);
        const tangentText = await cardText(page, '切线斜率');
        const slope = num(tangentText, /d水平位移\/d时间 = ([-\d.]+) m\/s/);
        record(
            'C6',
            '切线斜率（游标处 + 差分方式标注）',
            near(slope, vxTheory, 0.05) && /中心差分|单侧差分/.test(tangentText),
            `「${tangentText.replace(/\s+/g, ' ')}」 vs v₀cosθ=${vxTheory.toFixed(4)} m/s`
        );
    } catch (error) {
        record('C6', '切线斜率', false, String(error).slice(0, 200));
    }

    // ---------- 7 积分面积 ----------
    try {
        const chips = page.locator('.analysis-chip');
        const chipTexts = (await chips.allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim());
        const vxIndex = chipTexts.findIndex(t => /水平分速度/.test(t));
        if (vxIndex < 0) throw new Error(`未找到「水平分速度」曲线：${chipTexts.join('|')}`);
        // 只保留 水平分速度（另一条换成它）
        for (let i = 0; i < chipTexts.length; i++) {
            if (i === vxIndex) continue;
            const cls = (await chips.nth(i).getAttribute('class')) ?? '';
            if (cls.includes('active') && (await page.locator('.analysis-chip.active').count()) < 2) {
                await chips.nth(i).click();
                await page.waitForTimeout(150);
            }
        }
        while ((await page.locator('.analysis-chip.active').allInnerTexts()).filter(t => /水平分速度/.test(t)).length === 0) {
            await chips.nth(vxIndex).click();
            await page.waitForTimeout(250);
        }
        await page.waitForTimeout(400);
        // 用「用视窗范围」把 A/B 复位为全区间，再取积分区间
        await page.locator('.analysis-ab .btn', { hasText: '用视窗范围' }).click();
        await page.waitForTimeout(400);
        const st = await storeState(page);
        const integralText = await cardText(page, '曲线积分面积');
        const signed = num(integralText, /水平分速度[\s\S]*?带符号 ([-\d.]+) m\b/);
        const nodes = num(integralText, /水平分速度[\s\S]*?(\d+) 个节点/);
        const tEndVx = st.vx_t.points.at(-1).x;
        const expectedX = vxTheory * tEndVx;
        record(
            'C7',
            '曲线积分面积 ∫y dx（带符号/绝对 + 量纲乘法单位 m）',
            Number.isFinite(signed) && near(signed, expectedX, Math.max(0.5, expectedX * 0.01)) && nodes > 10,
            `∫水平分速度 d时间 = ${signed}（期望 v₀cosθ·t_end = ${expectedX.toFixed(3)} m）· ${nodes} 节点 · 单位 ${/m·s/.test(integralText) ? 'm·s' : '未见'}（水平位移曲线单位）`
        );
    } catch (error) {
        record('C7', '曲线积分面积', false, String(error).slice(0, 220));
    }

    // ---------- 8 线性拟合 ----------
    try {
        const chips = page.locator('.analysis-chip');
        const chipTexts = (await chips.allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim());
        const xIndex = chipTexts.findIndex(t => /水平位移/.test(t));
        let active = (await page.locator('.analysis-chip.active').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim());
        if (!active.some(t => /水平位移/.test(t))) {
            await chips.nth(xIndex).click();
            await page.waitForTimeout(300);
        }
        await page.locator('.analysis-ab .btn', { hasText: '用视窗范围' }).click();
        await page.waitForTimeout(400);
        const fitText = await cardText(page, '线性拟合');
        const block = fitText.split('水平位移')[1] ?? '';
        const k = num(block, /k = ([-\d.]+) m\/s/);
        const b = num(block, /b = ([-\d.e+-]+) m\b/);
        const r2 = num(block, /R² = ([\d.]+)/);
        const n = num(block, /n = (\d+)/);
        record(
            'C8',
            '线性拟合 y=kx+b（斜率/截距/单位/R²/n）',
            near(k, vxTheory, 0.02) && Math.abs(b) < 0.05 && r2 > 0.999 && n > 10,
            `k=${k} m/s · b=${b} m · R²=${r2} · n=${n}（期望 k=${vxTheory.toFixed(4)} m/s, b≈0）`
        );
    } catch (error) {
        record('C8', '线性拟合', false, String(error).slice(0, 200));
    }

    // ---------- 9 参数对比 ----------
    try {
        await closeDrawer(page);
        await page.locator('.inspector-tab-btn', { hasText: '课堂教案' }).click();
        await page.waitForSelector('.classroom-script-panel', { timeout: 15000 });
        await page.locator('select[aria-label="选择教学段"]').selectOption('5');
        await page.waitForTimeout(400);
        await page.locator('.classroom-script-panel .btn', { hasText: /发起参数对比/ }).first().click();
        await page.waitForTimeout(3000);
        const stCompare = await storeState(page);
        await openAnalysis(page);
        const rows = await page.locator('.analysis-card[aria-label="参数对比"] tbody tr').count();
        const header = await page.locator('.analysis-card[aria-label="参数对比"] thead').innerText().catch(() => '');
        const tableText = await cardText(page, '参数对比');
        record(
            'C9',
            '参数对比（同一物理量按参数变体取游标读数，表头带单位）',
            stCompare.compareMode && stCompare.compareCount >= 2 && rows >= 2 && /（\S+）/.test(header),
            `compareMode=${stCompare.compareMode} · 变体 ${stCompare.compareCount} 组 · 行 ${rows} · 表头「${header.replace(/\s+/g, ' ')}」 · 数据「${tableText.split('\n').slice(2, 8).join(' ')}」`
        );
        await closeDrawer(page);
        await page.evaluate(() => {
            const s = window.__physvisStore.getState();
            if (s.compareMode) s.toggleCompareMode();
        });
        await page.waitForTimeout(400);
        await openAnalysis(page);
    } catch (error) {
        record('C9', '参数对比', false, String(error).slice(0, 250));
    }

    // ---------- 10 理论值 / 实验值对照 ----------
    try {
        const theoryText = await cardText(page, '理论与实验值对比');
        const rows = await page.locator('.analysis-card[aria-label="理论与实验值对比"] tbody tr').count();
        const autoRows = /飞行时间|射程|周期|速度/.test(theoryText);
        const readoutNow = await cardText(page, '任意位置读数');
        const measuredNow = num(readoutNow, /水平位移（m）\s*([-\d.e+]+)\s*m/);
        await page.locator('.analysis-manual-theory input').nth(0).fill(String(Number((measuredNow * 1.1).toFixed(6))));
        await page.locator('.analysis-manual-theory input').nth(1).fill('m');
        await page.waitForTimeout(450);
        const manualText = await page.locator('.analysis-manual-theory').innerText();
        const manualErr = num(manualText, /相对误差 ([\d.]+)%/);
        record(
            'C10',
            '理论值 / 实验值对照（自动预设 + 手动输入，判定带容差）',
            rows >= 1 && autoRows && /✓ 符合|⚠ 偏差偏大/.test(theoryText) && /相对误差/.test(manualText) && Math.abs(manualErr - 10) < 1.5,
            `预设行 ${rows}「${theoryText.replace(/\s+/g, ' ').slice(0, 110)}」· 手动理论值 = 读数 ${measuredNow}×1.1 → 相对误差 ${manualErr}%`
        );
        await page.locator('.analysis-manual-theory input').nth(0).fill('');
    } catch (error) {
        record('C10', '理论值 / 实验值对照', false, String(error).slice(0, 220));
    }

    // ---------- 11 CSV 导出 ----------
    try {
        const fitText = await cardText(page, '线性拟合');
        const kUi = num((fitText.split('水平位移')[1] ?? ''), /k = ([-\d.]+)/);
        const [download] = await Promise.all([
            page.waitForEvent('download', { timeout: 20000 }),
            page.locator('.analysis-actions .btn', { hasText: '导出 CSV' }).click()
        ]);
        const file = path.join(CSV_DIR, download.suggestedFilename());
        await download.saveAs(file);
        const raw = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
        const lines = raw.split(/\r?\n/);
        const checks = {
            元信息: /^# 实验数据分析导出/m.test(raw) && /^# scene: projectile$/m.test(raw),
            表头带单位: /项目,物理量,数值,单位,备注/.test(raw) && /曲线 x_t/.test(raw) && /时间 \(s\),水平位移 \(m\)/.test(raw),
            分析结果: /两点差值/.test(raw) && /割线斜率/.test(raw) && /曲线积分/.test(raw) && /线性拟合/.test(raw),
            理论对照: /理论值 \/ 实验值对照/.test(raw),
            原始曲线: (raw.match(/^# === 曲线 /gm) ?? []).length >= 2,
            与UI一致: raw.includes(String(kUi))
        };
        fs.writeFileSync(path.join(CSV_DIR, 'csv-head.txt'), lines.slice(0, 22).join('\n'));
        record(
            'C11',
            'CSV 导出（落盘 + 表头/单位 + 原始曲线 + 与 UI 交叉一致）',
            Object.values(checks).every(Boolean),
            `${path.basename(file)} · ${fs.statSync(file).size}B · ${lines.length} 行 · 检查 ${JSON.stringify(checks)}`
        );
    } catch (error) {
        record('C11', 'CSV 导出', false, String(error).slice(0, 220));
    }

    // ---------- 12 截图导出 ----------
    try {
        const [download] = await Promise.all([
            page.waitForEvent('download', { timeout: 20000 }),
            page.locator('.analysis-actions .btn', { hasText: '导出截图' }).click()
        ]);
        const file = path.join(PNG_DIR, download.suggestedFilename());
        await download.saveAs(file);
        const info = inspectPng(file);
        const note = await page.locator('.analysis-note').innerText().catch(() => '');
        const boardFile = path.join(PNG_DIR, 'board-reference.png');
        await page.locator('.stage-viewport canvas').first().screenshot({ path: boardFile }).catch(() => undefined);
        const boardBox = await page.locator('.stage-viewport canvas').first().boundingBox();
        const boardInfo = fs.existsSync(boardFile) ? inspectPng(boardFile) : null;
        const exportedBoard = /_board\.png$/.test(download.suggestedFilename());
        record(
            'C12',
            '实验截图导出（2D 板书 PNG）',
            exportedBoard,
            `导出 ${path.basename(file)} ${info.width}×${info.height} 颜色 ${info.distinct} · 实际板画布 ${boardInfo ? `${boardInfo.width}×${boardInfo.height}` : `${Math.round(boardBox?.width ?? 0)}×${Math.round(boardBox?.height ?? 0)}`} · 提示「${note}」→ ${exportedBoard ? '导出板书' : '回退导出分析图表（未见 2D 板书）'}`
        );
    } catch (error) {
        record('C12', '截图导出', false, String(error).slice(0, 220));
    }

    // ---------- 越界读数（不夹取端点） ----------
    try {
        const cursorInput = page.locator('input.analysis-number[aria-label^="游标"]').first();
        const max = await page.evaluate(() => {
            const el = document.querySelector('input[aria-label="游标位置"]');
            return el ? Number(el.getAttribute('max')) : NaN;
        });
        await cursorInput.fill(String(Number((max + 1).toFixed(3))));
        await page.waitForTimeout(450);
        const readout = await cardText(page, '任意位置读数');
        record(
            'C4b',
            '读数越界（UI 观察）',
            /越界/.test(readout),
            `游标设为 ${max + 1}s（超上界）→ 「${readout.replace(/\s+/g, ' ').slice(0, 90)}」；游标被 view 夹取到端点，故 UI 不可达「越界」，该分支由 chart-analysis.test.ts 单测覆盖`
        );
    } catch (error) {
        record('C4b', '越界读数附加观察', false, String(error).slice(0, 140));
    }

    record('控制台', '分析侧全程无 console error', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));

    await browser.close();
    fs.writeFileSync(path.join(OUT, 'analysis-results.json'), JSON.stringify({ baseUrl: BASE_URL, params: st0.params, vxTheory, results }, null, 2));
    const fail = results.filter(r => !r.ok).length;
    console.log(`\n汇总：${results.length - fail}/${results.length} 通过`);
    process.exit(fail ? 1 : 0);
}

main().catch(error => {
    console.error(error);
    process.exit(1);
});
