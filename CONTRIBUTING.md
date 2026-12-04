# 贡献指南

## 本地搭建

使用与 CI 一致的 Node.js 版本，见 [mise.toml](./mise.toml)。在根目录安装一次即可装齐 npm workspaces 的依赖，并安装 Husky 钩子。

```bash
git clone https://github.com/zhangjszs/physical-modelvis.git
cd physical-modelvis
npm ci
npm run build:core
npm run dev -w visualization
```

课堂工作台默认运行在 `http://localhost:3000/`。引擎源码变化后，先重建 `physics-core`，再验证前端。按改动查阅[工程契约](./AGENTS.md)和[开发指南](./docs/DEVELOPMENT_GUIDE.md)。

## 提交改动

- 个人维护默认基于最新 `main`，在适用验证通过后直接快进推送并核对 CI。PR 可用于留证或协作，不为个人开发强制建 PR 或等待独立 Review。外部贡献者可使用 fork 提交 PR；详见[研发工作流](./docs/WORKFLOW.md)。
- 提交前按改动范围运行相关检查并自审 diff。推送前须通过 `npm run precheck`，正常推送由 Husky 自动执行。使用 PR 时填写[模板](./.github/PULL_REQUEST_TEMPLATE.md)并提供本次改动的验证证据。
- 需要持续跟踪的问题先搜索现有 GitHub Issues，再按[对应模板](./.github/ISSUE_TEMPLATE/)提供复现条件、预期与实际行为或待决事项。

贡献即表示你同意你的贡献将以 [MIT License](./LICENSE) 发布。
