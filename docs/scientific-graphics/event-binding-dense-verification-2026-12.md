# 离散事件、声明式绑定与高密曲线｜固定构建验收

2026-12-08。起点 `55e49c8764dd733ee5993093721bbf076a2267be`；三笔独立实现提交依次是 `b14dd20`、`52085c6`、`442e1ce`。本页生产证据固定于 `442e1ce5350b458c924071a0d6883b929bfd6c2d`（归档提交只改文档，不参与被测产物）。

## 已核实完成

Node `v24.22.3`、npm `11.19.1`、云端无头 Chromium `140.0.7339.186`。各探针共用同一份 Pages 子路径构建；探针前后逐文件 SHA-256 校验一致，校验清单的 SHA-256 为 `13ba9b4ec23048dba9e21096f377886eb09728f24a27f058cfa856dee110c274`。在独立检出中复跑：

```sh
git checkout --detach 442e1ce5350b458c924071a0d6883b929bfd6c2d
npm ci
VITE_BASE_PATH=/physical-modelvis/ npm run precheck
(cd visualization && VITE_BASE_PATH=/physical-modelvis/ ../node_modules/.bin/vite preview --host 127.0.0.1 --port 4245)
```

另一个终端使用同一个 preview，必要时将 `BROWSER_EXECUTABLE` 和 `COMPOSITION_CHROME_EXECUTABLE` 指向本地 Chromium：

```sh
export BASE_URL=http://127.0.0.1:4245/physical-modelvis/
export DIST_DIR=visualization/dist
node scripts/verify-scientific-playback-smoke.cjs
node scripts/verify-composition-field-playback.cjs
node scripts/verify-dense-series.cjs
```

| 检查 | 实测结果 | 退出码 |
| --- | --- | --- |
| 根目录 `precheck` | Core 1265 / Visualization 2207 / Bridge 5；物理自检 11/11；录制源 4 个可达模块，无 `physics-core` 运行时依赖 | 0 |
| 碰撞 A：新运行发布 | 数值输入和滑块同步到 −5。150 ms 实时防抖后，`t=0` 的同帧读数从 +5/0 切换到 +5/−5 m/s | 0 |
| 碰撞 B：跨事件及回退 | 0.399 s 为 +5/−5，0.400 s 为 −5/+5 m/s；3D 绘制后回退取前段，再前进取碰后值。单测额外校验同一事件时刻显式前侧和默认后侧的取值 | 0 |
| 单摆绑定与 W15 | Gallery 求解器与合成 CSV 都显示有值标注；缺测时隐藏并说明原因，单测单独覆盖位置存在但摆角缺测或单位未知。720×450 CSS、DPR 2：暗色 1.371 s 的 HUD/图表摆角 −6.4°/−6.38°、速度 0.74/0.74 m/s；亮色 0.731 s 为 −9.8°/−9.76°、0.62/0.62 m/s；四个遮挡矩形交集均为 0 | 0 |
| 组合场批量回放 | 401 个轨迹样本；播放、拨游标与环视期间静态场线重建 0 次；一次有效拖放只替换 1 次轨迹 | 0 |
| 独立高密 SVG | 12,000 个原始样本 → 186 个显示点；峰 250.125、谷 −190.375（任意幅值单位）；3 段线、2 个缺口；1.001 s 读取未绘制的原始值 1.127468825108325，4.101 s 保持缺测；面板只在点击后下载 | 0 |
| 懒块预算 | GraphPanel 121,903 → 122,120 B gzip（Node zlib，+217 B；限额 122,880 B，剩余 760 B）。独立高密入口 1,418 B gzip，阶段 3 未增加 GraphPanel 的 gzip 体积 | 0 |

碰撞页面的数值框没有额外的失焦提交。参数修改进入 store 后触发工作台防抖；通过当前场景与加载版本检查，读取最新参数求解，再发布新结果。「运行仿真」按钮只在禁用实时更新的场景出现。生产探针等待新运行读数，不用固定休眠代替发布确认。`VITE_COLLISION_TIMELINE=off` 回退构建通过，单测确认旧时钟接管且碰撞读数仍保留离散跳变。

高密证据对拍的是每个无缺测子桶的原始峰谷、四个注入极值和首尾端点；不把降采样描述成保留任意信号的全部局部拐点。SVG 像素坐标可舍入，源数据和游标读数不舍入。

## 待实机验收

桌面 GPU 与实体手机均**未测**。浏览器探针只证明交互、同帧读数和语义布局，不代表真机帧时、显存占用或手机通过。实机复验按[设备验收单](device-acceptance.md)。

## 未改动或刻意延后

未改求解公式、既有单摆/光电管 Rig、组合台 Boris 批量回放、React 19 或历史归档；未重跑全量 123 场景；未打 Tag 或正式发版。高密曲线仅服务独立入口，不进入 GraphPanel 的渲染路径。

## 建议下一步

保留当前固定构建作为设备验收基线。恢复真机验收时优先复演碰撞前后单步、单摆缺测及手机读数可见性；先留证，再决定是否扩展到其它离散事件场景。
