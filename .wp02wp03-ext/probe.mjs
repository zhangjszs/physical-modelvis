/**
 * WP02–WP03 第二增量浏览器复验探针。
 *
 * 覆盖: 力的合成默认帧、50 个单步异常场景的代表 (热敏/电磁复合场)、静态场景控件禁用
 * (玻尔)、卡文迪什对数滑块、图表阈值/负刻度 (光控/光敏/热敏)。
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const OUT = process.env.OUT_DIR || '/workspace/physical-modelvis-h8jlev41/.wp02wp03-ext/screens';
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.BASE_URL || 'http://localhost:4173/';

const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.BROWSER_EXECUTABLE || '/opt/google/chrome/chrome',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});

const results = [];
const record = (name, data) => {
    results.push({ name, ...data });
    console.log(name, JSON.stringify(data));
};

async function open(name) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.locator('.directory-scene span:first-child').first().waitFor({ state: 'attached' });
    const ok = await page.locator('.directory-scene').evaluateAll((els, target) => {
        const el = els.find(e => e.querySelector('span')?.textContent.trim() === target);
        el?.click();
        return !!el;
    }, name);
    if (!ok) throw new Error(`scene not found: ${name}`);
    await page.locator('.stage-heading h2').filter({ hasText: name }).waitFor();
    await page.waitForTimeout(700);
    return page;
}

const timeLabels = async page => page.locator('.playback-controls .time-label').allTextContents();
const notes = async page => page.locator('.static-board-note').allTextContents();

// 1. 力的合成: 默认帧 + 2D 板书
{
    const page = await open('力的合成 (平行四边形定则)');
    await page.getByRole('button', { name: /2D 板书/ }).click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT, 'a1-force-composition-2d-t0.png') });
    record('force-composition-2d', { labels: await timeLabels(page), notes: await notes(page) });
    // 单步到 0° 帧
    await page.locator('.playback-controls button[title^="前进一步"]').click();
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(OUT, 'a2-force-composition-2d-step.png') });
    await page.close();
}

// 2. 热敏电阻 3D: 单步推进演示轴 (审计 50 个"时间轴 0 → 0"之一)
{
    const page = await open('热敏电阻 (R-T特性)');
    await page.getByRole('button', { name: /3D 器材/ }).click();
    await page.waitForTimeout(1500);
    const before = await timeLabels(page);
    await page.locator('.playback-controls button[title^="前进一步"]').click();
    await page.waitForTimeout(250);
    await page.locator('.playback-controls button[title^="前进一步"]').click();
    await page.waitForTimeout(400);
    const after = await timeLabels(page);
    await page.screenshot({ path: path.join(OUT, 'b1-thermistor-3d-step.png') });
    record('thermistor-3d-step', { before, after, notes: await notes(page) });
    await page.close();
}

// 3. 电磁复合场 3D: 单步推进物理时间轴
{
    const page = await open('电磁复合场');
    await page.getByRole('button', { name: /3D 器材/ }).click();
    await page.waitForTimeout(1500);
    const before = await timeLabels(page);
    await page.locator('.playback-controls button[title^="前进一步"]').click();
    await page.waitForTimeout(400);
    const after = await timeLabels(page);
    const slider = await page.locator('.playback-controls input[type=range]').inputValue();
    await page.screenshot({ path: path.join(OUT, 'b2-em-combined-3d-step.png') });
    record('em-combined-3d-step', { before, after, slider, notes: await notes(page) });
    await page.close();
}

// 3b. 放射性衰变 3D: 1 s 物理步长
{
    const page = await open('放射性衰变 (云室轨迹)'.replace('轨迹','径迹'));
    await page.getByRole('button', { name: /3D 器材/ }).click();
    await page.waitForTimeout(1500);
    const before = await timeLabels(page);
    await page.locator('.playback-controls button[title^="前进一步"]').click();
    await page.waitForTimeout(400);
    const after = await timeLabels(page);
    await page.screenshot({ path: path.join(OUT, 'b3-radioactive-3d-step.png') });
    record('radioactive-3d-step', { before, after, notes: await notes(page) });
    await page.close();
}

// 4. 玻尔模型: 静态示意, 无意义控件必须禁用并说明
{
    const page = await open('玻尔氢原子模型 (能级与光谱)');
    await page.waitForTimeout(500);
    const slider = page.locator('.playback-controls input[type=range]');
    const sliderCount = await slider.count();
    await page.screenshot({ path: path.join(OUT, 'c1-bohr-static.png') });
    record('bohr-static', {
        notes: await notes(page),
        sliderCount,
        playDisabled: await page.locator('.playback-controls button[title="播放"]').isDisabled(),
        stepDisabled: await page.locator('.playback-controls button[title^="前进一步"]').isDisabled()
    });
    await page.close();
}

// 5. 卡文迪什: 对数滑块位置 + 数值框 (审计: 滑块最左端 / DOM=1e-10)
{
    const page = await open('卡文迪什扭秤测 G');
    const panel = page.locator('.param-item').filter({ hasText: '悬丝扭转常数' });
    const range = panel.locator('input[type=range]');
    const num = panel.locator('input[type=number]');
    const before = { range: await range.inputValue(), num: await num.inputValue() };
    await page.screenshot({ path: path.join(OUT, 'd1-cavendish-param.png') });
    await range.fill('0.0005');
    await page.waitForTimeout(500);
    const after = { range: await range.inputValue(), num: await num.inputValue() };
    await page.screenshot({ path: path.join(OUT, 'd2-cavendish-param-dragged.png') });
    record('cavendish-slider', { before, after });
    await page.close();
}

// 6. 图表类: 光控/光敏/热敏 对数轴与阈值线
for (const [name, label, file] of [
    ['光控开关 (光敏+继电器)', 'light-control-switch', 'e1-light-control-chart.png'],
    ['光敏电阻 (R-L特性)', 'photoresistor', 'e2-photoresistor-loglog.png'],
    ['热敏电阻 (R-T特性)', 'thermistor-2d', 'e3-thermistor-log.png']
]) {
    const sceneName = label === 'thermistor-2d' ? '热敏电阻 (R-T特性)' : name;
    const page = await open(sceneName);
    await page.getByRole('button', { name: /2D 板书/ }).click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT, file) });
    record(`chart-${label}`, { labels: await timeLabels(page) });
    await page.close();
}

// 7. 声音波形: 默认与极端频率
for (const [freq, file] of [
    [440, 'f1-sound-440.png'],
    [5000, 'f2-sound-5000.png']
]) {
    const page = await open('声音波形 (纯音+复合)');
    await page.getByRole('button', { name: /2D 板书/ }).click();
    const field = page.getByLabel('基频 f 数值输入');
    await field.fill(String(freq));
    await field.blur();
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(OUT, file) });
    record(`sound-${freq}`, { labels: await timeLabels(page) });
    await page.close();
}

// 8. 移动端: 窄视口下 2D 板书与图表 (目录默认收起, 失败不阻塞其余证据)
for (const [vp, name, file] of [
    [{ width: 390, height: 844 }, '力的合成 (平行四边形定则)', 'g1-force-390.png'],
    [{ width: 390, height: 844 }, '光控开关 (光敏+继电器)', 'g2-light-control-390.png'],
    [{ width: 320, height: 640 }, '声音波形 (纯音+复合)', 'g3-sound-320.png']
]) {
    const page = await browser.newPage({ viewport: vp });
    try {
        await page.goto(BASE, { waitUntil: 'domcontentloaded' });
        await page.locator('.directory-drawer-trigger').click();
        await page.waitForTimeout(400);
        await page.locator('.directory-scene span:first-child').first().waitFor({ state: 'attached', timeout: 8000 });
        await page.locator('.directory-scene').evaluateAll((els, target) => {
            els.find(e => e.querySelector('span')?.textContent.trim() === target)?.click();
        }, name);
        await page.waitForTimeout(900);
        await page.screenshot({ path: path.join(OUT, file) });
        record(`mobile-${file}`, { ok: true });
    } catch (e) {
        record(`mobile-${file}`, { ok: false, error: String(e).slice(0, 160) });
        await page.screenshot({ path: path.join(OUT, file) }).catch(() => {});
    }
    await page.close();
}

fs.writeFileSync(path.join(OUT, 'probe-results.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 2));
await browser.close();
