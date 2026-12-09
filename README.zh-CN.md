<div align="center">

<img src="assets/icon.png" alt="Pro Designer" width="136" height="136" />

<h1>Pro Designer</h1>

<p>
  <strong>跨框架设计工程 Agent 插件</strong><br />
  从情绪板探索与感知均匀 Oklch 配色，到编译独立主题技能、隔离视觉原型与高保真工程交付。
</p>

<p>
  <a href="https://agent-plugins.org"><img src="https://img.shields.io/badge/Agent_Plugins-v1.0.0-162133?style=flat-square" alt="Agent Plugins v1.0.0" /></a>
  <img src="https://img.shields.io/badge/version-0.3.0-4A5568?style=flat-square" alt="Version 0.3.0" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2B6CB0?style=flat-square" alt="Apache-2.0 License" /></a>
  <img src="https://img.shields.io/badge/priority_hosts-Antigravity%20%C2%B7%20ChatGPT%20%C2%B7%20Codex-1E293B?style=flat-square" alt="推荐客户端：Antigravity · ChatGPT · Codex" />
</p>

<p>
  <a href="README.md">English</a> &nbsp;&middot;&nbsp; <strong>简体中文</strong>
</p>

<p>
  <a href="#何时使用-pro-designer">何时使用</a> &nbsp;&middot;&nbsp;
  <a href="#工作流总览">工作流</a> &nbsp;&middot;&nbsp;
  <a href="#插件包含什么">插件内容</a> &nbsp;&middot;&nbsp;
  <a href="#支持客户端与安装方式">安装方式</a> &nbsp;&middot;&nbsp;
  <a href="#快速上手提示词">快速上手</a>
</p>

</div>

---

Pro Designer 将模糊的审美方向转化为可复现的设计工程交付物，同时避免把视觉系统绑定在单一前端框架上，也不会把大段审美样板代码直接混入业务逻辑。你可以先交互式打磨视觉方向，将其封装为可移植的主题技能（Theme Skill），在隔离的真实原型中验证效果，最后生成清晰的视觉与 Token 交付文档交给工程实现。

## 何时使用 Pro Designer

<table>
  <thead>
    <tr>
      <th width="50%">最适合以下场景&hellip;</th>
      <th width="50%">以下场景可直接跳过&hellip;</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>
        <strong>从零确立视觉风格</strong> &mdash; 在动业务代码之前，把情绪板或风格创意整理为平衡的明/暗 Oklch 配色、色阶和字号尺度。
      </td>
      <td>
        <strong>日常小修小补</strong> &mdash; 成熟项目中的单个 Bug 修复、文案修改或零星样式微调无需启动完整探索流程。
      </td>
    </tr>
    <tr>
      <td>
        <strong>不碰业务逻辑的界面翻新</strong> &mdash; 在隔离的视觉原型中验证布局与质感表现，确认满意后再投入真实路由与状态开发。
      </td>
      <td>
        <strong>后端或纯非视觉开发</strong> &mdash; 接口开发、数据库迁移、基础设施与纯业务逻辑改造不属于设计工程范畴。
      </td>
    </tr>
    <tr>
      <td>
        <strong>多媒介视觉一致性校验</strong> &mdash; 同步检验同一套主题在 Web 界面、印刷海报、动态影像与 3D 场景中的表现力。
      </td>
      <td>
        <strong>全套规范已锁定不可改动</strong> &mdash; 若品牌色、字体与组件库已完全定型，仅需按需单独调用功能性检查技能即可。
      </td>
    </tr>
    <tr>
      <td>
        <strong>客观字体、色彩与无障碍核查</strong> &mdash; 随时验证 APCA/WCAG 对比度、色觉障碍混淆风险、字阶比例、中西文基线对齐与 DOM 触控目标尺寸。
      </td>
      <td>
        <strong>期望全自动默默改色改字体</strong> &mdash; 功能性技能只输出客观测量数据与精确修复备选方案，绝不替你越权做主观审美决策。
      </td>
    </tr>
  </tbody>
</table>

## 工作流总览

Pro Designer 将**审美探索**、**主题封装**、**隔离原型验证**与**工程交付**拆分为四个清晰阶段，并辅以可复用的用例基准与客观设计工程检查工具：

