import { chromium as pw } from 'playwright';
import assert from 'node:assert/strict';
const executablePath = process.env.COMPOSITION_CHROME_EXECUTABLE;
const browser = await pw.launch({
    headless: true,
    executablePath,
    ...(executablePath
        ? { args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }
        : {})
});
const base = process.env.BASE_URL ?? 'http://127.0.0.1:5196/';
try {
    for (const viewport of [
        { width: 1440, height: 900 },
        { width: 390, height: 844 }
    ]) {
        const p = await browser.newPage({ viewport });
        const errors = [];
        p.on('pageerror', e => errors.push(e.message));
        await p.route('https://fonts.googleapis.com/**', r => r.fulfill({ contentType: 'text/css', body: '' }));
        await p.goto(base, { waitUntil: 'domcontentloaded' });
        await p.getByRole('button', { name: '在沙盒装配平抛' }).click();
        const stats = p.locator('.projectile-sandbox-metrics');
        await stats.waitFor();
        assert.match(await stats.innerText(), /1\.00 s/);
        assert.match(await stats.innerText(), /10\.00 m/);
        await p.getByRole('slider').fill('0.99');
        const visual = await p.locator('.projectile-ball').evaluate(circle => {
            const clip = document.getElementById(circle.getAttribute('clip-path').slice(5, -1)).firstElementChild;
            return {
                bottom: Number(clip.getAttribute('y')) + Number(clip.getAttribute('height')),
                markerCenter: Number(circle.getAttribute('cy'))
            };
        });
        assert.equal(visual.bottom, 0, 'finite visual marker is clipped at the horizontal surface');
        assert.ok(visual.markerCenter < 0, 'engine point remains above ground before contact');
        await p.getByRole('slider').fill('1');
        assert.match(await stats.innerText(), /-10\.00 m\/s/);
        await p.getByRole('spinbutton', { name: '高度 y (m)' }).fill('8');
        assert.match(await stats.innerText(), /12\.65 m/);
        await p.getByRole('button', { name: '测距标尺', exact: true }).click();
        const before = await stats.innerText();
        await p.getByRole('button', { name: '移除测距标尺' }).click();
        assert.equal(await stats.innerText(), before);
        await p.getByRole('button', { name: '水平地面', exact: true }).click();
        await p.getByRole('spinbutton', { name: '高度 y (m)' }).fill('3');
        assert.match(await stats.innerText(), /1\.00 s/);
        assert.match(await stats.innerText(), /10\.00 m/);
        await p.getByRole('button', { name: '重置平抛预设' }).click();
        await p.getByRole('button', { name: '测距标尺', exact: true }).waitFor();
        assert.equal(
            await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
            true,
            'page overflow'
        );
        await p.getByRole('button', { name: '返回电磁实验台' }).click();
        await p.locator('.composition-template-btn').first().waitFor();
        assert.equal(await p.locator('.composition-template-btn').count(), 4);
        assert.deepEqual(errors, []);
        console.log('PASS', viewport, '初始平抛 1s/10m、高度/地面即时更新、标尺移除不改物理、重置、电磁模板');
        await p.close();
    }
} finally {
    await browser.close();
}
