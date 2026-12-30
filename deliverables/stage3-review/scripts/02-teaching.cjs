/**
 * 第三阶段独立验收 · 教学侧 24 节 × 12 段闭环实测
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE_URL = process.env.BASE_URL ?? 'http://127.0.0.1:3000/';
const OUT = process.env.OUT ?? '/tmp/acceptance/out/teaching';
fs.mkdirSync(OUT, { recursive: true });

const results = [];
function record(id, name, ok, detail = '') {
    results.push({ id, name, ok, detail });
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${id} · ${name}${detail ? ` — ${detail}` : ''}`);
}

async function openSceneByName(page, name) {
    const trigger = page.locator('.directory-drawer-trigger');
    if (await trigger.isVisible().catch(() => false)) {
        await trigger.click();
        await page.waitForSelector('.directory-drawer-panel .directory-scene', { timeout: 15000 });
        await page.locator('.directory-drawer-panel .directory-scene').evaluateAll((elements, target) => {
            const element = elements.find(item => (item.querySelector('span')?.textContent ?? item.textContent ?? '').trim().startsWith(target));
            if (!element) throw new Error(`目录中找不到：${target}`);
            element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        }, name);
    } else {
        await page.locator('.classroom-directory .directory-scene').first().waitFor({ timeout: 15000 });
        await page.locator('.classroom-directory .directory-scene').evaluateAll((elements, target) => {
            const element = elements.find(item => (item.querySelector('span')?.textContent ?? item.textContent ?? '').trim().startsWith(target));
            if (!element) throw new Error(`目录中找不到：${target}`);
            element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        }, name);
    }
    await page.waitForTimeout(650);
}

async function openScript(page) {
    const reopen = page.locator('.inspector-reopen-btn');
    if (await reopen.isVisible().catch(() => false)) {
        await reopen.click();
        await page.waitForTimeout(200);
    }
    const tab = page.locator('.inspector-tab-btn', { hasText: '课堂教案' });
    if (await tab.isVisible().catch(() => false)) {
        await tab.click();
        await page.waitForTimeout(200);
    }
    await page.waitForSelector('.classroom-script-panel', { timeout: 15000 });
}

const storeTime = page => page.evaluate(() => window.__physvisStore.getState().currentTime);
const storeParams = page => page.evaluate(() => window.__physvisStore.getState().parameters);

async function main() {
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const consoleErrors = [];
    page.on('console', m => m.type() === 'error' && consoleErrors.push(m.text()));
    page.on('pageerror', e => consoleErrors.push(String(e)));

    await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForSelector('.app', { timeout: 30000 });
    await page.waitForTimeout(700);

    // 取「🌟 高中核心精讲」24 节列表
    const featured = page.locator('.featured-details .directory-scene');
    let count = await featured.count();
    if (count === 0) {
        await page.locator('.directory-drawer-trigger').click().catch(() => undefined);
        await page.waitForTimeout(500);
        count = await page.locator('.directory-drawer-panel .directory-scene').count();
    }
    const names = await page.locator('.featured-details .directory-scene').allInnerTexts();
    console.log(`# 精讲节数：${names.length} → ${names.map(n => n.replace(/\s+/g, ' ').trim()).join(' | ')}`);
    record('T0', '精讲目录 24 节', names.length === 24, `${names.length} 节`);

    const perLesson = [];
    for (const rawName of names) {
        const name = rawName.replace(/精讲/g, '').trim();
        try {
            await openSceneByName(page, name);
            await openScript(page);
            const select = page.locator('select[aria-label="选择教学段"]');
            const optionCount = await select.locator('option').count();
            const optionTitles = await select.locator('option').allInnerTexts();
            const sections = [];
            let observeFrames = 0;
            let keyframeJump = null;
            let observeInfo = null;
            for (let i = 0; i < optionCount; i++) {
                await select.selectOption(String(i));
                await page.waitForTimeout(90);
                const summary = (await page.locator('.step-content > .content-label').first().innerText()).replace(/\s+/g, ' ');
                const itemTexts = await page
                    .locator('.step-content > .takeaways-list')
                    .first()
                    .locator('li')
                    .allInnerTexts();
                const items = itemTexts.length;
                sections.push({
                    index: i,
                    title: optionTitles[i]?.replace(/^\d+\.\s*/, '') ?? '',
                    chars: summary.length,
                    maxItem: itemTexts.reduce((max, t) => Math.max(max, t.trim().length), 0),
                    items
                });
                if (i === 6) {
                    observeFrames = await page.locator('.teach-keyframe').count();
                    const frames = page.locator('.teach-keyframe');
                    const frameCount = await frames.count();
                    const sliderMax = await page.evaluate(() => {
                        const el = document.querySelector('input[aria-label="播放时间"]');
                        return el ? Number(el.getAttribute('max')) : 0;
                    });
                    const frameTs = [];
                    for (let fi = 0; fi < frameCount; fi++) {
                        const txt = await frames.nth(fi).innerText();
                        const tv = Number((txt.match(/t\s*=\s*([\d.]+)\s*s/) ?? [])[1]);
                        if (Number.isFinite(tv)) frameTs.push(tv);
                    }
                    const outOfRange = sliderMax > 0 ? frameTs.filter(t => t > sliderMax + 1e-6) : [];
                    observeInfo = { frameTs, sliderMax: Number(sliderMax.toFixed(4)), outOfRange };
                    let pick = 0;
                    let pickT = -1;
                    for (let fi = 0; fi < frameCount; fi++) {
                        const txt = await frames.nth(fi).innerText();
                        const tv = Number((txt.match(/t\s*=\s*([\d.]+)\s*s/) ?? [])[1]);
                        if (Number.isFinite(tv) && tv > pickT) { pickT = tv; pick = fi; }
                    }
                    const locate = frames.nth(pick).locator('.btn', { hasText: '定位' });
                    if ((await locate.count()) > 0 && !(await locate.isDisabled())) {
                        const frameText = await frames.nth(pick).innerText();
                        const t = Number((frameText.match(/t\s*=\s*([\d.]+)\s*s/) ?? [])[1]);
                        await locate.click();
                        await page.waitForTimeout(350);
                        const now = await storeTime(page);
                        keyframeJump = { t, now, ok: Math.abs(now - t) < 1e-6 };
                    }
                }
            }
            const tooLong = sections.filter(s => s.chars > 160 || s.items > 4 || s.maxItem > 120);
            const ok = optionCount === 12 && observeFrames >= 3 && tooLong.length === 0;
            perLesson.push({ name, optionCount, observeFrames, keyframeJump, observeInfo, tooLong: tooLong.map(s => `${s.title}:${s.chars}字/${s.items}条`), maxChars: Math.max(...sections.map(s => s.chars)) });
            record(
                'T1',
                `${name} · 12 段完整性/关键帧/文字量`,
                ok,
                `段 ${optionCount} · 关键帧 ${observeFrames}${observeInfo ? `(t≤时长 ${observeInfo.outOfRange.length === 0 ? '是' : `否:${observeInfo.outOfRange.join('/')}>${observeInfo.sliderMax}s`})` : ''} · 最长要点 ${Math.max(...sections.map(s => s.chars))} 字/最长条目 ${Math.max(...sections.map(s => s.maxItem))} 字 · 定位 ${keyframeJump ? `${keyframeJump.t}s→${keyframeJump.ok ? '命中' : `未命中(${keyframeJump.now})`}` : '无时间轴'}${tooLong.length ? ` · 超长 ${tooLong.map(s => s.title).join(',')}` : ''}`
            );
        } catch (error) {
            record('T1', `${name} · 12 段完整性`, false, String(error).slice(0, 200));
            perLesson.push({ name, error: String(error).slice(0, 200) });
        }
    }

    // ---------- 关键帧连播（课堂演示） ----------
    try {
        await openSceneByName(page, '抛体运动');
        await openScript(page);
        await page.locator('.teach-mode-switch .btn', { hasText: '课堂演示' }).click();
        await page.waitForTimeout(200);
        await page.locator('select[aria-label="选择教学段"]').selectOption('6');
        await page.waitForTimeout(250);
        const frames = await page.locator('.teach-keyframe').allInnerTexts();
        const ts = frames.map(t => Number((t.match(/t\s*=\s*([\d.]+)\s*s/) ?? [])[1])).filter(Number.isFinite);
        const playBtn = page.locator('.teach-mode-switch .btn', { hasText: '关键帧连播' });
        const hasPlay = (await playBtn.count()) > 0;
        if (hasPlay) await playBtn.click();
        const samples = [];
        for (let i = 0; i < 12; i++) {
            await page.waitForTimeout(300);
            samples.push(Number((await storeTime(page)).toFixed(3)));
        }
        const hitFrames = ts.filter(t => samples.some(s => Math.abs(s - t) < 1e-6));
        record(
            'T2',
            '关键帧连播（课堂演示模式按 2.2s/帧推进）',
            hasPlay && hitFrames.length >= 2,
            `关键帧 t=[${ts.join(',')}] · 采样 [${samples.join(',')}] · 命中 ${hitFrames.length} 帧`
        );
        await page.locator('.teach-mode-switch .btn', { hasText: '停止连播' }).click().catch(() => undefined);
    } catch (error) {
        record('T2', '关键帧连播', false, String(error).slice(0, 200));
    }

    // ---------- 课堂演示：黄金参数一键载入 ----------
    try {
        const paramsBefore = await storeParams(page);
        await page.locator('.teach-quick-demo .btn', { hasText: '进入启发演示' }).click();
        await page.waitForTimeout(250);
        await page.locator('.teach-quick-demo .btn', { hasText: '载入黄金参数' }).click();
        await page.waitForTimeout(1200);
        const paramsAfter = await storeParams(page);
        const playing = await page.evaluate(() => window.__physvisStore.getState().isPlaying);
        const diff = Object.keys(paramsAfter).some(k => paramsBefore[k] !== paramsAfter[k]);
        record('T3', '课堂演示：黄金参数载入并播放', diff || playing, `参数变化 ${diff} · 播放中 ${playing} · ${JSON.stringify(paramsAfter)}`);
    } catch (error) {
        record('T3', '课堂演示：黄金参数载入', false, String(error).slice(0, 200));
    }

    // ---------- 学生探究判定 + 解锁 ----------
    try {
        await openScript(page);
        await page.locator('.teach-mode-switch .btn', { hasText: '学生探究' }).click();
        await page.waitForTimeout(300);
        const select = page.locator('select[aria-label="选择教学段"]');
        await select.selectOption('0');
        await page.waitForTimeout(150);
        const next = page.locator('.teach-nav .btn', { hasText: '下一段' });
        for (let i = 0; i < 4; i++) {
            await next.click();
            await page.waitForTimeout(150);
        }
        const atPredict = await select.inputValue();
        await next.click();
        await page.waitForTimeout(250);
        const blockedValue = await select.inputValue();
        const blockedNote = await page.locator('.classroom-script-panel .analysis-note').innerText().catch(() => '');
        const blocked = blockedValue === atPredict && /答对/.test(blockedNote);
        // 答题：先点 A，读正确目标，再点正确项
        const quizCards = page.locator('.quiz-card');
        const quizCount = await quizCards.count();
        for (let qi = 0; qi < quizCount; qi++) {
            const card = quizCards.nth(qi);
            const options = card.locator('.quiz-option');
            await options.first().click();
            await page.waitForTimeout(120);
            const targetCount = await card.locator('.quiz-option.correct-target').count();
            if (targetCount > 0) {
                await card.locator('.quiz-option.correct-target').first().click();
            } else {
                await options.first().click();
            }
            await page.waitForTimeout(120);
        }
        const revealed = await page.locator('.quiz-explanation.exp-correct').count();
        await next.click();
        await page.waitForTimeout(300);
        const unlockedValue = await select.inputValue();
        record(
            'T4',
            '学生探究：答对才解锁下一段',
            blocked && Number(unlockedValue) > Number(atPredict) && revealed > 0,
            `预测段 index=${atPredict} 未答题时点击下一段 → 停在 ${blockedValue}（提示「${blockedNote}」）· 答对 ${quizCount} 题后 → ${unlockedValue}`
        );
        await page.locator('.teach-mode-switch .btn', { hasText: '课堂演示' }).click();
        await page.waitForTimeout(200);
    } catch (error) {
        record('T4', '学生探究判定', false, String(error).slice(0, 220));
    }

    // ---------- 实验记录写入 + 持久化 ----------
    try {
        await page.locator('select[aria-label="选择教学段"]').selectOption('7');
        await page.waitForTimeout(300);
        const before = await page.locator('.teach-record tbody tr').count();
        await page.locator('.teach-record .btn', { hasText: '记录当前参数' }).click();
        await page.waitForTimeout(300);
        const after = await page.locator('.teach-record tbody tr').count();
        const header = await page.locator('.teach-record thead').innerText();
        const unitBound = /（\S+）|\(\S+\)/.test(header);
        const stored = await page.evaluate(() => {
            const keys = Object.keys(localStorage).filter(k => k.startsWith('physvis:teach-records:'));
            return keys.map(k => [k, localStorage.getItem(k)?.length ?? 0]);
        });
        // 刷新后仍在
        await page.reload({ waitUntil: 'networkidle' });
        await page.waitForSelector('.app', { timeout: 30000 });
        await page.waitForTimeout(800);
        await openSceneByName(page, '抛体运动');
        await openScript(page);
        await page.locator('select[aria-label="选择教学段"]').selectOption('7');
        await page.waitForTimeout(400);
        const afterReload = await page.locator('.teach-record tbody tr').count();
        record(
            'T5',
            '实验记录：表头带单位 + localStorage 持久化（刷新后仍在）',
            after === before + 1 && unitBound && afterReload === after && stored.length > 0,
            `记录行 ${before}→${after} · 刷新后 ${afterReload} · 表头「${header.replace(/\s+/g, ' ')}」 · localStorage ${JSON.stringify(stored)}`
        );
        // 导出记录 CSV
        const [download] = await Promise.all([
            page.waitForEvent('download', { timeout: 15000 }),
            page.locator('.teach-record .btn', { hasText: '导出记录 CSV' }).click()
        ]);
        const file = path.join(OUT, download.suggestedFilename());
        await download.saveAs(file);
        const csv = fs.readFileSync(file, 'utf8');
        record('T6', '实验记录导出 CSV（表头带单位 + 数据行，落盘可打开）', fs.statSync(file).size > 10 && /（\S+）|\(\S+\)/.test(csv) && csv.trim().split(/\r?\n/).length >= 2, `${path.basename(file)} · ${fs.statSync(file).size}B · 首行「${csv.split(/\r?\n/)[0]}」`);
    } catch (error) {
        record('T5', '实验记录持久化', false, String(error).slice(0, 220));
    }

    // ---------- 静态图表场景：无时间轴提示 ----------
    try {
        await openSceneByName(page, '电阻定律');
        await openScript(page);
        await page.locator('select[aria-label="选择教学段"]').selectOption('6');
        await page.waitForTimeout(300);
        const frames = await page.locator('.teach-keyframe').count();
        const disabled = await page.locator('.teach-keyframe .btn').first().isDisabled().catch(() => false);
        const probe = await page.evaluate(() => {
            const s = window.__physvisStore.getState();
            const tr = s.simulationResult?.trajectories ?? [];
            const physical = tr[0]?.length ? tr[0][tr[0].length - 1].t : 0;
            const el = document.querySelector('input[aria-label="播放时间"]');
            return { physical, sliderMax: el ? Number(el.getAttribute('max')) : 0 };
        });
        record(
            'T7',
            '静态场景（电阻定律）关键帧不假装可定位（演示轴≠物理时间）',
            frames >= 3 && disabled === (probe.physical <= 0),
            `关键帧 ${frames} · 定位按钮 disabled=${disabled} · 物理时长 ${probe.physical}s · 演示时间轴 ${probe.sliderMax}s`
        );
    } catch (error) {
        record('T7', '静态场景关键帧', false, String(error).slice(0, 160));
    }

    record('控制台', '教学侧全程无 console error', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));

    await browser.close();
    fs.writeFileSync(path.join(OUT, 'teaching-results.json'), JSON.stringify({ baseUrl: BASE_URL, lessons: perLesson, results }, null, 2));
    const fail = results.filter(r => !r.ok).length;
    console.log(`\n汇总：${results.length - fail}/${results.length} 通过`);
    process.exit(fail ? 1 : 0);
}

main().catch(error => {
    console.error(error);
    process.exit(1);
});