```mermaid
flowchart LR
    RD["pds-design-distiller<br/>(可选：从平面/网页学习)"] -.->|理念提炼与融合种子| EX
    CB["pds-case-builder<br/>(可选：自定义测试套件)"] -.->|用例基准| EX
    EX["1. pds-theme-explorer<br/>(探索与调参)"] --> CP["2. pds-theme-compiler<br/>(编译主题技能)"]
    CP --> VP["3. pds-visual-prototyper<br/>(隔离视觉原型)"]
    VP --> HO["4. pds-handoff<br/>(视觉与规范交付)"]

    CR["功能性 Craft 技能<br/>typography-mechanics · oklch-color-ops<br/>accessibility-audit · design-md"] -.->|按需辅助| EX
    CR -.->|按需辅助| VP
    CR -.->|按需辅助| HO
```

| 阶段 | 核心目标 | 主要过程 | 阶段产出 |
| :--- | :--- | :--- | :--- |
| **1. 探索（Explore）** | 确定色彩、氛围与跨媒介质感 | 从零制作情绪板，或接收 `pds-design-distiller` 从参考作品融入你的创意方向后生成的种子，在工作台调参并在多媒介用例中试跑验证。 | 确认的配色工作区、交互工作台与收敛后的测试基准 |
| **2. 编译（Compile）** | 将风格决策沉淀为可复用资产 | 把探索成果提炼为可跨项目挂载的独立主题技能，核心为合规的 Google Labs `DESIGN.md`、精简路由 `SKILL.md`、语义 Token 与 16:9 规范卡。 | 可直接挂载到任意项目的独立 Theme Skill 包 |
| **3. 原型（Prototype）** | 在真实界面场景中验证效果 | 识别目标仓库真实的前端技术栈，使用静态模拟数据搭建与业务逻辑隔离的高保真视觉原型。 | 可跨桌面/移动端预览的隔离视觉原型 |
| **4. 交付（Handoff）** | 清晰交付设计决策而非模板代码 | 抓取多视口视觉截图并生成结构化交付说明书，准确映射布局骨架、Token、动效参数与边界兜底。 | 已验证的多视口截图与精炼的 `HANDOFF.md` 交付规范 |

> [!TIP]
> 无需每次都从头跑完整条链路：若已有现成 Theme Skill，可直接调用 `pds-visual-prototyper`；若只想针对既有代码做排版、配色或无障碍体检，也可直接单独使用四项 Craft 技能。

## 插件包含什么

### 工作流技能（`pds-*`）

面向用户的核心工作流技能，负责串联设计工程的各个阶段：

| 技能 | 何时使用 | 主要产出 |
| :--- | :--- | :--- |
| **`pds-workspace`** | 查看或配置 Pro Designer 的主题、用例集与视觉原型存放目录 | 解析 `.pro-designer.json`、`.pro-designer/config.json` 与 `~/.config/pro-designer/config.json` 配置级联，发现已有资产并只读检测 `.gitignore` 状态 |
| **`pds-design-distiller`** | 从已有平面海报、设计稿或网页中提炼核心美学，并结合你的创意诉求衍生出新主题 | 设计语法解构报告、实测色彩/排版/空间参数与衍生主题工作区种子（杜绝逐像素抄袭） |
| **`pds-theme-explorer`** | 从零开辟新视觉风格、调校情绪板配色，或跨媒介检验风格一致性 | 情绪板探索工作区、交互式 Oklch 调色台与多媒介试跑用例 |
| **`pds-case-builder`** | 为特定产品形态或媒介定制可复用的视觉评测基准 | 保存在已配置 `casesDir` 下的可复用 Case Suite 技能（覆盖 Web、印刷海报、动效或 3D） |
| **`pds-theme-compiler`** | 探索收敛后，需要将视觉方案打包为正式主题资产 | 含合规 Google Labs `DESIGN.md`、精简路由 `SKILL.md`、Token 与 16:9 视觉色卡的独立 Theme Skill，输出到已配置 `themesDir` |
| **`pds-visual-prototyper`** | 在生产 `src/` 之外创建长期视觉契约原型，避免实现锚定污染 | 贴合项目技术栈复杂度约束、隔离存放在 `prototypesDir`（如 `design/prototypes/`）的视觉契约原型 |
| **`pds-handoff`** | 视觉原型定稿后，向工程开发输出唯一视觉与规范基准 | 桌面/移动端多视口截图与输出至 `.pro-designer/handoff/` 的结构化 `HANDOFF.md` |

