/**
 * WP06 教学与分析闭环 — 真实浏览器六档视口 × 深浅主题验收。
 *
 * 覆盖：
 *   - 分析工具面板（多物理量联动、读数/差值/斜率/积分/拟合/理论对照卡片、缩放提示）
 *   - 课堂 12 段流程（选择器 12 项、观察现象关键帧、数据记录写入）
 *
 * 用法（仓库根目录，需先起 preview）：
 *   BASE_URL=http://localhost:4317/ node scripts/verify-wp06-ui.cjs
 *   WP06_BEFORE=1 BASE_URL=... node scripts/verify-wp06-ui.cjs   # 旧版基线对比
 *   WP06_OUT=deliverables/wp06/screens-before WP06_SUFFIX=-before ...
 *
 * 环境变量：
 *   BASE_URL       已运行的前端地址（默认 http://localhost:4317/）
 *   WP06_OUT       截图输出目录（默认 deliverables/wp06/screens-after）
 *   WP06_SUFFIX    文件名后缀
 *   WP06_BEFORE    置 1 = 旧版基线（只拍 5 段教案与图表）
 *   WP06_THEMES    逗号分隔主题（默认 dark,light）
 *   WP06_VIEWPORTS 逗号分隔 "w x h"（默认六档）
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
/* global MouseEvent */

const ROOT = process.cwd();
const BASE_URL = process.env.BASE_URL ?? 'http://localhost:4317/';
const OUT_DIR = path.resolve(ROOT, process.env.WP06_OUT ?? 'deliverables/wp06/screens-after');
const SUFFIX = process.env.WP06_SUFFIX ?? '';
const BEFORE = process.env.WP06_BEFORE === '1';
const THEMES = (process.env.WP06_THEMES ?? 'dark,light')
    .split(',')
    .map(item => item.trim())
    .filter(Boolean);
const VIEWPORTS = (process.env.WP06_VIEWPORTS ?? '320x640,390x844,768x1024,1366x768,1440x900,1920x1080')
    .split(',')
    .map(item => item.trim())
    .filter(Boolean)
    .map(item => {
        const [width, height] = item.split('x').map(Number);
        return { width, height };
    });

const SCENE_NAME = '抛体运动 (平抛+斜抛)';

