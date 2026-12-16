<div align="center">

<img src="assets/icon.png" alt="" width="128" height="128" />

<h1>Pro Designer</h1>

<p><strong>跨框架设计工程插件：Oklch 配色主题、隔离视觉原型与工程交付。</strong></p>

<p>
  <a href="https://agent-plugins.org"><img src="https://img.shields.io/badge/Agent_Plugins-v1.0.0-162133?style=flat-square" alt="" title="Agent Plugins v1.0.0" /></a>&nbsp;<a href="https://github.com/hoshiori-dev/pro-designer/releases"><img src="https://img.shields.io/github/v/release/hoshiori-dev/pro-designer?style=flat-square&color=4A5568" alt="" title="最新版本" /></a>&nbsp;<img src="https://img.shields.io/badge/clients-Codex%20%C2%B7%20Antigravity%20%C2%B7%20ChatGPT-1E293B?style=flat-square" alt="" title="支持客户端：Codex、Antigravity、ChatGPT" />&nbsp;<a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2B6CB0?style=flat-square" alt="" title="Apache-2.0 License" /></a>
</p>

<p>
  <a href="README.md">English</a> &nbsp;&middot;&nbsp; <strong>简体中文</strong>
</p>

<p>
  <a href="#安装方式">安装方式</a> &nbsp;&middot;&nbsp;
  <a href="#使用入口与典型场景">入口与场景</a> &nbsp;&middot;&nbsp;
  <a href="#设计与代码如何分离">设计与代码</a> &nbsp;&middot;&nbsp;
  <a href="#包含的组件">包含的组件</a> &nbsp;&middot;&nbsp;
  <a href="#开源协议">开源协议</a>
</p>

</div>

---

Pro Designer 是一款在编写前端业务代码之前使用的设计工程插件。
你可以从情绪板或既有视觉参考起步，在本地浏览器调色台中调校明暗两套 Oklch 配色，并将结果编译为包含 `DESIGN.md` 规范与 CSS Token 的独立主题技能（Theme Skill）。

主题定型后，你可以在生产 `src/` 目录之外搭建隔离的 UI 原型验证效果，再导出多视口截图与 `HANDOFF.md` 交付规范。
由于原型只使用静态模拟数据，设计 Token 也存放在独立目录中，这套流程不绑定前端框架，React、Vue、纯 HTML、Remotion 或 Three.js 项目都能直接使用。

## 安装方式