### 功能性 Craft 技能（按需工程工具）

功能性技能专注执行**客观的设计工程计算与检测**，辅助 Agent 做出精确判断而不越权做审美决定：

| 技能 | 何时使用 | 核心能力 |
| :--- | :--- | :--- |
| **`typography-mechanics`** | 按客观约束筛字体、做中西文混排对齐或验证字体渲染 | 按语种/字重/特性筛选开源字体、计算流式 `clamp()` 字阶与 `@font-face` 回退对齐、生成排版对比样本并检测字体加载 |
| **`oklch-color-ops`** | 需要数学级精确调对比度，或梳理既有项目的散落 CSS 颜色 | 锁定色相求解 APCA/WCAG 亮度、生成色阶与语义状态色、生成等亮度图表配色，以及按感知距离聚类收敛旧 CSS 颜色 |
| **`accessibility-audit`** | 需要客观核查可读性、色盲安全性、闪烁风险或真实 DOM 合规 | 输出 APCA/WCAG 矩阵、模拟四类色觉障碍混淆风险、检测光敏闪烁，并对本地页面执行触控目标尺寸与焦点可见性巡检 |
| **`design-md`** | 需要创建、校验、版本对比或导出规范 Google Labs `DESIGN.md` 文档 | 自动生成合规 `DESIGN.md` 骨架、离线校验 YAML/章节顺序/Token 与 `@` 引用、对比版本退化，并导出 W3C DTCG / Tailwind CSS / CSS 变量 |

### 目录分层与路径配置

Pro Designer 将**临时草稿区**与**长期设计契约**严格分离：

- **`.pro-designer/`（临时工作区）：** 存放探索草稿（`workspace/`）、Step 5 -> 6 临时交付文档（`handoff/`）以及可选的本地无痕 `config.json`。技能在执行期间**绝不擅自修改 `.gitignore`**；若检测到 Git 仓库未忽略 `.pro-designer/`，会在任务结束回复时提示你加入 `.gitignore` 或 `.git/info/exclude`。
- **长期设计契约（可通过 `pds-workspace` 自定义）：** `themesDir`（主题包）、`casesDir`（用例集）与 `prototypesDir`（视觉原型，隔离在生产 `src/` 之外，如 `design/prototypes/`）支持通过 `.pro-designer.json`（团队共享）、`.pro-designer/config.json`（本地无痕）、`~/.config/pro-designer/config.json`（全局无痕）或自定义 `--config <path>` 配置。

## 支持客户端与安装方式

### 推荐客户端（优先支持）

Pro Designer 严格遵循开放的 **Agent Plugins v1.0.0** 规范，不依赖任何特定厂商的私有适配层。建议优先在以下原生支持开放规范与多模态工作流的客户端中使用：

| 客户端 | 支持状态 | 说明 |
| :--- | :--- | :--- |
| **Antigravity** | **优先推荐** | 原生支持插件清单、技能调度、原生生图与浏览器实时视觉闭环 |
| **ChatGPT** | **优先推荐** | 完整支持便携式工作流/Craft 技能与图像审美闭环 |
| **Codex** | **优先推荐** | 原生兼容技能体系与跨框架设计工程命令行/原型工作流 |
| **Claude Code** | **暂不推荐** | 尚未完全兼容 Agent Plugins v1.0.0 规范，需手动安装（见下方折叠说明） |

**在推荐客户端中安装：**

1. 直接通过插件管理器的仓库地址（`https://github.com/hoshiori-dev/pro-designer`）或发行包归档（`pro-designer-0.3.0.zip`）导入安装。
2. 安装完成后，宿主会自动加载全部 7 个 `pds-*` 工作流技能与 4 个 Craft 技能。
3. 使用自然语言描述设计任务，或直接点名某个 `pds-*` 技能即可开始。

### 单体技能发行包（单技能 / Gemini 网页版导入）

