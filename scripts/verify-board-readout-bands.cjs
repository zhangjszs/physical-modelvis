/* global window */
/** 真实浏览器：检查窄屏独立文字带和宽板书的实际 Canvas、读数位置与滚动可达性。 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { Buffer } = require('node:buffer');
const path = require('node:path');
const { chromium } = require('playwright');

const compact = [
    '竖直运动（自由落体/上抛）',
    '碰撞',
    '匀强电场',
    '匀强磁场',
    '电磁复合场',
    '机械波 (横波/纵波/干涉)',
    '万有引力与航天 (卫星轨道)',
    '胡克定律 F=kx',
    '牛顿第二定律 F=ma',
    '伽利略斜面理想实验',
    '牛顿第一定律 (惯性)',
    '牛顿管 (真空 vs 空气)',
    '打点计时器测瞬时速度',
    '测反应时间',
    '惯性实验 (棋子/鸡蛋/小车)',
    '超重与失重 (电梯台秤)',
    'α 粒子散射实验'
];
const wide = ['LC 电磁振荡', '机械能守恒定律 (动能↔势能)', '电阻定律 (R=ρ·L/S)'];
async function main() {
    const browser = await chromium.launch({
        headless: true,
        executablePath: process.env.BROWSER_EXECUTABLE || undefined,
        ...(process.env.SMOKE_BROWSER_CHANNEL ? { channel: process.env.SMOKE_BROWSER_CHANNEL } : {}),
        args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    });
    const out = process.env.BOARD_BANDS_SCREENSHOT_DIR;
    if (out) fs.mkdirSync(out, { recursive: true });
    try {
        for (const [width, height] of [
            [320, 640],
            [390, 844],
            [1366, 768],
            [1440, 900]
        ]) {
            const page = await browser.newPage({ viewport: { width, height } });
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            await page.addInitScript(() => {
                window.boardReadoutTextProbe = [];
                const original = window.CanvasRenderingContext2D.prototype.fillText;
                window.CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...args) {
                    if (
                        this.canvas.closest?.('.canvas-wrapper--readout-bands') &&
                        this.canvas.clientWidth < 520 &&
                        this.textBaseline === 'top' &&
                        /^(bold 15px sans-serif|bold 11px monospace|12px sans-serif)$/.test(this.font)
                    ) {
                        const measured = this.measureText(text).width;
                        const left =
                            x -
                            (this.textAlign === 'center' ? measured / 2 : this.textAlign === 'right' ? measured : 0);
                        window.boardReadoutTextProbe.push({
                            text: String(text),
                            font: this.font,
                            left,
                            right: left + measured,
                            y
                        });
                        if (window.boardReadoutTextProbe.length > 400) window.boardReadoutTextProbe.splice(0, 200);
                    }
                    return original.call(this, text, x, y, ...args);
                };
            });
            const cdp = await page.context().newCDPSession(page);
            await page.goto(process.env.BASE_URL || 'http://localhost:3000/', { waitUntil: 'domcontentloaded' });
            async function screenshot(file) {
                if (!out) return;
                await page.locator('.stage-viewport').scrollIntoViewIfNeeded();
                const result = await cdp.send('Page.captureScreenshot', {
                    format: 'jpeg',
                    quality: 70,
                    fromSurface: true
                });
                fs.writeFileSync(path.join(out, file), Buffer.from(result.data, 'base64'));
            }
            for (const [i, name] of [...compact, ...wide].entries()) {
                if (
                    width <= 820 &&
                    (await page.locator('.directory-drawer-trigger').getAttribute('aria-expanded')) !== 'true'
                ) {
                    await page.getByRole('button', { name: '实验目录', exact: true }).click();
                }
                await page.locator('.directory-scene span:first-child').first().waitFor({ state: 'attached' });
                await page.evaluate(() => {
                    window.boardReadoutTextProbe = [];
                });
                await page.locator('.directory-scene').evaluateAll((els, target) => {
                    const el = els.find(e => e.querySelector('span')?.textContent.trim() === target);
                    if (!el) throw Error(target);
                    el.click();
                }, name);
                await page.locator('.stage-heading h2').filter({ hasText: name }).waitFor();
                const two = page.getByRole('button', { name: /2D 板书/ });
                if (!(await two.getAttribute('class')).includes('btn-primary')) await two.evaluate(el => el.click());
                const stage = page.locator('.stage-viewport');
                const board = stage.locator('.canvas-wrapper canvas');
                await board.waitFor();
                await page.waitForFunction(() => document.querySelectorAll('.equipment-loading').length === 0);
                // 首帧求解与 canvas resize 异步；等待当前场景实际绘出三个文字带。
                if (compact.includes(name) && width < 520) {
                    await page.waitForFunction(
                        () => {
                            const texts = window.boardReadoutTextProbe;
                            return (
                                texts.some(t => t.font === 'bold 15px sans-serif') &&
                                texts.some(t => t.font === 'bold 11px monospace') &&
                                texts.some(t => t.font === '12px sans-serif')
                            );
                        },
                        {},
                        { timeout: 20000 }
                    );
                } else {
                    await page.waitForTimeout(125);
                }
                const state = await stage.evaluate(el => {
                    const canvas = el.querySelector('canvas');
                    return {
                        width: canvas.clientWidth,
                        height: canvas.clientHeight,
                        stageHeight: el.clientHeight,
                        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                        texts: window.boardReadoutTextProbe
                    };
                });
                assert(state.stageHeight + 2 >= state.height, `板书裁切 ${name} ${JSON.stringify(state)}`);
                assert(state.overflow <= 2, `全页横向溢出 ${name}`);
                if (compact.includes(name) && state.width < 520) {
                    assert(state.height >= 460, `窄屏板书高度不足 ${name}`);
                    assert(
                        state.texts.some(t => t.font === 'bold 15px sans-serif'),
                        `缺标题 ${name}`
                    );
                    assert(
                        state.texts.some(t => t.font === 'bold 11px monospace'),
                        `缺读数 ${name}`
                    );
                    assert(
                        state.texts.some(t => t.font === '12px sans-serif'),
                        `缺说明 ${name}`
                    );
                    assert(
                        state.texts.every(
                            t => t.left >= -1 && t.right <= state.width + 1 && t.y >= 0 && t.y + 15 <= state.height + 1
                        ),
                        `文字越界 ${name} ${JSON.stringify(state.texts.filter(t => t.left < -1 || t.right > state.width + 1))}`
                    );
                }
                if (wide.includes(name)) {
                    const scroll = stage.locator('.wide-board-scroll');
                    await scroll.waitFor();
                    const geometry = await scroll.evaluate(el => {
                        el.scrollLeft = el.scrollWidth;
                        const maxScroll = el.scrollLeft;
                        el.scrollLeft = 0;
                        return { width: el.clientWidth, content: el.scrollWidth, maxScroll };
                    });
                    if (width < 520)
                        assert(geometry.maxScroll > 0 && geometry.content > geometry.width, `宽板书不可横滚 ${name}`);
                    await screenshot(`${width}-${i}-left.jpg`);
                    await scroll.evaluate(el => {
                        el.scrollLeft = el.scrollWidth;
                    });
                    await screenshot(`${width}-${i}-right.jpg`);
                } else {
                    await screenshot(`${width}-${i}-board.jpg`);
                }
                assert.deepEqual(errors, []);
                console.log(`${width}×${height} ${name} PASS`);
            }
            await page.close();
        }
    } finally {
        await browser.close();
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
