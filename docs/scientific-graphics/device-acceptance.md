# Scientific Graphics｜W25–26 真机验收单

验收对象是已实现的单摆、CSV 两源回放、组合场和光电管专题；不是所有教材场景、实时求解引擎或 WebOS 跨域部署。桌面 GPU 和实体手机分别登记，不能用窄视口代替手机。

## 桌面：双版本帧时

对照基线 `82500052fd7038d2729bf90aca07e1c7db2ea782` 和待验的生产构建，各用干净检出、相同 Node 版本和以下命令构建及预览：

```sh
npm ci
npm run build:core
VITE_BASE_PATH=/physical-modelvis/ npm run build:viz
npm exec -w visualization -- vite preview --host 127.0.0.1 --port 4173
```

在包含 [测量脚本](../../scripts/measure-pendulum-browser.cjs) 的检出中运行。将变量 `BUILD_SHA` 填为被测构建的完整提交号；脚本只记录该值，不会替操作者证明构建来源。默认使用 Playwright Chromium，也可用 `BROWSER_EXECUTABLE` 指定本机 Chromium 可执行文件。

```sh
npx playwright install chromium
HEADED=1 node scripts/measure-pendulum-browser.cjs http://127.0.0.1:4173/physical-modelvis/ "${BUILD_SHA}" desktop
```

插电、保持窗口在前台、关闭其它高负载程序，保持浏览器、DPR、视口及光照设置一致。预热后按基线 → 待验 → 待验 → 基线各测一遍，保留 JSON；软件渲染或无法确认显卡时标记为非真机 GPU 证据。Windows PowerShell 使用 `$env:HEADED='1'` 和 `$env:BUILD_SHA` 传入变量。

- 从 0.75 s 开始以 30 s 模拟时长和默认 1× 播放，采集 10 s；暂停稳定后再采集 10 s。p50/p95 是页面 rAF 间隔，不是 GPU 耗时。WebGL draw call 计数只统计主舞台，不等同于帧数。
- 播放有绘制，暂停后游标保持不动且主舞台无绘制；p95 若重复偏离基线逾 10%，先查样本波动和运行条件，不直接归因为代码。
- 另做 20 次「单摆 → 平抛 → 单摆」。记录切换前后是否残留 Canvas、是否出现 WebGL 上下文耗尽，和能确证的资源指标。没有可用的显存或峰值缓存观测时填「未测」，不以标签页内存替代。

## 实体手机：复演四条路径

在待验的同一构建上用手机原生浏览器操作（记录设备、系统、浏览器、屏幕方向和可用视口）。

1. **单摆**：在数据面板暂停到 1.371 s，切 2D/3D 再返回，游标不跳；改变摆长，能从图或读数辨认周期变化。
2. **独立 CSV**：依次定位 0.9、1.2、1.5 s，再反向拖回。1.2 s 明确缺测，不画幽灵摆球或速度箭头，曲线断开。
3. **匀强磁场**：从组合台打开预设，区分标为静态的场线和粒子批量回放轨迹。转相机、暂停再恢复；过程无卡死，不把回放写成实时积分。
4. **光电管**：用键盘（桌面）或触控（手机）切阴极 K、阳极 A 和阈值说明。标注和关键读数可见，几何高亮不会改变物理结果。

桌面补测 200% 缩放、深浅主题，手机至少测竖屏。每项附时间点、截图和可见的实际读数；失败单独登记复现条件。真机没有测到帧时或 GPU 数据就明确填「未测」。本验收不包含改域名、打 Tag 或发版。