自 `v0.2.0` 之后每次发版，除完整的 `pro-designer-<version>.zip` 插件归档外，GitHub Release 还会为本次相对上一个已发布正式版发生变更的每个技能单独附带 `<skill-name>.zip`（压缩包根目录直接为 `SKILL.md`）；对于包含 `scripts/*.mjs` 的技能，还会额外发布一份仅移除 `scripts/` 目录、其余内容完全不变的 `<skill-name>-gemini.zip`，方便直接在 Gemini 网页版（**自定义 -> 技能 -> 上传**）导入。由于移除了 `scripts/`，`SKILL.md` 中提及的本地脚本命令在 Gemini 网页版中无法执行；如需执行脚本，请在支持本地脚本的客户端中使用标准包。

| 技能 | 标准包（含脚本） | Gemini 网页版包（无脚本） | 原生适配 Gemini 网页版 |
| :--- | :--- | :--- | :--- |
| **`pds-workspace`** | <!-- skill-download:pds-workspace --> [pds-workspace.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-workspace.zip) | <!-- skill-download-gemini:pds-workspace --> [pds-workspace-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-workspace-gemini.zip) | 否（原生含 `scripts/*.mjs`，`-gemini.zip` 仅移除脚本） |
| **`pds-design-distiller`** | <!-- skill-download:pds-design-distiller --> [pds-design-distiller.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-design-distiller.zip) | <!-- skill-download-gemini:pds-design-distiller --> [pds-design-distiller-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-design-distiller-gemini.zip) | 否（原生含 `scripts/*.mjs`，`-gemini.zip` 仅移除脚本） |
| **`pds-theme-explorer`** | <!-- skill-download:pds-theme-explorer --> [pds-theme-explorer.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-theme-explorer.zip) | <!-- skill-download-gemini:pds-theme-explorer --> [pds-theme-explorer-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-theme-explorer-gemini.zip) | 否（原生含 `scripts/*.mjs`，`-gemini.zip` 仅移除脚本） |
| **`pds-case-builder`** | <!-- skill-download:pds-case-builder --> [pds-case-builder.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-case-builder.zip) | <!-- skill-download-gemini:pds-case-builder --> [pds-case-builder.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-case-builder.zip) | **是**（原生不含脚本） |
| **`pds-theme-compiler`** | <!-- skill-download:pds-theme-compiler --> [pds-theme-compiler.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-theme-compiler.zip) | <!-- skill-download-gemini:pds-theme-compiler --> [pds-theme-compiler-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-theme-compiler-gemini.zip) | 否（原生含 `scripts/*.mjs`，`-gemini.zip` 仅移除脚本） |
| **`pds-visual-prototyper`** | <!-- skill-download:pds-visual-prototyper --> [pds-visual-prototyper.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-visual-prototyper.zip) | <!-- skill-download-gemini:pds-visual-prototyper --> [pds-visual-prototyper.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-visual-prototyper.zip) | **是**（原生不含脚本） |
| **`pds-handoff`** | <!-- skill-download:pds-handoff --> [pds-handoff.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-handoff.zip) | <!-- skill-download-gemini:pds-handoff --> [pds-handoff-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/pds-handoff-gemini.zip) | 否（原生含 `scripts/*.mjs`，`-gemini.zip` 仅移除脚本） |
| **`typography-mechanics`** | <!-- skill-download:typography-mechanics --> [typography-mechanics.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/typography-mechanics.zip) | <!-- skill-download-gemini:typography-mechanics --> [typography-mechanics-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/typography-mechanics-gemini.zip) | 否（原生含 `scripts/*.mjs`，`-gemini.zip` 仅移除脚本） |
| **`oklch-color-ops`** | <!-- skill-download:oklch-color-ops --> [oklch-color-ops.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/oklch-color-ops.zip) | <!-- skill-download-gemini:oklch-color-ops --> [oklch-color-ops-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/oklch-color-ops-gemini.zip) | 否（原生含 `scripts/*.mjs`，`-gemini.zip` 仅移除脚本） |
| **`accessibility-audit`** | <!-- skill-download:accessibility-audit --> [accessibility-audit.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/accessibility-audit.zip) | <!-- skill-download-gemini:accessibility-audit --> [accessibility-audit-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/accessibility-audit-gemini.zip) | 否（原生含 `scripts/*.mjs`，`-gemini.zip` 仅移除脚本） |
| **`design-md`** | <!-- skill-download:design-md --> [design-md.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/design-md.zip) | <!-- skill-download-gemini:design-md --> [design-md-gemini.zip (v0.3.0)](https://github.com/hoshiori-dev/pro-designer/releases/download/v0.3.0/design-md-gemini.zip) | 否（原生含 `scripts/*.mjs`，`-gemini.zip` 仅移除脚本） |

### 关于 Claude Code（当前暂不推荐）

> [!WARNING]
> **当前不建议优先在 Claude Code 上使用 Pro Designer。**
> 本项目仅维持严格的 Agent Plugins v1.0.0 可移植规范基线，未内置针对 Claude Code 私有格式的适配目录；同时其浏览器实时采样与视觉反馈体验在 Antigravity、ChatGPT 和 Codex 上更加顺畅。建议等待 Claude Code 原生支持 Agent Plugins 规范后再开箱即用。

<details>
<summary>Claude Code 手动安装方法（高级用户 / 非官方兼容方案）</summary>

如果你仍希望在 Claude Code 原生兼容规范之前手动体验，可以按以下步骤安装技能：

1. **克隆仓库到本地：**
   ```bash
   git clone https://github.com/hoshiori-dev/pro-designer.git
   ```

2. **将技能目录复制到 Claude Code 的技能目录**（全局 `~/.claude/skills/` 或项目级 `.claude/skills/`）：
   ```bash
   mkdir -p ~/.claude/skills
   cp -R pro-designer/skills/* ~/.claude/skills/
   ```
   > **注意：** 请保持每个技能子目录的完整拷贝，使基于技能根目录的相对路径 `scripts/` 与 `assets/` 辅助工具留在对应的 `SKILL.md` 下（无需宿主注入 `${PLUGIN_ROOT}`）。如需在 Claude Code 中直接生图，可自行接入偏好的生图 MCP，或按提示词外部生图后保存为 `.pro-designer/workspace/moodboard.png`。

</details>

## 快速上手提示词

| 目标 | 示例提示词 |
| :--- | :--- |
| **配置长期资产存放目录** | *“用 `pds-workspace` 在 `.pro-designer.json` 里把 `themesDir` 设为 `design/themes`，`casesDir` 设为 `design/cases`，`prototypesDir` 设为 `design/prototypes`。”* |
| **从既有海报/网页学习并做新主题** | *“用 `pds-design-distiller` 学习这张展览海报（或 `https://example.com`），保留它的留白张力和文字对比度哲学，把主色改为暗炭底配青碧强调色后进工作台微调。”* |
| **从零探索新视觉风格** | *“用 `pds-theme-explorer` 帮我探索一套暖纸底配朱红点缀的瑞士编辑风主题，生成情绪板并打开交互调色工作台。”* |
| **定制业务评测基准** | *“用 `pds-case-builder` 为我们的暗色金融看板和平面宣传海报创建一套专属 Case Suite。”* |
| **打包复用主题** | *“工作台配色已经定稿，调用 `pds-theme-compiler` 编译成一个带合规 `DESIGN.md` 的独立 Theme Skill。”* |
| **校验或导出 `DESIGN.md`** | *“用 `design-md` 校验项目里的 `DESIGN.md` 是否合规，并导出为 Tailwind `@theme` CSS 变量文件。”* |
| **搭建隔离界面原型** | *“结合我挂载的主题使用 `pds-visual-prototyper`，在不改动业务接口的情况下搭一个定价页和设置页的视觉原型。”* |
| **输出工程交付文档** | *“桌面端和移动端原型都验收通过了，跑一遍 `pds-handoff` 截图并输出完整 `HANDOFF.md`。”* |
| **排查页面对比度与触控目标** | *“用 `accessibility-audit` 检查 `http://localhost:3000` 的文字对比度、红绿色盲安全性以及 24px 最小点击热区。”* |
| **中西文排版与字阶设置** | *“调用 `typography-mechanics` 筛选几何无衬线与中文黑体搭配，并生成 `type-specimen.html` 对比样本。”* |

## 可选环境依赖

| 依赖 | 是否必需 | 用途说明 |
| :--- | :--- | :--- |
| **Node.js `>= 20`** *（或 Bun `>= 1.1`）* | 必需 | 运行插件内置的设计工程辅助工具 |
| **Playwright + Chromium** | 可选 | 用于 `pds-design-distiller` 实时网页采样与非 PNG 参考图解码，以及导出 16:9 `palette-spec.png` 色卡、多视口自动截图和真实 DOM 无障碍巡检 |

## 开源协议

基于 [Apache-2.0 License](LICENSE) 开源发布。
