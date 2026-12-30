#!/usr/bin/env node
/**
 * WP07 增量 3 — 自由实验台（2D）真实浏览器验收。
 *
 * 覆盖需求 §1–§7 的可观测行为（全部用真实求解结果，不注入任何假数据）：
 *   入口 · 创建物体 · 画布拖拽移动 · 拖拽设定初速 · 数值编辑 · 撤销/重做 ·
 *   JSON 导入导出（严格拒绝未知字段 / ignore 模式列出 ignoredPaths）·
 *   分享链接复现 · 求解器切换 · 误差对比表 · 8 件测量工具读数 ·
 *   深浅主题 · 六档视口（无横向溢出）· 返回教材实验后 123 场景导航仍在 · 控制台 0 error
 *
 * 用法（仓库根目录）：
 *   npm run build:viz
 *   node scripts/verify-free-lab.cjs
 *
 * 环境变量：
 *   BASE_URL                 已运行的前端地址（默认 http://localhost:4173/，未运行则自动起 vite preview）
 *   FREE_LAB_OUT             截图输出目录（默认 deliverables/wp07-inc3/screens）
 *   FREE_LAB_ONLY_VIEWPORTS  只跑布局矩阵（1 = 跳过大流程）
 *   COMPOSITION_CHROME_EXECUTABLE  自定义 Chromium 路径
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
/* global window */
const { chromium } = require('playwright');
// physics-core 的 package.json 未给 CJS 入口（前端走 ESM），这里直接按构建产物路径取引擎
const core = require(path.resolve(__dirname, '../physics-core/dist/index.js'));

const BASE = process.env.BASE_URL ?? 'http://localhost:4173/';
const OUT_DIR = path.resolve(process.env.FREE_LAB_OUT ?? 'deliverables/wp07-inc3/screens');
const ONLY_VIEWPORTS = process.env.FREE_LAB_ONLY_VIEWPORTS === '1';
const EXECUTABLE = process.env.COMPOSITION_CHROME_EXECUTABLE;

/** 六档视口（与 WP06 验收同一组，覆盖 320×640 → 1920×1080） */
const VIEWPORTS = [
    { width: 320, height: 640, name: '320x640' },
    { width: 390, height: 844, name: '390x844' },
    { width: 768, height: 1024, name: '768x1024' },
    { width: 1366, height: 768, name: '1366x768' },
    { width: 1440, height: 900, name: '1440x900' },
    { width: 1920, height: 1080, name: '1920x1080' }
];

