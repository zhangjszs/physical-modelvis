# Scientific Graphics｜组合台快速触控续播诊断

2026-12-13。生产被测提交：`60c3d6c1c22d33c4ad5625dd2a86df51e5041565`。Linux 无头 Chromium 158.0.8127.0 / ANGLE SwiftShader，390×844 CSS px，DPR 2。记录的是触控仿真的事件派发，不是实体手机体验。

## 判定

生产预览启动所用构建参数为 `VITE_BASE_PATH=/physical-modelvis/`。执行现有[组合场探针](../../scripts/verify-composition-field-playback.cjs)的操作顺序，并在测试页面被动记录文档捕获阶段的事件，不替换按钮回调。桌面路径保留 401 个样本，播放／环视没有重建场线，一次有效拖放只替换一条轨迹。窄屏路径中，相机确实转动；结束约 82 ms 后，原生「播放」按钮收到可信的 `pointerdown`、`pointerup` 和 `touchend`，但文档捕获阶段未收到对应的 `click`；播放游标 16 s 内未达到推进条件，退出 1。把末次点按也改用同一个 CDP 连接发送，仅作对照；约 53 ms 后命中按钮，仍没有 click，同样退出 1。

纯 HTML 对照不加载 PhysVis、React、Three.js，也没有播放回调。指尖在 `touch-action: none` 的 Canvas 上移动后松开，约 49–81 ms 内点原生按钮，仍可复现：

| 对照，每个条件独立开页 | 最后一次点按派发 click |
| --- | ---: |
| 不拖 Canvas | 3/3 |
| 拖 Canvas 后立即点 | 0/3 |
| 改点另一个原生按钮 | 0/3 |
| 不显式设置指针捕获 | 0/3 |
| 拖动前不点任何按钮 | 0/3 |
| 拖动后给 550 ms 等待（仅作诊断对照） | 3/3 |

应用并不是复现缺失 click 的必要条件；这不能说明实体手机是否相同，也不能精确归因到 Chromium 哪个内部模块。不更改应用事件处理、不加延时兜底、不改触控验收断言，不限制浏览器缩放。

## 最小复现

在装好根仓库 Playwright 的检出根目录运行。默认用 Playwright Chromium；若使用同版本独立 Chromium，可指定 `BROWSER_EXECUTABLE`。每次打印可信 DOM 事件；拖动组最后是否派发 click 才是观察量，不要把脚本退出 0 读成产品通过。

```sh
node <<'JS'
const { chromium } = require('playwright');
(async () => {
    const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE });
    try {
        for (const drag of [false, true]) {
            const page = await browser.newPage({
                viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2
            });
            await page.setContent('<meta name="viewport" content="width=device-width, initial-scale=1">' +
                '<canvas style="display:block;width:380px;height:330px;touch-action:none"></canvas>' +
                '<button style="margin:10px;width:100px;height:40px">Play</button>');
            await page.evaluate(() => {
                window.events = [];
                for (const type of ['pointerdown', 'pointerup', 'touchend', 'click']) {
                    document.addEventListener(type, event => {
                        window.events.push([Math.round(performance.now()), type, event.target.tagName, event.isTrusted]);
                    }, true);
                }
            });
            if (drag) {
                const cdp = await page.context().newCDPSession(page);
                await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 35, y: 95 }] });
                for (let i = 1; i <= 5; i++) {
                    await cdp.send('Input.dispatchTouchEvent', {
                        type: 'touchMove', touchPoints: [{ x: 35 + 9 * i, y: 95 + 3 * i }]
                    });
                }
                await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            }
            await page.getByRole('button').tap();
            await page.waitForTimeout(550); // 仅在点按之后收集可能迟到的 click。
            console.log(JSON.stringify({ drag, events: await page.evaluate(() => window.events) }));
            await page.close();
        }
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
JS
```

## 后续验收

按[设备验收单](device-acceptance.md)在实体手机比对：同样的单指环视后立即续播，以及无环视时直接续播。仅实体机也能复现时再决定产品侧是否需要补偿，并验证单次激活、键盘和页面缩放不回归。在此之前不把仿真失败改记为通过，也不把它升级为已确认的实体机缺陷。
