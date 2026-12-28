/**
 * 抽样巡检（临时证据，不入库）：确认 120 个新纳入托管时间轴的场景播放仍前进、
 * 画布与控件同刻一致，且静态场景确实禁用播放。
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL || 'http://localhost:4173/';
const OUT = process.env.OUT || '/workspace/physical-modelvis-h8jlev41/.wp03-evidence/after/sample-sweep.json';
const SCENES = [
    '机械波 (横波/纵波/干涉)',
    'LC 电磁振荡',
    '匀速圆周运动 (向心力)',
    '万有引力与航天 (卫星轨道)',
    '气垫导轨测速度',
    '胡克定律 F=kx',
    '牛顿第二定律 F=ma',
    '动量守恒 (一维碰撞)',
    '带电粒子在磁场中的运动',
    '光的折射定律 (Snell)',
    '双缝干涉 (杨氏实验)',
    '声波干涉 (双波源)',
    '多普勒效应 (声源运动)',
    '理想气体状态方程',
    '光电效应 (爱因斯坦方程)',
    '玻尔氢原子模型 (能级与光谱)',
    '放射性衰变 (统计规律)',
    '盖革计数器',
    '扩散现象 (布朗运动)',
    '水波衍射 (遇障碍物)',
    '油膜法测分子直径'
];

const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.BROWSER_EXECUTABLE || '/opt/google/chrome/chrome',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
await page.addInitScript(() => {
    window.pbTexts = [];
    const original = window.CanvasRenderingContext2D.prototype.fillText;
    window.CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
        const raw = String(text);
        const pair = /^t = ([\d.]+) \/ ([\d.]+) s$/.exec(raw);
        if (pair) window.pbTexts.push({ current: Number(pair[1]), total: Number(pair[2]) });
        return original.call(this, text, ...args);
    };
});
await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.directory-scene');

const rows = [];
for (const name of SCENES) {
    const opened = await page.locator('.directory-scene').evaluateAll((els, target) => {
        const el = els.find(e => e.querySelector('span')?.textContent.trim() === target);
        el?.click();
        return !!el;
    }, name);
    if (!opened) {
        rows.push({ name, status: 'NOT_TESTED', reason: '目录中未找到' });
        continue;
    }
    await page.waitForTimeout(700);
    const two = page.getByRole('button', { name: /2D 板书/ });
    if (await two.count()) await two.click().catch(() => {});
    await page.waitForTimeout(600);
    const meta = await page.evaluate(() => {
        const slider = document.querySelector('.playback-controls input[type=range]');
        const play = document.querySelector('.playback-controls button[title="播放"]');
        window.pbTexts = [];
        return {
            max: slider ? Number(slider.max) : null,
            value: slider ? Number(slider.value) : null,
            disabled: slider ? slider.disabled : null,
            canPlay: play ? !play.disabled : null,
            note: document.querySelector('.static-board-note')?.textContent ?? null
        };
    });
    let played = null;
    if (meta.canPlay) {
        await page.evaluate(() => document.querySelector('.playback-controls button[title="播放"]')?.click());
        await page.waitForTimeout(900);
        const after = await page.evaluate(() => {
            const slider = document.querySelector('.playback-controls input[type=range]');
            const text = window.pbTexts.at(-1);
            return { value: slider ? Number(slider.value) : null, max: Number(slider.max), canvas: text ?? null };
        });
        await page.evaluate(() => document.querySelector('.playback-controls button[title="暂停"]')?.click());
        played = after;
    }
    const advanced = played && meta.value !== null ? played.value - meta.value : null;
    const clockDiff =
        played?.canvas && played.value !== null ? Math.abs(played.canvas.current - played.value) : null;
    const totalDiff = played?.canvas ? Math.abs(played.canvas.total - played.max) : null;
    rows.push({
        name,
        max: meta.max,
        disabled: meta.disabled,
        canPlay: meta.canPlay,
        note: meta.note,
        advanced,
        clockDiff,
        totalDiff,
        status: !meta.canPlay
            ? meta.disabled
                ? 'STATIC_DISABLED'
                : 'DISABLED'
            : advanced !== null && advanced > 0.02
              ? 'PASS'
              : 'FAIL'
    });
    console.log(
        `${rows.at(-1).status.padEnd(15)} ${name} max=${meta.max} advanced=${advanced === null ? 'n/a' : advanced.toFixed(2)} clockDiff=${
            clockDiff === null ? 'n/a' : clockDiff.toFixed(3)
        } totalDiff=${totalDiff === null ? 'n/a' : totalDiff.toFixed(3)}`
    );
}
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ base: BASE, errors, rows }, null, 2));
console.log('errors:', errors.length);
await browser.close();