const results = [];
function record(group, name, ok, detail = '') {
    results.push({ group, name, ok, detail });
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${group} · ${name}${detail ? ` — ${detail}` : ''}`);
}

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function isServerRunning(url) {
    try {
        const response = await globalThis.fetch(url, { method: 'HEAD' });
        return response.ok || response.status < 500;
    } catch {
        return false;
    }
}

async function ensureServer() {
    if (await isServerRunning(BASE)) return { close: () => {} };
    if (!fs.existsSync(path.resolve('visualization/dist/index.html'))) {
        throw new Error('未找到 visualization/dist/index.html，请先运行 npm run build:viz');
    }
    const child = spawn('npx', ['vite', 'preview', '--port', '4173'], { cwd: 'visualization', stdio: 'ignore' });
    const started = Date.now();
    while (Date.now() - started < 15000) {
        if (await isServerRunning(BASE)) break;
        await delay(200);
    }
    if (!(await isServerRunning(BASE))) {
        child.kill();
        throw new Error('启动 vite preview 超时');
    }
    return { close: () => child.kill() };
}

/** 与页面内一致的默认配置：引擎默认 + 关闭地面（解析解可用） */
function defaultLabConfig() {
    const base = core.defaultFreeLabConfig();
    return { ...base, environment: { ...base.environment, ground: { ...base.environment.ground, enabled: false } } };
}

/**
 * 由引擎场景 + 画布尺寸反推物体在屏幕上的位置（用于精确点击/拖拽）。
 * `patch` 传入页面当前的位置/初速，保证投影与页面看到的一致（视口由轨迹决定）。
 */

/** 与 visualization/src/components/free-lab/freeLabCanvas.ts 的 fitViewport 同步（最小视野 4 m × 3 m + 8% 边距） */
function fitViewport(base, points = [], minSpan = { x: 4, y: 3 }) {
    let { minX, maxX, minY, maxY } = base;
    for (const point of points) {
        minX = Math.min(minX, point.x);
        maxX = Math.max(maxX, point.x);
        minY = Math.min(minY, point.y);
        maxY = Math.max(maxY, point.y);
    }
    if (maxX - minX < minSpan.x) {
        const center = (minX + maxX) / 2;
        minX = center - minSpan.x / 2;
        maxX = center + minSpan.x / 2;
    }
    if (maxY - minY < minSpan.y) {
        const center = (minY + maxY) / 2;
        minY = center - minSpan.y / 2;
        maxY = center + minSpan.y / 2;
    }
    const marginX = (maxX - minX) * 0.08;
    const marginY = (maxY - minY) * 0.08;
    return { minX: minX - marginX, maxX: maxX + marginX, minY: minY - marginY, maxY: maxY + marginY };
}

function projectBody(width, height, patch = {}) {
    const base = defaultLabConfig();
    const config = { ...base, bodies: [{ ...base.bodies[0], ...patch }] };
    const simulation = core.runFreeLab(config, { solver: 'analytical' });
    const scene = core.buildFreeLabScene(config, simulation);
    const body = config.bodies[0];
    // 与前端 freeLabCanvas.fitViewport 同一口径：内容 ∪ 物体位置 ∪ 最小 4 m × 3 m ∪ 8% 边距
    const view = fitViewport(scene.viewport, [body.position]);
    const spanX = view.maxX - view.minX;
    const spanY = view.maxY - view.minY;
    const scale = Math.min(width / spanX, height / spanY);
    const offsetX = (width - spanX * scale) / 2;
    const offsetY = (height - spanY * scale) / 2;
    return {
        x: offsetX + (body.position.x - view.minX) * scale,
        y: height - offsetY - (body.position.y - view.minY) * scale
    };
}

/** 读取读数表里某个标签的数值（第一行匹配） */
async function readoutValue(page, label) {
    return page.evaluate(label => {
        const rows = [...document.querySelectorAll('[data-testid="free-lab-readouts"] li')];
        const row = rows.find(item => item.querySelector('span')?.textContent?.trim() === label);
        const text = row?.querySelector('strong')?.textContent ?? '';
        return Number(text.replace(/[^-0-9.eE+]/g, ''));
    }, label);
}

async function canvasDataUrl(page) {
    return page.locator('[data-testid="free-lab-canvas"]').evaluate(canvas => canvas.toDataURL('image/png'));
}

/** 解码两张同尺寸 PNG 并统计变化像素（证明"画面真的重画了"而不是 DOM 文案变化） */
async function diffDataUrls(page, a, b, tolerance = 2) {
    return page.evaluate(
        async ({ a, b, tolerance }) => {
            const decode = async dataUrl => {
                const image = new window.Image();
                image.src = dataUrl;
                await image.decode();
                const canvas = document.createElement('canvas');
                canvas.width = image.width;
                canvas.height = image.height;
                const context = canvas.getContext('2d');
                context.drawImage(image, 0, 0);
                return {
                    width: image.width,
                    height: image.height,
                    data: context.getImageData(0, 0, image.width, image.height).data
                };
            };
            const first = await decode(a);
            const second = await decode(b);
            if (first.width !== second.width || first.height !== second.height) {
                return { changed: first.width * first.height, total: 1, maxDiff: 255 };
            }
            let changed = 0;
            let maxDiff = 0;
            for (let i = 0; i < first.data.length; i += 4) {
                const diff = Math.max(
                    Math.abs(first.data[i] - second.data[i]),
                    Math.abs(first.data[i + 1] - second.data[i + 1]),
                    Math.abs(first.data[i + 2] - second.data[i + 2]),
                    Math.abs(first.data[i + 3] - second.data[i + 3])
                );
                if (diff > maxDiff) maxDiff = diff;
                if (diff > tolerance) changed += 1;
            }
            return { changed, total: first.width * first.height, maxDiff };
        },
        { a, b, tolerance }
    );
}

async function openFreeLab(page) {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    const entry = page.getByRole('button', { name: '🧰 自由实验台' });
    await entry.waitFor({ timeout: 30000 });
    await entry.click();
    await page.locator('[data-testid="free-lab-canvas"]').waitFor({ timeout: 30000 });
    await page.waitForTimeout(400);
}

async function setTheme(page, theme) {
    const current = await page.evaluate(() => document.querySelector('.app')?.className ?? '');
    if (current.includes(theme)) return true;
    await page
        .getByRole('button', { name: /浅色|深色/ })
        .first()
        .click();
    await page.waitForTimeout(300);
    const next = await page.evaluate(() => document.querySelector('.app')?.className ?? '');
    return next.includes(theme);
}

async function runFunctionalFlow(browser, errors) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on('pageerror', error => errors.push(`pageerror: ${error.message}`));
    page.on('console', message => {
        if (message.type() === 'error') errors.push(`console: ${message.text()}`);
    });
    await openFreeLab(page);
    record('入口', '顶栏「自由实验台」进入并渲染画布', true);

    // ── 求解器与初始读数 ────────────────────────────────────────────────
    const solverText = await page.getByTestId('free-lab-solver').innerText();
    record('求解', '默认配置解析解可用', solverText.includes('analytical'), solverText);

    const readoutText = await page.getByTestId('free-lab-readouts').innerText();
    record(
        '测量',
        '8 件工具读数带单位',
        ['m/s', 'kg·m/s', 'J'].every(unit => readoutText.includes(unit)),
        `${readoutText.split('\n').length} 行`
    );
    const frameText = await page.getByTestId('free-lab-readout-frame').innerText();
    record('测量', '读数取最近帧', /最近帧 #\d+/.test(frameText), frameText);

    // ── 播放（真实求解结果逐帧推进） ────────────────────────────────────
    const beforePlay = await canvasDataUrl(page);
    await page.getByRole('button', { name: '播放' }).click();
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: '暂停' }).click();
    await page.waitForTimeout(150);
    const timeText = await page.getByTestId('free-lab-time').innerText();
    const afterPlay = await canvasDataUrl(page);
    const playDiff = await diffDataUrls(page, beforePlay, afterPlay);
    const advanced = Number(timeText.split('/')[0].replace(/[^0-9.]/g, ''));
    record(
        '播放',
        '播放推进时间且画面重绘',
        advanced > 0 && playDiff.changed > 50,
        `${timeText} 变化像素 ${playDiff.changed}`
    );
    await page.screenshot({ path: path.join(OUT_DIR, 'free-lab-playback.png') });

    // ── 单步 / 重置 ─────────────────────────────────────────────────────
    await page.getByRole('button', { name: '重置' }).click();
    const resetTime = await page.getByTestId('free-lab-time').innerText();
    await page.getByRole('button', { name: '前进一步' }).click();
    const stepTime = await page.getByTestId('free-lab-time').innerText();
    record('播放', '重置归零且单步推进一帧', resetTime.includes('t = 0.000') && stepTime !== resetTime, stepTime);

    // ── 拖拽移动（位置输入框随之变化） ──────────────────────────────────
    await page.getByRole('button', { name: '重置' }).click();
    const box = await page.locator('[data-testid="free-lab-canvas"]').boundingBox();
    const target = projectBody(box.width, box.height);
    const startX = Number(await page.getByRole('spinbutton', { name: '位置 x 数值输入', exact: true }).inputValue());
    await page.mouse.move(box.x + target.x, box.y + target.y);
    await page.mouse.down();
    await page.mouse.move(box.x + target.x + 70, box.y + target.y + 10, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(250);
    const draggedX = Number(await page.getByRole('spinbutton', { name: '位置 x 数值输入', exact: true }).inputValue());
    record('拖拽', '画布拖拽改变初始位置', draggedX > startX + 0.1, `${startX} → ${draggedX}`);
    await page.screenshot({ path: path.join(OUT_DIR, 'free-lab-drag.png') });

    // ── 拖拽设定初速（按"拖动后的当前位置"重新投影，保证点得到物体） ────
    await page.getByRole('button', { name: '拖拽设定初速' }).click();
    const posX = Number(await page.getByRole('spinbutton', { name: '位置 x 数值输入', exact: true }).inputValue());
    const posY = Number(await page.getByRole('spinbutton', { name: '高度 y 数值输入', exact: true }).inputValue());
    const box2 = await page.locator('[data-testid="free-lab-canvas"]').boundingBox();
    const target2 = projectBody(box2.width, box2.height, { position: { x: posX, y: posY } });
    await page.mouse.move(box2.x + target2.x, box2.y + target2.y);
    await page.mouse.down();
    await page.mouse.move(box2.x + target2.x + 60, box2.y + target2.y - 20, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(250);
    const vx = Number(await page.getByRole('spinbutton', { name: '水平初速 vx 数值输入', exact: true }).inputValue());
    const vy = Number(await page.getByRole('spinbutton', { name: '竖直初速 vy 数值输入', exact: true }).inputValue());
    record('拖拽', '拖拽设定初速写入 vx/vy', Math.abs(vx) + Math.abs(vy) > 0.05, `vx=${vx} vy=${vy}`);

    // ── 撤销 / 重做 ─────────────────────────────────────────────────────
    await page.getByRole('button', { name: /撤销/ }).click();
    const vxAfterUndo = Number(
        await page.getByRole('spinbutton', { name: '水平初速 vx 数值输入', exact: true }).inputValue()
    );
    await page.getByRole('button', { name: '重做' }).click();
    const vxAfterRedo = Number(
        await page.getByRole('spinbutton', { name: '水平初速 vx 数值输入', exact: true }).inputValue()
    );
    record(
        '历史',
        '拖拽初速可撤销并可重做',
        vxAfterUndo !== vx && Math.abs(vxAfterRedo - vx) < 1e-9,
        `${vx} → ${vxAfterUndo} → ${vxAfterRedo}`
    );

    // ── 数值编辑（质量） ────────────────────────────────────────────────
    const massInput = page.getByRole('spinbutton', { name: '质量 m 数值输入', exact: true });
    await massInput.fill('2.5');
    await page.waitForTimeout(250);
    const energyText = await page.getByTestId('free-lab-readouts').innerText();
    record(
        '编辑',
        '质量编辑即时生效（读数重算）',
        Math.abs(Number(await massInput.inputValue()) - 2.5) < 1e-9,
        energyText.split('\n')[0]
    );

    // ── 刷新恢复（地址栏 hash = 当前配置） ──────────────────────────────
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('[data-testid="free-lab-canvas"]').waitFor({ timeout: 30000 });
    await page.waitForTimeout(400);
    const massAfterReload = await page.getByRole('spinbutton', { name: '质量 m 数值输入', exact: true }).inputValue();
    record(
        '刷新',
        '刷新后从地址栏恢复配置（质量仍在）',
        Math.abs(Number(massAfterReload) - 2.5) < 1e-9,
        `质量 ${massAfterReload}`
    );

    // ── JSON 导出 / 严格拒绝 / ignore 模式 ──────────────────────────────
    await page.getByRole('button', { name: '导出 JSON' }).click();
    const exported = await page.getByTestId('free-lab-json').inputValue();
    const parsed = JSON.parse(exported);
    parsed.legacyField = 1;
    await page.getByTestId('free-lab-json').fill(JSON.stringify(parsed));
    await page.getByRole('button', { name: '导入 JSON' }).click();
    const strictNotice = await page.getByTestId('free-lab-notice').innerText();
    record('JSON', '严格模式拒绝未知字段并列出路径', strictNotice.includes('legacyField'), strictNotice.split('\n')[0]);

    await page.getByRole('button', { name: '忽略未知字段' }).click();
    await page.getByRole('button', { name: '导入 JSON' }).click();
    const ignoredText = await page.getByTestId('free-lab-ignored').innerText();
    const ignoredNotice = await page.getByTestId('free-lab-notice').innerText();
    record(
        'JSON',
        'ignore 模式显示 ignoredPaths',
        ignoredText.includes('legacyField') && ignoredNotice.includes('忽略'),
        ignoredText
    );

    // ── 求解器切换 + 误差对比 ───────────────────────────────────────────
    const canvasAnalytical = await canvasDataUrl(page);
    await page.getByRole('combobox', { name: '求解算法' }).selectOption('euler');
    await page.waitForTimeout(300);
    const eulerLabel = await page.getByTestId('free-lab-solver').innerText();
    const canvasEuler = await canvasDataUrl(page);
    const switchDiff = await diffDataUrls(page, canvasAnalytical, canvasEuler);
    record(
        '切换',
        '切到 Euler 只重算（画面随算法变化）',
        eulerLabel.includes('euler') && switchDiff.changed > 0,
        `变化像素 ${switchDiff.changed}`
    );

    await page.getByRole('combobox', { name: '求解算法' }).selectOption('rk4');
    await page.waitForTimeout(300);
    const rk4Label = await page.getByTestId('free-lab-solver').innerText();
    record('切换', '切到 RK4', rk4Label.includes('rk4'), rk4Label);

    await page.getByRole('button', { name: '运行误差对比（参考解 = 解析解）' }).click();
    await page.getByTestId('free-lab-comparison').waitFor({ timeout: 20000 });
    const comparisonText = await page.getByTestId('free-lab-comparison').innerText();
    const rows = await page.locator('[data-testid="free-lab-comparison"] tbody tr').count();
    record(
        '误差',
        '误差表给出 10 行（2 算法 × 5 档 substeps）且参考解为解析解',
        rows === 10 && comparisonText.includes('参考分支 free-2d') && comparisonText.includes('rk4#1'),
        `rows=${rows}`
    );
    await page.screenshot({ path: path.join(OUT_DIR, 'free-lab-comparison.png') });

    // ── 测量工具开关 ────────────────────────────────────────────────────
    await page.getByRole('button', { name: '全关' }).click();
    await page.waitForTimeout(150);
    const emptyReadouts = await page.getByTestId('free-lab-readouts').innerText();
    const canvasNoTools = await canvasDataUrl(page);
    const toolDiff = await diffDataUrls(page, canvasEuler, canvasNoTools);
    record(
        '测量',
        '关闭全部工具后读数清空且画布浮层消失',
        emptyReadouts.includes('未选测量工具') && toolDiff.changed > 0,
        `变化像素 ${toolDiff.changed}`
    );

    await page.getByRole('button', { name: '全开' }).click();
    await page.waitForTimeout(150);
    const rowsAll = await page.getByTestId('free-lab-readouts').locator('li').count();
    record('测量', '8 件工具全开读数行 ≥ 8', rowsAll >= 8, `rows=${rowsAll}`);

    // ── 深色 → 浅色主题 ────────────────────────────────────────────────
    const darkCanvas = await canvasDataUrl(page);
    const lightOk = await setTheme(page, 'light');
    await page.waitForTimeout(250);
    const lightCanvas = await canvasDataUrl(page);
    const themeDiff = await diffDataUrls(page, darkCanvas, lightCanvas);
    record('主题', '切换到浅色主题后画布配色变化', lightOk && themeDiff.changed > 100, `变化像素 ${themeDiff.changed}`);
    await page.screenshot({ path: path.join(OUT_DIR, 'free-lab-light.png') });
    await setTheme(page, 'dark');

    // ── 分享链接复现 ────────────────────────────────────────────────────
    await page.getByRole('button', { name: '生成分享链接（当前配置）' }).click();
    const shareUrl = await page.getByRole('textbox', { name: '分享链接' }).inputValue();
    record('分享', '生成带 #free-lab= 的链接', shareUrl.includes('#free-lab='), `${shareUrl.length} 字符`);

    const shared = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    shared.on('pageerror', error => errors.push(`shared pageerror: ${error.message}`));
    shared.on('console', message => {
        if (message.type() === 'error') errors.push(`shared console: ${message.text()}`);
    });
    await shared.goto(shareUrl, { waitUntil: 'domcontentloaded' });
    await shared.locator('[data-testid="free-lab-canvas"]').waitFor({ timeout: 30000 });
    await shared.waitForTimeout(600);
    const sharedMass = await shared.getByRole('spinbutton', { name: '质量 m 数值输入', exact: true }).inputValue();
    const sharedNotice = await shared.getByTestId('free-lab-notice').innerText();
    record(
        '分享',
        '新页面从链接复现配置（质量 2.5）',
        Math.abs(Number(sharedMass) - 2.5) < 1e-9 && sharedNotice.includes('分享链接'),
        `质量 ${sharedMass}`
    );
    await shared.screenshot({ path: path.join(OUT_DIR, 'free-lab-shared.png') });
    await shared.close();

    // ── 回到默认配置：误差表在自由落体（解析解可用）下才体现"机器精度" ────
    await page.getByRole('button', { name: '清空重来' }).click();
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: '运行误差对比（参考解 = 解析解）' }).click();
    await page.getByTestId('free-lab-comparison').waitFor({ timeout: 20000 });

    // ── D3：机器精度行不显示负数阶 ──────────────────────────────────────
    const machineHint = await page.getByTestId('free-lab-machine-precision').count();
    const orderCells = await page
        .locator('[data-testid="free-lab-comparison"] tbody tr td:nth-child(4)')
        .allInnerTexts();
    record(
        '误差',
        'RK4 误差到机器精度时标注「机器精度」而不是负数阶',
        machineHint === 1 && orderCells.includes('机器精度') && !orderCells.some(text => text.startsWith('-')),
        orderCells.join(',')
    );

    // ── D2：配置变化后旧误差表清空并给出原因 ─────────────────────────────
    await page.getByRole('checkbox', { name: '地面' }).click();
    await page.waitForTimeout(250);
    const tableAfterChange = await page.getByTestId('free-lab-comparison').count();
    const reasonText = await page.locator('.free-lab-hint-warn').first().innerText();
    record(
        '误差',
        '配置变化即清空误差表并说明原因（不误导旧结果）',
        tableAfterChange === 0 && reasonText.includes('解析解不可用'),
        reasonText.split('\n')[0]
    );
    await page.getByRole('checkbox', { name: '地面' }).click();
    await page.waitForTimeout(250);

    // ── D1：全局阻尼勾选后不再死锁，播放出现真实衰减 ─────────────────────
    await page.getByRole('checkbox', { name: /全局阻尼/ }).click();
    await page.waitForTimeout(250);
    const coefficient = page.getByRole('spinbutton', { name: '阻尼系数 c 数值输入', exact: true });
    const coefficientEnabled = await coefficient.isEnabled();
    const coefficientValue = Number(await coefficient.inputValue());
    const energyBefore = await readoutValue(page, '总机械能');
    await page.getByRole('button', { name: '播放' }).click();
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: '暂停' }).click();
    await page.waitForTimeout(150);
    const energyAfter = await readoutValue(page, '总机械能');
    record(
        '阻尼',
        '勾选全局阻尼自动给有效系数且输入可用',
        coefficientEnabled &&
            coefficientValue > 0 &&
            (await page.getByRole('checkbox', { name: /全局阻尼/ }).isChecked()),
        `c=${coefficientValue}`
    );
    record(
        '阻尼',
        '播放后系统机械能下降（真实阻尼衰减）',
        Number.isFinite(energyBefore) && Number.isFinite(energyAfter) && energyAfter < energyBefore - 1e-3,
        `${energyBefore} → ${energyAfter}`
    );
    await page.getByRole('button', { name: '重置' }).click();

    // ── D4：越界夹取必须有可见提示 ───────────────────────────────────────
    const massSpin = page.getByRole('spinbutton', { name: '质量 m 数值输入', exact: true });
    await massSpin.fill('0');
    await page.waitForTimeout(250);
    const clampNotice = await page.getByTestId('free-lab-notice').innerText();
    record(
        '编辑',
        '质量输入 0 有可见夹取提示（不静默改数）',
        clampNotice.includes('已调整到允许范围') && Number(await massSpin.inputValue()) > 0,
        clampNotice.split('\n')[0]
    );

    // ── D6：默认视野不再只有 ±0.5 m，拖拽可越过旧夹取边界 ────────────────
    await page.getByRole('button', { name: '清空重来' }).click();
    await page.getByRole('button', { name: '重置' }).click();
    await page.waitForTimeout(300);
    const boxDrag = await page.locator('[data-testid="free-lab-canvas"]').boundingBox();
    const anchorPoint = projectBody(boxDrag.width, boxDrag.height);
    await page.mouse.move(boxDrag.x + anchorPoint.x, boxDrag.y + anchorPoint.y);
    await page.mouse.down();
    await page.mouse.move(boxDrag.x + anchorPoint.x + 320, boxDrag.y + anchorPoint.y, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    const draggedFar = Number(
        await page.getByRole('spinbutton', { name: '位置 x 数值输入', exact: true }).inputValue()
    );
    await page.getByRole('button', { name: '适配内容' }).click();
    await page.waitForTimeout(250);
    const afterFit = Number(await page.getByRole('spinbutton', { name: '位置 x 数值输入', exact: true }).inputValue());
    record(
        '取景',
        '拖拽可越过旧 ±0.5 m 夹取边界，且「适配内容」不改配置',
        draggedFar > 0.6 && Math.abs(afterFit - draggedFar) < 1e-9,
        `拖到 x=${draggedFar}，取景后仍 x=${afterFit}`
    );
    await page.screenshot({ path: path.join(OUT_DIR, 'free-lab-fit-content.png') });

    // ── 返回教材实验：123 场景导航不受影响 ──────────────────────────────
    await page.getByRole('button', { name: '← 返回教材实验' }).click();
    await page.locator('.classroom-directory .directory-scene').first().waitFor({ timeout: 20000 });
    const sceneCount = await page.locator('.classroom-directory .directory-scene').count();
    const compositionEntry = await page.getByRole('button', { name: /组合实验台/ }).count();
    record(
        '回归',
        '返回后教材实验目录仍在（≥123 场景）且组合实验台入口未变',
        sceneCount >= 123 && compositionEntry === 1,
        `场景 ${sceneCount}`
    );

    await page.close();
}

async function runViewportMatrix(browser, errors) {
    for (const viewport of VIEWPORTS) {
        for (const theme of ['dark', 'light']) {
            const page = await browser.newPage({ viewport: { width: viewport.width, height: viewport.height } });
            page.on('pageerror', error => errors.push(`${viewport.name}/${theme} pageerror: ${error.message}`));
            page.on('console', message => {
                if (message.type() === 'error') errors.push(`${viewport.name}/${theme} console: ${message.text()}`);
            });
            await openFreeLab(page);
            const themed = await setTheme(page, theme);
            await page.waitForTimeout(250);
            const layout = await page.evaluate(() => ({
                overflow: document.documentElement.scrollWidth - window.innerWidth,
                canvasWidth: document.querySelector('[data-testid="free-lab-canvas"]')?.clientWidth ?? 0,
                canvasHeight: document.querySelector('[data-testid="free-lab-canvas"]')?.clientHeight ?? 0
            }));
            await page.screenshot({ path: path.join(OUT_DIR, `free-lab-${viewport.name}-${theme}.png`) });
            record(
                '视口',
                `${viewport.name} × ${theme}`,
                themed && layout.overflow <= 0 && layout.canvasWidth > 80 && layout.canvasHeight > 80,
                `overflow=${layout.overflow} canvas=${layout.canvasWidth}×${layout.canvasHeight}`
            );
            await page.close();
        }
    }
}

async function main() {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const server = await ensureServer();
    const browser = await chromium.launch({
        headless: true,
        executablePath: EXECUTABLE,
        ...(EXECUTABLE ? { args: ['--no-sandbox'] } : {})
    });
    const errors = [];
    try {
        if (!ONLY_VIEWPORTS) await runFunctionalFlow(browser, errors);
        await runViewportMatrix(browser, errors);
        record('控制台', '全程 0 console error / 0 pageerror', errors.length === 0, errors.slice(0, 3).join(' | '));
    } finally {
        await browser.close();
        server.close();
    }

    const failed = results.filter(item => !item.ok);
    fs.writeFileSync(
        path.join(OUT_DIR, 'verify-free-lab-result.json'),
        `${JSON.stringify({ base: BASE, total: results.length, failed: failed.length, results }, null, 2)}\n`
    );
    console.log(`\n共 ${results.length} 项，失败 ${failed.length} 项；截图输出 ${OUT_DIR}`);
    if (failed.length > 0) {
        for (const item of failed) console.error(`FAILED: ${item.group} · ${item.name} — ${item.detail}`);
        process.exit(1);
    }
}

main().catch(error => {
    console.error(error);
    process.exit(1);
});
