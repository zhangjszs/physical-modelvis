# GraphPanel 生产包构成与减重试验

基线：`dc7d230eda6c0098bd85d040d27500a6c6ece3eb`，Node 24.22.3、npm 11.19.1、锁定的 Recharts 3.11.3。命令：

```sh
npm ci
npm run build:core
VITE_BASE_PATH=/physical-modelvis/ npm run build:viz
npm run check:bundle
VITE_BASE_PATH=/physical-modelvis/ npm run build -w visualization -- --sourcemap --outDir /tmp/physvis-graph-profile
```

前四条衡量普通生产产物。最后一条仅生成审计用 source map，不部署 map。普通 GraphPanel gzip **121,904 字节**（119.0 KiB），预算 122,880 字节，余 976 字节；入口为 13.5 KiB。压缩后跨模块共享字典，不宜按源文件大小分摊 gzip。以下为 source map 生成代码映射区间的 **未压缩**字节数，合计口径不含行分隔符：

| 归属 | 映射字节 |
| --- | ---: |
| Recharts | 288,873 |
| D3 全族 | 74,444 |
| es-toolkit | 14,214 |
| decimal.js-light | 12,889 |
| Redux Toolkit / Redux / React Redux / Redux Thunk / Reselect / Immer | 28,125 |
| 项目代码 | 7,853 |
| 其它库、无映射与附注 | 8,510 |

当前图表调用使用 Recharts 的具名 ESM 入口；包已声明 `sideEffects: false`。只重写项目胶水代码或替换为私有深导入，无法合理预期节约 3–5 KiB，且不值得把坐标轴、比较序列、图例、工具提示和播放游标的配合置于风险中。

两项构建试验均撤回，未修改门禁：

1. 将图表独有 Redux 家族拆成一块：GraphPanel 108.9 KiB + 状态块 12.6 KiB，合计约 121.5 KiB，高于原 119.0 KiB；且新的状态块被 bootstrap 依赖链引用，不能将这种转移记为优化。
2. 使用已安装的同版 `decimal.js-light` 的 ESM 入口：GraphPanel 121,897 字节，只省 7 字节；不保留对传递依赖内部路径的绑定。

因此本阶段保留原图表实现和预算。后续若继续减重，先以生产网络依赖闭包和交互探针证明真实下载减少，再讨论图表组件替换，而不是增加分包预算。
