# Lab OS 跨域集成（Bridge v1 候选）

源协议固定于 [OS 475d78f](https://github.com/zhangjszs/kerwin-lab-os/blob/475d78f56f9470390520f567c55d8957b10728c6/docs/EMBED_PROTOCOL.md)；SDK 从同一提交的 public/sdk 复制，仅额外拒绝数组 payload，与宿主的对象校验一致。无运行时外部 SDK、通配符、凭据、远程执行。仅 HTTPS、不同 Origin、直接父窗口、embed=os 激活。APP_READY 只在场景配置加载及 Suspense 内容挂载后发送，不等于宿主已确认或仿真已验证。主题经现有 store 同步；可见性为提示，不暂停或修改物理时间轴。嵌入模式不挂载 OCR 面板，独立访问仍保留原功能。

## Cloudflare Pages（Owner 配置，尚未部署）
- Git 仓库：zhangjszs/physical-modelvis，先通过独立审查，再选择确切获准分支/提交进行预览；不得假定已创建项目。
- Framework preset: None；Root directory: 仓库根目录（留空或 /）；Node: 26（NODE_VERSION=26，与 mise/CI 一致；实际平台支持需核验）。
- Build command: npm run build；Build output directory: visualization/dist。
- 不设置 VITE_BASE_PATH 或 VITE_OCR_PROXY_URL，不提供 OCR 服务凭据。若默认依赖安装不可用，使用 npm ci 后执行 npm run build；保留 lockfile。
- GitHub Pages 原子路径工作流不修改。独立构建根路径由现有 Vite 默认值提供；_headers 由 Vite public 复制，Cloudflare 才应用 HTTP 响应头。
- 取得实际 HTTPS 地址后用 curl -fsSI <实际地址> 验证 CSP frame-ancestors https://zhangjszs.github.io; 以及没有冲突的 X-Frame-Options；同一 GitHub Pages Origin 下不同路径不是独立 Origin。CSP 只能限制到 Origin，不能隔离该 Origin 下的 OS 路径和其他站点。

## 验证与限制
- npm run test:bridge 为独立 Node 单元套件，不计入原有 core/viz Vitest 统计；CI 和 precheck 必须通过该套件，原门禁保留。
- CI 在上传原 GitHub Pages 子路径构建产物后另跑根路径构建与 _headers 检查，部署仍只使用原上传产物。
- 独立 Origin、真实 HTTP 响应头、生产浏览器握手、真实主题与独立访问回归均需验收。不得将模拟消息测试视为线上证据。
- 若懒加载初始化超过宿主八秒超时，或后续导航使会话失效，宿主保留回退与显式重试；不放宽宿主超时或 CSP。实际性能需要生产验收。