const results = [];
function record(group, name, ok, detail = '') {
    results.push({ group, name, ok, detail });
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${group} · ${name}${detail ? ` — ${detail}` : ''}`);
}

async function setTheme(page, theme) {
    const readClass = () => page.evaluate(() => document.querySelector('.app')?.className ?? '');
    if ((await readClass()).includes(theme)) return true;
    // 生产构建不暴露 store，直接点顶栏主题按钮（深色显示「☀ 浅色」，浅色显示「🌙 深色」）
    const toggle = page.getByRole('button', { name: /浅色|深色/ }).first();
    if ((await toggle.count()) > 0) await toggle.click();
    await page.waitForTimeout(350);
    return (await readClass()).includes(theme);
}

async function openScene(page, name) {
    const trigger = page.locator('.directory-drawer-trigger');
    if (await trigger.isVisible().catch(() => false)) {
        await trigger.click();
        await page.waitForSelector('.directory-drawer-panel .directory-scene', { timeout: 15000 });
        await page.locator('.directory-drawer-panel .directory-scene').evaluateAll((elements, target) => {
            const element = elements.find(item => (item.querySelector('span')?.textContent ?? '').trim() === target);
            if (!element) throw new Error(`目录中找不到：${target}`);
            element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        }, name);
    } else {
        await page.locator('.classroom-directory .directory-scene').first().waitFor({ timeout: 15000 });
        await page.locator('.classroom-directory .directory-scene').evaluateAll((elements, target) => {
            const element = elements.find(item => (item.querySelector('span')?.textContent ?? '').trim() === target);
            if (!element) throw new Error(`目录中找不到：${target}`);
            element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        }, name);
    }
    await page.waitForTimeout(700);
}

async function openInspector(page) {
    const reopen = page.locator('.inspector-reopen-btn');
    if (await reopen.isVisible().catch(() => false)) {
        await reopen.click();
        await page.waitForTimeout(250);
    }
    const scriptTab = page.locator('.inspector-tab-btn', { hasText: '课堂教案' });
    if (await scriptTab.isVisible().catch(() => false)) {
        await scriptTab.click();
        await page.waitForTimeout(200);
    }
}

async function openAnalysis(page) {
    await page.locator('.stage-actions .btn', { hasText: '数据/图像' }).first().click();
    await page.waitForSelector('.classroom-data-drawer-wrapper', { timeout: 15000 });
    await page.locator('.data-drawer-tab', { hasText: '分析工具' }).click();
    await page.waitForSelector('.analysis-workbench', { timeout: 15000 });
    await page.waitForTimeout(400);
}

async function prepare(page, theme) {
    await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForSelector('.app', { timeout: 30000 });
    await page.waitForTimeout(450);
    const themed = await setTheme(page, theme);
    await openScene(page, SCENE_NAME);
    return themed;
}

async function capture(page, filename) {
    await page.screenshot({ path: path.join(OUT_DIR, filename), fullPage: false });
}

async function main() {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const browser = await chromium.launch();
    const consoleErrors = [];
    const page = await browser.newPage({ viewport: VIEWPORTS[0] });
    page.on('console', message => {
        if (message.type() === 'error') consoleErrors.push(message.text());
    });
    page.on('pageerror', error => consoleErrors.push(String(error)));

    await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForSelector('.app', { timeout: 30000 });
    await page.waitForTimeout(600);
    record('环境', '前端加载', true, BASE_URL);

    for (const viewport of VIEWPORTS) {
        await page.setViewportSize(viewport);
        await page.waitForTimeout(300);
        const size = `${viewport.width}x${viewport.height}`;
        for (const theme of THEMES) {
            const themed = await prepare(page, theme);
            record('主题', `${size} · ${theme}`, themed);

            // —— 分析工具 ——
            const analysisStep = BEFORE ? '旧版数据抽屉' : '分析工具';
            try {
                if (BEFORE) {
                    await page.locator('.stage-actions .btn', { hasText: '数据/图像' }).first().click();
                    await page.waitForSelector('.classroom-data-drawer-wrapper', { timeout: 15000 });
                    await page.waitForTimeout(400);
                    await capture(page, `data_${size}_${theme}${SUFFIX}.png`);
                    record('分析', `${size} · ${theme} · ${analysisStep}`, true);
                } else {
                    await openAnalysis(page);
                    const cardCount = await page.locator('.analysis-card').count();
                    const hasSvg = (await page.locator('.analysis-chart svg').count()) > 0;
                    const hasUnit = /m\/s|m·s|\bm\b/.test(
                        (await page.locator('.analysis-workbench').innerText()) ?? ''
                    );
                    await capture(page, `analysis_${size}_${theme}${SUFFIX}.png`);
                    // 再滚到读数/差值/拟合/理论对照卡片，留存能力证据
                    await page
                        .locator('.classroom-data-drawer')
                        .evaluate(element => {
                            element.scrollTop = element.scrollHeight;
                        })
                        .catch(() => undefined);
                    await page.waitForTimeout(250);
                    await capture(page, `analysis-cards_${size}_${theme}${SUFFIX}.png`);
                    record(
                        '分析',
                        `${size} · ${theme} · ${analysisStep}`,
                        cardCount >= 7 && hasSvg && hasUnit,
                        `卡片 ${cardCount} · SVG ${hasSvg} · 单位 ${hasUnit}`
                    );
                }
            } catch (error) {
                record('分析', `${size} · ${theme}`, false, String(error).slice(0, 160));
            }

            // —— 课堂教案（重新加载，避免窄屏两层抽屉互相遮挡） ——
            try {
                await prepare(page, theme);
                await openInspector(page);
                await page.waitForSelector('.classroom-script-panel', { timeout: 15000 });
                const select = page.locator('select[aria-label="选择教学段"]');
                const scripted = (await select.count()) > 0;
                if (BEFORE) {
                    await page.waitForTimeout(300);
                    await capture(page, `classroom_${size}_${theme}${SUFFIX}.png`);
                    record('教学', `${size} · ${theme} · 旧版 5 段`, true);
                } else {
                    const options = scripted ? await select.locator('option').count() : 0;
                    if (scripted) {
                        await select.selectOption('6');
                        await page.waitForTimeout(350);
                    }
                    const title = (await page.locator('.classroom-script-panel').innerText()) ?? '';
                    const hasKeyframes = (await page.locator('.teach-keyframe').count()) >= 3;
                    await capture(page, `classroom_${size}_${theme}${SUFFIX}.png`);
                    record(
                        '教学',
                        `${size} · ${theme} · 12 段/观察现象`,
                        options === 12 && hasKeyframes && /观察现象/.test(title),
                        `段数 ${options} · 关键帧 ${hasKeyframes}`
                    );

                    if (viewport.width === 1440) {
                        await select.selectOption('7');
                        await page.waitForTimeout(300);
                        await page.locator('.btn', { hasText: '记录当前参数' }).first().click();
                        await page.waitForTimeout(250);
                        const rows = await page.locator('.teach-record tbody tr').count();
                        await capture(page, `record_${size}_${theme}${SUFFIX}.png`);
                        record('教学', `${size} · ${theme} · 数据记录`, rows >= 1, `记录行 ${rows}`);
                    }
                }
            } catch (error) {
                record('教学', `${size} · ${theme}`, false, String(error).slice(0, 160));
            }
        }
    }

    await browser.close();

    const failures = results.filter(item => !item.ok);
    if (consoleErrors.length) {
        record('控制台', '无 error 日志', false, consoleErrors.slice(0, 3).join(' | ').slice(0, 300));
    } else {
        record('控制台', '无 error 日志', true);
    }

    fs.writeFileSync(
        path.join(OUT_DIR, 'manifest.json'),
        JSON.stringify({ baseUrl: BASE_URL, before: BEFORE, viewports: VIEWPORTS, themes: THEMES, results }, null, 2)
    );
    console.log(`\n汇总：${results.length - failures.length}/${results.length} 通过，截图目录 ${OUT_DIR}`);
    process.exit(failures.length ? 1 : 0);
}

main().catch(error => {
    console.error(error);
    process.exit(1);
});
