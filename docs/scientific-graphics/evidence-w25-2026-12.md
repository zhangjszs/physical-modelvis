# Scientific Graphics｜W25 固定 SHA 自动化证据（2026-12-07）

## 1. 基线与复现命令

- 被测提交：[`a7b0210c9d5fc555ec23f616f2ab1f11b73ba3f0`](https://github.com/zhangjszs/physical-modelvis/commit/a7b0210c9d5fc555ec23f616f2ab1f11b73ba3f0)。开跑前与远端 `main` 一致，受跟踪工作区干净；[该提交的 GitHub CI 和 Pages](https://github.com/zhangjszs/physical-modelvis/actions/runs/47805562131) 已通过。本文档提交只归档证据，不是被测构建。
- 环境：Linux x86-64，Node `24.22.3`，npm `11.19.1`，Playwright `1.65.1`。`package-lock.json` SHA-256：`fff4214cfbd745b75eb12adcd8b8bebf45ad858b4df86044bec770e613f43d0d`。本地 `npm ci --offline` 使用同一锁文件及现有缓存。未使用回退开关。
- 浏览器：无头 Chromium `140.0.7339.186`，**软件渲染**。下载 Playwright 配套 Chromium 159 失败，本轮把已有 Chromium 140 可执行文件配置到隔离的浏览器缓存作为本地运行器，未修改产品或探针。实测 renderer：`ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`。
- 浏览器探针和本地包体门禁全部读取同一份 `visualization/dist`。按文件名排序的逐文件 SHA-256 清单散列：`175bf25d4a5556ce5b2eecca16d22776bcd99e4a9de55a27e5748b5abbe28382`。

先在固定检出中安装并构建（`precheck` 已包含 `build:core` 和 `build:viz`，不需要为探针另打包）：

```bash
git checkout --detach a7b0210c9d5fc555ec23f616f2ab1f11b73ba3f0
git status --porcelain
git rev-parse HEAD
node -v && npm -v
npm ci
export VITE_BASE_PATH=/physical-modelvis/
npm run precheck
npx playwright install --only-shell chromium
npm exec -w visualization -- vite preview --host 127.0.0.1 --port 4215 --strictPort
```

另一终端从同一检出运行；本地若已有不同版本的兼容浏览器，须同时记录实际版本，不把结果写成配套 Chromium 的结果。

```bash
export BASE_URL=http://127.0.0.1:4215/physical-modelvis/
export DIST_DIR=visualization/dist SMOKE_BROWSER_CHANNEL=''
node scripts/verify-first-frame-smoke.cjs
node scripts/verify-overlay-drawer-smoke.cjs
node scripts/verify-portal-tokens.mjs
node scripts/verify-guidance-smoke.cjs
node scripts/verify-scientific-playback-smoke.cjs
node scripts/verify-composition-field-playback.cjs
HEADED=0 node scripts/measure-pendulum-browser.cjs "$BASE_URL" "$(git rev-parse HEAD)" desktop
```

复刻此次缓存选择时，可把实际 Chromium 140 可执行文件软链到隔离的 `PLAYWRIGHT_BROWSERS_PATH/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`；同时将 `BROWSER_EXECUTABLE`、`COMPOSITION_CHROME_EXECUTABLE` 指向同一二进制。没有该旧浏览器时优先用 Playwright 安装的配套版本。

补充复现口径：

- **字体网络对照**：原探针先按上述命令直接跑。定位网络时记录 Playwright 的 `requestfailed` URL；用 `curl -fsS` 获取生产 HTML 引用的 Google Fonts Inter CSS（Chromium 140 UA，本次原 CSS SHA-256 为 `723b1183fdc255d32daeaa3bea36345a64ab2d56664b5703adb41391d2161233`），再下载其引用的 7 个 `fonts.gstatic.com/s/inter/v20/` WOFF2 文件。在 Playwright context 的导航前，以 `context.route` 仅拦截该 CSS URL 与这 7 个确切文件 URL，分别用 `route.fulfill` 回放原始字节、`text/css` / `font/woff2` 内容类型和 `Access-Control-Allow-Origin: *`。四个标准探针各重跑一次，保留原断言和所有错误事件，不改 `dist`、不静音报错、不拦截其它请求。该对照不替代未拦截实跑。
- **20 轮软件切场补测**：桌面 1440×900、DPR 1，同一预览。在 Playwright `page.addInitScript` 包装 WebGL2 `drawArrays` / `drawElements`，按 context 去重计首次真实绘制，并对该 canvas 注册一次 `webglcontextlost`。用实验目录搜索切换「单摆 (简谐运动)」→「抛体运动 (平抛+斜抛)」→「单摆 (简谐运动)」，每次切换选 3D、等待画布有绘制并核对 `.stage-viewport canvas` 为 1；核对「绘制过的 context 数 − 已释放数」为 1，记录 `pageerror` 与上下文耗尽告警。此为额外观测，不是测量脚本内置项目，也不是显存测量。

## 2. 自动化实测结果

| 项目 / 命令 | 本地退出码 | 实测摘要 |
| --- | --- | --- |
| `npm ci --offline` / `npm run precheck` | 0 / 0 | Physics Core **1265**、Visualization **2156**（合计 **3421**）；Bridge 独立 **5/5**，不计入 3421。物理自检 **11 PASS / 0 FAIL**；录制源 **4 个可达模块**且无 `physics-core` 运行时依赖；入口和懒块预算通过。Lint 0 错误、19 警告。 |
| `verify-first-frame-smoke.cjs` | 原样 **1**；字体对照 **0** | 对照 3 次均过 3000 ms 门槛，平均 **536 ms**；3D/2D 非空，挂载前 **76.7 kB gzip**。 |
| `verify-overlay-drawer-smoke.cjs` | 原样 **1**；字体对照 **0** | 1440×900 / 1024×768 检查 Portal、遮罩、无横溢；390×844 / 320×844 相机与测量按钮可命中。 |
| `verify-portal-tokens.mjs` | 原样 **1**；字体对照 **0** | OCR Portal 继承暗/亮令牌；3D clear color 及 2D 画布两主题均非空。 |
| `verify-guidance-smoke.cjs` | 原样 **1**；字体对照 **0** | 导学 4 步前后切换、开关和回退场景均通过。 |
| `verify-scientific-playback-smoke.cjs` | **0** | 平抛独立数值与切视图；单摆 1.2 s 缺测、退出恢复。W15 720×450 CSS/DPR 2：深色 1.371 s 的 HUD/图表摆角 **−6.4° / −6.38°**，速度均 **0.74 m/s**；浅色 0.731 s 为 **−9.8° / −9.76°**，均 **0.62 m/s**。读数框 L/T/R/B **23/117/550.75/173** CSS px，与四个控件矩形的交集均 **0 px²**，暂停不跳帧。 |
| `verify-composition-field-playback.cjs` | **0** | **401** 样本；播放、环视时场线重建 **0** 次，有效松手替换轨迹 **1** 次。 |
| `measure-pendulum-browser.cjs … desktop` | **0** | 1440×900 CSS/DPR 1，WebGL buffer 826×690，SwiftShader。播放约 10 s：226 个间隔，rAF p50/p95 **50.0/50.1 ms**，游标 +10.032 s，**8853 draw**。暂停约 10 s：598 个间隔，rAF **16.7/16.7 ms**，**0 draw**，游标无变化。 |
| 20 轮桌面软件切场补测 | **0** | 绘制过的 context **2→42**、累计 lost **1→41**，该测量窗口内离开的 40 个均释放；舞台 Canvas 前后各 **1**，未观察到上下文耗尽或未捕获异常。 |

四项本地原样失败均报 `net::ERR_EMPTY_RESPONSE`；额外网络跟踪将失败定位到 Inter CSS，原样退出码没有改。回放原字体资源后四项全绿，生产产物 48 个文件的 SHA-256 验证仍一致；固定提交的 GitHub 原样 CI **四项均绿**，Pages 成功。

以同一处 GitHub Actions 作业日志对比历史包体，不把这两个提交间的不同运行时间当性能结论。入口是静态入口链，挂载前是浏览器观察到的首轮本地资源，两者不是同一指标。

| 实测 gzip（kB） | 历史 [`a108c40` CI](https://github.com/zhangjszs/physical-modelvis/actions/runs/47774919913/job/146479799871) | 固定 [`a7b0210` CI](https://github.com/zhangjszs/physical-modelvis/actions/runs/47805562131/job/146582499012) | 当次本地 |
| --- | ---: | ---: | ---: |
| 静态入口 / 70 kB 预算 | 13.4 | 13.5 | 13.5 |
| 挂载前所需资源 | 76.6 | 76.7 | 76.7（首个本地冷启动已采集，原探针因为外部网络退出 1） |
| Three 懒块 / 175 kB | 147.9 | 147.9 | 147.9 |
| GraphPanel 懒块 / 120 kB | 118.7 | 118.7 | 118.7 |


## 3. 已知限制与回退

- `VITE_PENDULUM_TIMELINE=off` 和 `VITE_PROJECTILE_TIMELINE=off` 是相互独立的构建期回退。单摆回退不依赖关闭录制源门禁；本证据包的共用产物使用默认开启，未切换回退后重跑整套探针。
- CSV 样本为独立生成的合成数据，**非实测**；`1.2 s` 是缺测，不等于零或临近帧。组合场用 Boris **批量求解后回放**，不是实时步进或实时积分服务。
- rAF/JS 堆、WebGL 上下文和 canvas 是浏览器观测值，**不是显卡帧时、显存或实体手机表现**。W15 为等效 CSS 视口，不是实体设备或浏览器菜单缩放。
- 本轮不以旧版本的场景数量证明固定 SHA 的全场景巡检成绩，也不把几个标准操作的通过扩写成所有教材场景验收。若平台外部网络报错，远端与本地各记各的退出码。

## 4. Owner 真机验收待填（未测）

按 [W25–26 真机验收单](device-acceptance.md) 保持同一设备、浏览器、DPR、视口、光照和相同条件，按基线 → 待验 → 待验 → 基线复测。桌面版本是 `82500052fd7038d2729bf90aca07e1c7db2ea782` 对本页固定 SHA，**不是**本页包体历史对照 `a108c40`。

| 桌面项目 | 设备 / 浏览器 / DPR / 视口 | 播放 10 s rAF p50/p95 | 暂停 10 s rAF p50/p95 / 静止 draw | 状态 |
| --- | --- | --- | --- | --- |
| 基线 `8250005` 两次 | | | | 未测 |
| 待验 `a7b0210` 两次 | | | | 未测 |
| 真机 200% 缩放、深/浅主题 | | | | 未测 |

| 20 次切场 | 前后 Canvas / 上下文耗尽 | 显存 / 峰值缓存（仅能确证时填） | 状态 |
| --- | --- | --- | --- |
| 基线 `8250005` | | | 未测 |
| 待验 `a7b0210` | | | 未测 |

| 实体手机路径（至少竖屏） | 设备 / OS / 浏览器 / 方向 / 视口 | 录屏、读数、复现结果 | 状态 |
| --- | --- | --- | --- |
| 单摆：1.371 s 暂停、2D/3D 切换、改摆长看周期 | | | 未测 |
| 独立 CSV：0.9 → 1.2 缺测 → 1.5 s，再反向 | | | 未测 |
| 匀强磁场：区分场线与批量轨迹，转镜头、暂停、恢复 | | | 未测 |
| 光电管：触控阴极 K / 阳极 A 和阈值说明 | | | 未测 |
