# Config Lens · 配置工作台

面向 Foundry VTT V13 的统一设置与按键配置工作台。以多维导览、可定位的全局检索、按键反查、可审查的变更计划与配置快照替代按模组字母表平铺的原生配置表单。

产品愿景、设计动机与成功标准见 [DESIGN.md](DESIGN.md)。

## 核心能力

- **同窗双模式与四维导览**：在顶部切换「设置」与「按键」主模式，左侧支持按「功能域（含自定义分组）」「模组生态」「来源目录」「常用与状态」组织全部可见配置，并自动隐藏无可见项的空壳模组。
- **双语/拼音全局检索与按键反查**：同时匹配本地化名称、说明、下拉选项、模组名、英文原文与注册键，支持模糊匹配与中文拼音检索；按键反查模式可直接按下组合键查看占用动作、所属模组与执行优先级；清空搜索时保持当前选中项锚点。
- **直接编辑与显性状态**：工作台内直接编辑开关、数值与滑块、可筛选下拉框、文本、颜色、文件路径及 JSON 文本，直观呈现作用域徽标、默认值偏差与单项还原、重载代价、排查模式键值对照、显性子菜单卡片与同模组快捷键分节。
- **安全改键与冲突可视化**：按键模式支持多组绑定增删改与单项恢复默认，录制期间隔离 `/` 与 `Esc` 并遵守受保护键、不可编辑绑定与保留修饰键；自动检测并按优先级与注册顺序展示键位冲突，并附带只读鼠标操作速查。
- **可审查变更计划与可控重载**：跨模组设置与按键改动汇聚在待保存变更抽屉中，支持逐条对比与撤销、应用而不关闭窗口、透明列出触发重载的具体设置并区分立即重载或稍后重载。
- **星标、近期记录、配置快照与孤立清理**：支持个人星标与近期修改回退；支持按范围或「玩家推荐配置包」导出与带差异预览的选择性导入、本地还原点，以及已停用/卸载模组孤立残留键的只读审视与显式清理。
- **原生入口自由切换**：提供「使用原生设置界面」与「使用原生控制配置」即时开关，页脚常驻一键打开原生窗口的兜底入口。

## 目录结构

- `module/module.json`：Foundry V13 模组清单（零构建、零硬依赖）。
- `module/scripts/catalog.mjs`：设置、子菜单、快捷键与鼠标操作的归一化、四维导航与冲突检测纯逻辑。
- `module/scripts/search.mjs`：双语/拼音/模糊检索、命中归因、组合筛选与按键反查纯逻辑。
- `module/scripts/change-plan.mjs`：统一本地变更计划、重载评估、输入校验与近期修改记录纯逻辑。
- `module/scripts/snapshot.mjs`：版本化配置快照导出/解析/差异预览、还原点与孤立残留检测纯逻辑。
- `module/scripts/storage-adapter.mjs`：Foundry 原生设置/按键读写、双语回退提取与个人偏好持久化壳层。
- `module/scripts/app.mjs`：Foundry V13 `ApplicationV2` 双模式工作台界面与交互。
- `module/scripts/main.mjs`：模组设置、侧栏原生入口接管、快捷键、公开 API 与可选工作区模组衔接。
- `module/styles/config-lens.css`：适配 Foundry 明暗主题的工作台样式。
- `module/lang/`：`en.json` 与 `cn.json` 双语本地化资源。
- `types/`：TypeScript 领域契约与 `fvtt-types` 配置扩展（不进入发行包）。
- `tests/`：纯领域逻辑与 `jsdom` 界面集成测试。
- `tools/`：`check-lang.mjs` 本地化校验与 `package.mjs` 发行打包脚本。

## 开发与验证

在项目根目录运行：

```sh
pnpm install
pnpm test
pnpm run check
```

- `pnpm test`：运行纯领域逻辑与 `jsdom` 集成测试。
- `pnpm run check`：依次执行本地化键校验（`tools/check-lang.mjs`）、全部脚本语法检查（`node --check`）及静态类型检查（`tsc --noEmit`）。
- 实机界面验证通过工作区根目录的 `tools/fvtt-dev.mjs` 在隔离 Foundry V13 实例中进行，不修改用户世界数据。

## 打包与部署

```sh
pnpm run package
```

命令生成 `dist/config-lens-v<version>.zip`，压缩包顶层目录为 `config-lens/`，仅包含 `module/` 下的运行时文件。安装时将解压后的 `config-lens/` 目录放入 Foundry 数据目录的 `Data/modules/`，重启 Foundry 并在世界的模组管理中启用 **Config Lens · 配置工作台**。

## 边界说明

- 所有游戏设置与快捷键读写直通 Foundry 原生存储与权限模型，停用或卸载 Config Lens 后所有配置保持完整有效。
- 第三方通过 `registerMenu` 注册的子菜单窗口保持原模组自有实现，Config Lens 仅提供统一入口并在打开子菜单时保留未保存草稿。
- 零外部依赖；若工作区同时启用 `mod-manager`、`sidebar-layout`、`event-trace` 或 `runtime-monitor`，则自动提供轻量跳转衔接，缺席时静默隐藏。