Pro Designer 遵循开放的 [Agent Plugins v1.0.0](https://agent-plugins.org) 规范，不包含特定客户端的私有适配目录。
安装后，全部 7 个 `pds-*` 工作流技能与 4 个功能性 Craft 技能会自动加载。

### Codex

在 Codex 插件管理器中直接添加仓库地址 `https://github.com/hoshiori-dev/pro-designer`，或从 [GitHub Releases](https://github.com/hoshiori-dev/pro-designer/releases) 下载 `pro-designer-<version>.zip` 压缩包导入。
（本仓库仅提供便携式根目录 `plugin.json`，刻意未包含 `.agents/plugins/marketplace.json` 清单。）

### Antigravity

执行一条命令即可从仓库地址安装：

```bash
agy plugin install https://github.com/hoshiori-dev/pro-designer
```

### ChatGPT 与其他 Agent Plugins 客户端

在支持 Agent Plugins v1.0.0 的客户端插件管理器中添加 `https://github.com/hoshiori-dev/pro-designer`，或从 [GitHub Releases](https://github.com/hoshiori-dev/pro-designer/releases) 导入发行包 `pro-designer-<version>.zip`。

### 单体技能发行包（单技能 / Gemini 网页版导入）

每次带版本号的 GitHub Release 还会为相对上一版发生变更的技能单独发布 `<skill-name>.zip`（压缩包根目录即为 `SKILL.md`）。
若技能内附带了 Node.js 辅助脚本（`scripts/*.mjs`），发行页会同步提供移除了 `scripts/` 目录的 `<skill-name>-gemini.zip`，方便直接上传到 Gemini 网页版（**自定义 -> 技能 -> 上传**）。

因为 `-gemini.zip` 移除了 `scripts/`，`SKILL.md` 里提到的本地脚本命令不会在 Gemini 网页版里运行。
需要运行脚本时，请在本地支持脚本的客户端中使用标准包。

| 技能 | 标准包（含脚本） | Gemini 网页版包（无脚本） | 原生适配 Gemini 网页版 |
| :--- | :--- | :--- | :--- |
| **`pds-workspace`** | <!-- skill-download:pds-workspace --> [pds-workspace.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-workspace.zip) | <!-- skill-download-gemini:pds-workspace --> [pds-workspace-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-workspace-gemini.zip) | 否（原生含 `scripts/*.mjs`，`-gemini.zip` 移除脚本） |
| **`pds-design-distiller`** | <!-- skill-download:pds-design-distiller --> [pds-design-distiller.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-design-distiller.zip) | <!-- skill-download-gemini:pds-design-distiller --> [pds-design-distiller-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-design-distiller-gemini.zip) | 否（原生含 `scripts/*.mjs`，`-gemini.zip` 移除脚本） |
| **`pds-theme-explorer`** | <!-- skill-download:pds-theme-explorer --> [pds-theme-explorer.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-theme-explorer.zip) | <!-- skill-download-gemini:pds-theme-explorer --> [pds-theme-explorer-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-theme-explorer-gemini.zip) | 否（原生含 `scripts/*.mjs`，`-gemini.zip` 移除脚本） |
| **`pds-case-builder`** | <!-- skill-download:pds-case-builder --> [pds-case-builder.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-case-builder.zip) | <!-- skill-download-gemini:pds-case-builder --> [pds-case-builder.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-case-builder.zip) | **是**（原生不含脚本） |
| **`pds-theme-compiler`** | <!-- skill-download:pds-theme-compiler --> [pds-theme-compiler.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-theme-compiler.zip) | <!-- skill-download-gemini:pds-theme-compiler --> [pds-theme-compiler-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-theme-compiler-gemini.zip) | 否（原生含 `scripts/*.mjs`，`-gemini.zip` 移除脚本） |
| **`pds-visual-prototyper`** | <!-- skill-download:pds-visual-prototyper --> [pds-visual-prototyper.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-visual-prototyper.zip) | <!-- skill-download-gemini:pds-visual-prototyper --> [pds-visual-prototyper.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-visual-prototyper.zip) | **是**（原生不含脚本） |
| **`pds-handoff`** | <!-- skill-download:pds-handoff --> [pds-handoff.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-handoff.zip) | <!-- skill-download-gemini:pds-handoff --> [pds-handoff-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-handoff-gemini.zip) | 否（原生含 `scripts/*.mjs`，`-gemini.zip` 移除脚本） |
| **`typography-mechanics`** | <!-- skill-download:typography-mechanics --> [typography-mechanics.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/typography-mechanics.zip) | <!-- skill-download-gemini:typography-mechanics --> [typography-mechanics-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/typography-mechanics-gemini.zip) | 否（原生含 `scripts/*.mjs`，`-gemini.zip` 移除脚本） |
| **`oklch-color-ops`** | <!-- skill-download:oklch-color-ops --> [oklch-color-ops.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/oklch-color-ops.zip) | <!-- skill-download-gemini:oklch-color-ops --> [oklch-color-ops-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/oklch-color-ops-gemini.zip) | 否（原生含 `scripts/*.mjs`，`-gemini.zip` 移除脚本） |
| **`accessibility-audit`** | <!-- skill-download:accessibility-audit --> [accessibility-audit.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/accessibility-audit.zip) | <!-- skill-download-gemini:accessibility-audit --> [accessibility-audit-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/accessibility-audit-gemini.zip) | 否（原生含 `scripts/*.mjs`，`-gemini.zip` 移除脚本） |
| **`design-md`** | <!-- skill-download:design-md --> [design-md.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/design-md.zip) | <!-- skill-download-gemini:design-md --> [design-md-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/design-md-gemini.zip) | 否（原生含 `scripts/*.mjs`，`-gemini.zip` 移除脚本） |

### Claude Code（当前暂不推荐）

> [!WARNING]
> **当前不推荐在 Claude Code 上使用 Pro Designer。**
> 本项目只维护 Agent Plugins v1.0.0 可移植基线，不提供 Claude Code 私有适配目录。
> 相比 Codex、Antigravity 和 ChatGPT，Claude Code 目前缺少对开放插件规范及本地可视化调试流程的原生支持，因此一等兼容将在规范对齐后再行推进。

<details>
<summary>Claude Code 手动安装方法（非官方兼容方案）</summary>

如果你仍想在 Claude Code 中试用，可以克隆仓库后将每个技能目录完整复制到 `~/.claude/skills/`（或项目目录 `.claude/skills/`）：

```bash
git clone https://github.com/hoshiori-dev/pro-designer.git
```

```bash
mkdir -p ~/.claude/skills
```

```bash
cp -R pro-designer/skills/* ~/.claude/skills/
```

复制时请保留每个技能子目录完整结构，确保 `SKILL.md` 能够按相对路径找到附带的 `scripts/` 和 `assets/`。
若需要在 Claude Code 中生成情绪板，请自行配置生图 MCP，或手动将图片保存为 `.pro-designer/workspace/moodboard.png`。

</details>

### 运行环境要求

| 依赖 | 要求 | 用途 |
| :--- | :--- | :--- |
| **Node.js `>= 20`** *（或 Bun `>= 1.1`）* | 必需 | 运行插件附带的设计工程脚本 |
| **Playwright + Chromium** | 可选 | 用于 `pds-design-distiller` 采样网页与解码非 PNG 参考图、`pds-theme-compiler` 导出 16:9 `palette-spec.png` 色卡、`pds-handoff` 截取多视口页面，以及 `accessibility-audit` 检查真实 DOM |

## 使用入口与典型场景

### 显式调用入口

在对话中直接点名技能，或描述你的设计任务让助手自动路由到对应入口：

- **工作流阶段（`pds-*`）：**
  - `pds-workspace`：查看或设置 `themesDir`、`casesDir` 与 `prototypesDir`
  - `pds-design-distiller`：从既有海报、截图或网页提取色彩、排版与版式信号，生成衍生主题种子
  - `pds-theme-explorer`：从零搭建情绪板、交互式 Oklch 调色台与多媒介测试用例
  - `pds-case-builder`：编写面向 Web、印刷海报、动效或 3D 的自定义评测套件
  - `pds-theme-compiler`：把定稿的探索区打包为独立 Theme Skill（含 `DESIGN.md`、Token 与色卡）
  - `pds-visual-prototyper`：挂载 Theme Skill，在 `src/` 之外搭建隔离 UI 原型
  - `pds-handoff`：截取多视口画面并输出 `HANDOFF.md` 交付文档
- **独立 Craft 工具：**
  - `typography-mechanics`：筛选 OFL 开源字体、计算流式 `clamp()` 字阶、对齐中西文回退度量并生成字样对比页
  - `oklch-color-ops`：锁定色相求解 APCA/WCAG 亮度、推导色阶与等亮度图表配色、聚类收敛旧 CSS 颜色
  - `accessibility-audit`：计算 APCA/WCAG 对比度矩阵、模拟色觉障碍混淆、检查光敏闪烁与真实 DOM 触控目标
  - `design-md`：生成、校验、对比与导出 Google Labs `DESIGN.md` 规范

### 典型使用场景

| 目标 | 示例提示词 |
| :--- | :--- |
| **配置资产目录** | *“用 `pds-workspace` 在 `.pro-designer.json` 中把 `themesDir` 设为 `design/themes`，`casesDir` 设为 `design/cases`，`prototypesDir` 设为 `design/prototypes`。”* |
| **从海报或网页提取风格** | *“用 `pds-design-distiller` 分析这张展览海报（或 `https://example.com`），保留它的留白节奏和对比度规则，把主色改为暗炭底配青碧强调色后进调色台微调。”* |
| **从零探索视觉主题** | *“用 `pds-theme-explorer` 探索一套暖纸底配朱红点缀的编辑风主题，先出情绪板，再打开调色台。”* |
| **创建自定义测试套件** | *“用 `pds-case-builder` 为暗色金融看板和平面宣传海报新建一套 Case Suite。”* |
| **编译 Theme Skill** | *“调色台配色满意了，运行 `pds-theme-compiler` 编译为带合规 `DESIGN.md` 的独立 Theme Skill。”* |
| **校验或导出 `DESIGN.md`** | *“用 `design-md` 检查当前 `DESIGN.md` 的结构与 Token，并导出 Tailwind `@theme` CSS。”* |
| **搭建隔离界面原型** | *“挂载刚才编译的主题，用 `pds-visual-prototyper` 搭建定价页与设置页的视觉原型。”* |
| **生成工程交付文档** | *“桌面端和移动端原型都确认了，跑一遍 `pds-handoff` 截图并写出 `HANDOFF.md`。”* |
| **排查页面无障碍与对比度** | *“用 `accessibility-audit` 检查 `http://localhost:3000` 的对比度、红绿色盲安全性以及 24px 最小点击热区。”* |
| **设置中西文字体与字阶** | *“用 `typography-mechanics` 筛选几何无衬线与中文黑体组合，并生成 `type-specimen.html` 样本。”* |

### 适用与跳过场景

| 适合使用 | 可以直接跳过 |
| :--- | :--- |
| **确立新视觉方向**：在改动业务代码前，把情绪板或设计简报整理为平衡的明/暗 Oklch 配色、色阶和字阶。 | **日常小修小补**：成熟项目里的文案修正、单组件样式微调或零星 Bug 修复不需要重走探索流程。 |
| **不碰业务逻辑的界面翻新**：先在隔离原型中验证布局与表面质感，确认后再接入真实路由与状态。 | **后端或非视觉开发**：接口编写、数据库迁移、基础设施和纯业务逻辑不在设计工程范围内。 |
| **保持多媒介视觉一致**：把同一套主题同时放到 Web 界面、印刷海报、动态视频和 3D 场景里检验。 | **品牌规范已锁定**：配色、字体与组件样式已经完全确定时，按需单独调用 Craft 检查技能即可。 |
| **核查排版、色彩或无障碍**：随时测量 APCA/WCAG 对比度、色盲区分度、字阶、中西文对齐和 DOM 目标尺寸。 | **指望一键全自动改稿**：Craft 工具只给出客观测量值和可选修改方案，不会擅自改掉你的设计。 |

### 工作流

Pro Designer 将**风格探索**、**主题封装**、**隔离原型**和**工程交付**拆成四个阶段：

```mermaid
flowchart LR
    RD["pds-design-distiller<br/>(可选：从平面/网页学习)"] -.->|理念提炼与融合种子| EX
    CB["pds-case-builder<br/>(可选：自定义测试套件)"] -.->|用例基准| EX
    EX["1. pds-theme-explorer<br/>(探索与调参)"] --> CP["2. pds-theme-compiler<br/>(编译主题技能)"]
    CP --> VP["3. pds-visual-prototyper<br/>(隔离视觉原型)"]
    VP --> HO["4. pds-handoff<br/>(视觉与规范交付)"]

    CR["Craft 技能<br/>typography-mechanics · oklch-color-ops<br/>accessibility-audit · design-md"] -.->|按需辅助| EX
    CR -.->|按需辅助| VP
    CR -.->|按需辅助| HO
```

| 阶段 | 目标 | 过程 | 主要产出 |
| :--- | :--- | :--- | :--- |
| **1. 探索（Explore）** | 定下色彩、氛围与跨媒介质感 | 从情绪板起步，或由 `pds-design-distiller` 从参考作品融入你的想法后生成种子，在调色台调整并在 Web、海报、动效和 3D 用例中试跑。 | 确认的配色工作区、交互调色台与收敛用例 |
| **2. 编译（Compile）** | 把风格沉淀为可复用资产 | 将收敛的方案封装为独立 Theme Skill，包含合规的 Google Labs `DESIGN.md`、精简 `SKILL.md`、Token 和 16:9 色卡。 | 可挂载到任意项目的独立 Theme Skill 目录 |
| **3. 原型（Prototype）** | 在真实界面上检验效果 | 读取项目现有的样式技术栈，在 `src/` 外用静态模拟数据搭建交互视觉原型。 | 存放在 `prototypesDir` 的多视口隔离原型 |
| **4. 交付（Handoff）** | 交付规范而不夹带原型代码 | 截取桌面与移动端画面，写出涵盖布局、Token、动效和边界情况的 `HANDOFF.md`。 | 已验证的多视口截图与精简 `HANDOFF.md` |

> [!TIP]
> 四个阶段不必每次都从头跑完。
> 已有 Theme Skill 时可以直接从 `pds-visual-prototyper` 开始；只想排查现有代码的颜色、字体或无障碍问题时，单独调用四项 Craft 技能即可。

## 设计与代码如何分离

- **与前端框架解耦：** 视觉规范存放在独立的 Theme Skill（`DESIGN.md` 与 CSS/Oklch Token）中，原型则放在隔离目录里并使用静态数据。`pds-handoff` 冻结界面后，开发拿到的是截图和五段式 `HANDOFF.md` 规范，无论用 React、Vue、纯 HTML、Remotion 还是 Three.js 都能直接实现，不会把原型里的样板代码拖进 `src/`。
- **客观测量而不替代审美：** `typography-mechanics`、`oklch-color-ops`、`accessibility-audit` 和 `design-md` 负责计算 APCA/WCAG 对比度、色觉障碍混淆对、`clamp()` 字阶、中西文 `size-adjust` 参数以及 YAML Schema 合法性。工具只输出实测数据和可选改动方案，配色和版式决定权留在人手里。
- **临时草稿区 `.pro-designer/` 与长期目录分开管理：**
  - `.pro-designer/` 存放探索草稿（`workspace/`）、临时交付包（`handoff/`）以及可选的本地未追踪 `config.json`。技能不会擅自修改 `.gitignore`；如果检测到 Git 仓库尚未忽略 `.pro-designer/`，会在任务结束时提醒你手动加入 `.gitignore` 或 `.git/info/exclude`。
  - 长期保留的 `themesDir`、`casesDir` 与 `prototypesDir`（隔离在 `src/` 之外，例如 `design/prototypes/`）可通过 `pds-workspace` 配置在 `.pro-designer.json`（团队共享）、`.pro-designer/config.json`（本地）、`~/.config/pro-designer/config.json`（全局）或 `--config <path>` 中。

## 包含的组件

### 工作流技能（`pds-*`）

| 技能 | 调用方式 | 何时使用 | 主要产出 |
| :--- | :--- | :--- | :--- |
| [`pds-workspace`](skills/pds-workspace/SKILL.md) | 显式调用或自动解析配置 | 查看或修改主题、用例集和视觉原型的存放路径 | 解析 `themesDir` / `casesDir` / `prototypesDir` 级联配置、盘点已有资产并只读检查 `.gitignore` |
| [`pds-design-distiller`](skills/pds-design-distiller/SKILL.md) | 显式调用或给出参考图/网址 | 从既有海报、截图或网页学习设计语法，并结合自己的想法做衍生主题 | 实测色彩/排版/空间参数、提炼出的设计命题与衍生主题种子（杜绝逐像素抄袭） |
| [`pds-theme-explorer`](skills/pds-theme-explorer/SKILL.md) | 显式调用或发起新主题探索 | 从零确立视觉风格、微调情绪板配色或跨媒介测试风格 | 情绪板工作区、交互式 Oklch 调色台与收敛的多媒介测试结果 |
| [`pds-case-builder`](skills/pds-case-builder/SKILL.md) | 显式调用或定制评测集 | 为特定产品形态或媒介编写可复用的视觉评测基准 | 保存在 `casesDir` 下的 Case Suite 技能（覆盖 Web、海报、动效或 3D） |
| [`pds-theme-compiler`](skills/pds-theme-compiler/SKILL.md) | 探索收敛后显式调用 | 将定稿的探索结果打包为可跨项目复用的主题资产 | 含 Google Labs `DESIGN.md`、Token、规则与 16:9 视觉色卡的独立 Theme Skill（写入 `themesDir`） |
| [`pds-visual-prototyper`](skills/pds-visual-prototyper/SKILL.md) | 挂载主题后显式调用 | 在生产 `src/` 之外建立长期视觉契约原型，避免耦合业务逻辑 | 适配项目技术栈、隔离存放在 `prototypesDir` 并读取 Theme Skill Token 的视觉原型 |
| [`pds-handoff`](skills/pds-handoff/SKILL.md) | 原型确认后显式调用 | 原型定稿，准备向工程开发交付唯一视觉基准 | 多视口截图与输出到 `.pro-designer/handoff/` 的结构化 `HANDOFF.md` |

### 功能性 Craft 技能

| 技能 | 调用方式 | 何时使用 | 核心能力 |
| :--- | :--- | :--- | :--- |
| [`typography-mechanics`](skills/typography-mechanics/SKILL.md) | 独立调用或在探索/原型阶段调用 | 按客观条件筛选字体、对齐中西文基线或验证字阶可读性 | 按语种、字重与特性筛选 OFL 字体，计算流式 `clamp()` 字阶与 `@font-face` 回退参数，生成 `type-specimen.html` 并核查字体加载 |
| [`oklch-color-ops`](skills/oklch-color-ops/SKILL.md) | 独立调用或在探索/原型阶段调用 | 按对比度目标反推颜色，或整理旧项目里散落的 CSS 颜色 | 锁定色相求解 APCA/WCAG 亮度、推导色阶与语义状态色、生成等亮度图表配色、按感知距离聚类收敛旧 CSS |
| [`accessibility-audit`](skills/accessibility-audit/SKILL.md) | 独立调用或在探索/原型/交付阶段调用 | 检查对比度、色盲区分度、闪烁风险或真实页面 DOM 合规性 | 输出 APCA/WCAG 矩阵、模拟四类色觉障碍混淆、检查光敏闪烁，并用 Playwright 巡检触控目标与焦点样式 |
| [`design-md`](skills/design-md/SKILL.md) | 独立调用或在编译阶段调用 | 创建、校验、对比或导出 Google Labs `DESIGN.md` | 生成合规 `DESIGN.md` 骨架、离线校验 YAML/章节顺序/Token 与 `@` 引用、对比版本差异并导出 W3C DTCG / Tailwind CSS / CSS 变量 |

<details>
<summary>开发与贡献</summary>

仓库贡献规范、Harness 约束与 OpenSpec 流程见 [AGENTS.md](https://github.com/hoshiori-dev/pro-designer/blob/main/AGENTS.md)。
版本变更记录见 [CHANGELOG.md](CHANGELOG.md)。

在本地运行完整校验套件：

```bash
just check
```

</details>

## 开源协议

基于 [Apache-2.0 License](LICENSE) 开源发布。
