# AGENTS

本文件指导自动化助手在 Config Lens 项目中工作。

开始任务前，必须先阅读并遵循工作区公共规则 [../../AGENTS.md](../../AGENTS.md)，再阅读本文件。以下仅列出项目专属要求。

## 项目入口

- `DESIGN.md`：产品愿景、设计动机、最终体验、边界协作与成功标准。
- `README.md`：项目目录、开发与验证命令、打包与部署说明。
- `types/config-lens.d.ts`：领域模型、页面大纲、检索结果、筛选状态、变更计划、快照、孤立残留、用户偏好、视图状态与公开 API 契约（不进入发行包）。
- `types/foundry.d.ts`：Foundry V13 `fvtt-types/configuration` 扩展声明（不进入发行包）。
- `module/scripts/`：零构建原生 ESM 运行时代码；`module/styles/`：样式；`module/lang/`：中英本地化。
- `tests/`：纯领域逻辑与 `jsdom` 集成测试。

## 领域术语与约束

- **双模式同窗**：顶层区分 `settings`（设置模式）与 `keybindings`（按键模式），共享单页大纲、检索与快照能力，但不将快捷键行混排进普通设置表单。
- **单页与分节**：每个模式渲染一张连续页面，分节（`PageSection`）由 `outline.mjs` 按 `source` / `domain` / `ecosystem` 排列生成；检索与筛选只改变可见条目，不切换排列。编辑设置时只重建受影响的行与分节标题，保持滚动位置与焦点。
- **作用域与权限边界**：严格区分 `world`（世界，仅 GM 可改）、`user`（随用户账号同步）与 `client`（仅当前浏览器）。玩家视图、搜索、快照导入与孤立清理都必须遵守 Foundry 权限边界，不暴露或写入世界级设置与受限动作。
- **已提交状态 vs 变更计划**：工作台内对设置和快捷键的修改先进入本地 `change-plan` 草稿，应用时写入 Foundry 原生 `game.settings.set` / `game.keybindings.set`；按键改动即时生效、永不触发重载；设置重载影响区分 `world` 与 `client` 触发条目。
- **原生边界与零硬依赖**：不暴力拆解 `registerMenu` 子菜单内部表单；保留即时切换原生设置/控制入口开关；`module/module.json` 不声明 `relationships.requires`，对 `mod-manager`、`sidebar-layout`、`event-trace`、`runtime-monitor` 仅在运行时按需软检测。
- **静态检查与编码规范**：`module/scripts/*.mjs` 全部保持原生 ESM 与顶部 `// @ts-check`，通过 JSDoc `import('../../types/config-lens.d.ts').TypeName` 引用契约，不在注释中使用 `from '...'`；运行时判空采用 `typeof game !== "undefined"`，避免 `globalThis.game`。

## 验证与部署

完整测试与检查命令为 `pnpm test` 与 `pnpm run check`（包含本地化键校验、脚本语法检查与 `tsc --noEmit`）；发行打包命令为 `pnpm run package`。

验证重点覆盖：单页大纲与三种排列（功能域按模组归类、核心与系统按条目拆分）、空壳隐藏与分节折叠、双语/拼音/键值检索的页内筛选与清空后锚点保持、偏离默认值的语义比较、直接设置编辑与格式校验、按键录制时的 `/` 与 `Esc` 隔离、冲突优先级排序与按键反查、待保存变更计划与重载分流、快照差异预览与玩家推荐配置包边界、孤立残留清理只批量处理已卸载模组，以及原生入口即时切换。实机检查同时记录整页渲染与逐键检索耗时。界面变更在隔离的 Foundry V13 测试实例中验证，不修改正在运行的用户世界。
