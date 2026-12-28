const L = require('./lib.cjs');
(async () => {
  const b = await L.launch();
  const { page } = await L.newPage(b);
  const rows = [];
  for (const scene of ['全息照相 (干涉记录)', '水波衍射 (遇障碍物)', '全息照相 (干涉记录)']) {
    await L.openScene(page, scene);
    await L.setMode(page, '2d');
    await page.waitForTimeout(500);
    const c = await L.controls(page);
    const param = await page.evaluate(() => {
      const item = [...document.querySelectorAll('.param-item')].find(i => i.querySelector('.param-label')?.textContent?.includes('模拟时长'));
      return item ? { value: item.querySelector('.param-input')?.value, desc: item.querySelector('.param-desc')?.textContent?.trim() } : null;
    });
    rows.push({ scene, max: c.max, labels: c.labels, notes: c.notes.map(n=>n.text), param });
  }
  await b.close();
  console.log(JSON.stringify(rows, null, 1));
})().catch(e => { console.error(e); process.exit(1); });
