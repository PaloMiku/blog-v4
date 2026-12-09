# CI 门禁审计报告

- 审计日期：2026-12-07
- 审计对象：PaloMiku/blog-v4（个人博客「Mikuの极光星」）
- 审计 Commit：`7b30b4f`（分支 `main`，审计时工作区有未提交修改，见 11.1）
- 审计方式：只读（读配置/脚本/日志/CI 记录，运行门禁仅用 `--skip-build` 复用现有 `dist/`；未修改任何既有文件）

---

## 11.1 执行摘要

**项目基本情况**

- 项目：Astro 5 系静态博客站，仓库根即 Astro 站点根，`src/pages/` 文件路由。
- 语言与技术栈：TypeScript + Astro 组件（`.astro`）+ MDX 内容（`src/content/**/*.mdx`）+ 原生 CSS（令牌在 `src/styles/`）。
- 构建/包管理：`pnpm@12.5.1`（`pnpm-workspace.yaml` catalogs 集中版本），`astro build`，Node `^22.19 || ^24.11 || >=26`（`package.json:10-12`）。
- CI 平台：GitHub Actions，**仅 1 个工作流** `.github/workflows/build.yml`：push `main` 即发布到 `PaloMiku/blog-public`。
- 测试框架：**无**。`tests/` 仅有一份 `AGENTS.md`，明令不保留自动化测试/运行器，未经用户同意不得新增（`tests/AGENTS.md:1-3`）。验证靠「构建 + 产物断言门禁」。
- 审计时工作区状态：`main` @ `7b30b4f`，有 8 个未提交修改（含 `.env.example`、`.gitignore`、pnpm 相关文件、若干组件/页面），另有未跟踪的 `lab/` 与 `src/components/widget/SteamStatus.astro`。审计结论基于已提交内容，未提交改动不影响门禁清单。

**门禁总数与决策统计**（逐项盘点见 11.3，逐项决策见 11.8）

| 决策 | 数量 | 说明 |
|---|---|---|
| KEEP | 20 | 有独立错误类别，保留 |
| MERGE | 1 | 1 处子断言被另一门禁真包含，建议并入（门禁本身保留） |
| DOWNGRADE | 0 | 历史上已做完（视觉/CSS 深度检查早已降入 maintenance 档，浏览器门禁已删除） |
| REMOVE | 0 | 近期三轮精简已删完，无新增可删项 |
| REVIEW | 1 | eslint 未进 CI：本地/CI 入口不一致，需确认是有意还是遗漏 |
| 合计 | 22 | 4 项 infra + 9 道 release + check-build-warnings + 7 道 maintenance + eslint（本地） |

**最严重的重复检查**：`check-layout.mjs` 中「`1080px` / `768px` 断点存在」断言，被 `check-breakpoints.mjs` 的「已知集合封闭 + JS/CSS 同源」判据**真包含**（见 11.4.1）。影响极小（毫秒级、无误报风险），列为 P1 内部合并。

**最明显的历史遗留问题**：已无存活的历史遗留门禁。近 3 个月 Git 历史显示三轮主动精简（见 11.7），包括删除浏览器门禁、退役 Nuxt 基线对比、合并同判据脚本。唯一残留痕迹是注释层面的：若干脚本头注释仍叙述 Nuxt 迁移史，属于文档债务而非执行债务。

**最值得优先处理的问题**（按投入产出排序）：

1. （P0，无）——本次审计没有发现「明确重复、无价值、删除零风险」的检查。
2. （P1，唯一实质项）确认 eslint 是否应进 CI：`pnpm check:fast`（typecheck + lint）是本地入口，CI 只跑 typecheck。两者入口不一致（违反本仓库 AGENTS.md「入口清晰」原则），要么补 lint 进 CI，要么书面确认 lint 仅本地。
3. （P2）`SEO_DESCRIPTION_MAX = 150` 在 `src/lib/shared/seo.ts` 与 `scripts/check-summaries.mjs:60` 各持一份字面量，靠人工同步；考虑单源。

---

## 11.2 当前 CI 架构

**Workflow 组成**：仅 `Build and Deploy`（`.github/workflows/build.yml`），单 Job `build-and-deploy`，`ubuntu-latest`。触发：`push: branches [main]` + `workflow_dispatch`。无 PR 工作流、无 Nightly、无 Release 工作流、无 Reusable Workflow、无构建矩阵。

**Job 内步骤顺序**（`build.yml:27-123`）：

1. checkout → 读 pnpm 版本 → setup-node 24 → setup-pnpm → 缓存 pnpm store → `pnpm install --frozen-lockfile`（`build.yml:75`，lockfile 一致性检查）→ `pnpm typecheck`（`build.yml:78`）→ `pnpm build | tee .astro-compare/acceptance-build.log`（`build.yml:97`，`shell: bash` 保证 pipefail，注释 `build.yml:83-92` 说明这是被真实失败教出来的）→ `node scripts/accept.mjs --skip-build`（`build.yml:109`，默认 release 档 9 道 + check-build-warnings 读日志）→ JamesIves/pages-deploy 部署 `dist/` 到 `blog-public@main`。

**三个入口**：

| 入口 | 命令 | 内容 |
|---|---|---|
| 本地快速 | `pnpm check:fast`（`package.json:23`） | `astro sync + tsc`，然后 `eslint` |
| 本地/CI 发布验收 | `pnpm accept` / CI `accept.mjs --skip-build` | 构建一次 + release 档 10 项（含 build-warnings） |
| 深度维护 | `pnpm accept:maintenance` | release 全量 + 7 道 maintenance（布局/正文层/断点/对比度/围栏/面板/死作用域），需本地 `dist/`，不进 CI |

CI 与本地跑的是**同一份名单**（`scripts/accept.mjs:117-150` 导出并被 `check-ci-triggers` 反向校验，`build.yml:99-109` 注释记载了此前手抄 13 步导致的漂移事故）。这是本仓库 CI 设计中最强的优点：名单漂移在结构上不可能发生。

---

## 11.3 完整门禁清单

### A. CI infra 步骤（`build.yml`）

| ID | 步骤 | 实际执行命令 | 触发 | 方法 | Cost（CI 实测） |
|---|---|---|---|---|---|
| I-1 | 依赖安装+锁文件校验 | `pnpm install --frozen-lockfile --prefer-offline`（`build.yml:75`） | 每次 CI | 构建 | 约 10–20s（含缓存命中） |
| I-2 | 类型检查 | `astro sync && tsc -p tsconfig.check.json`（`package.json:20`，`build.yml:78`） | 每次 CI + 本地 | 编译器 | 约 5–15s |
| I-3 | 构建 | `pnpm build` 即 `astro build`（`package.json:16`），输出 tee 到构建日志 | 每次 CI + 本地验收 | 构建 | 约 20–60s（主要成本） |
| I-4 | 部署 | JamesIves/github-pages-deploy-action，`folder: dist` → `blog-public@main`，`clean: true`（`build.yml:111-123`） | CI 成功后 | 发布 | 约 10–30s |

### B. release 档（CI 每次运行，`accept.mjs:117-128`，本地实测每道约 0.0–0.1s）

| ID | 门禁 | 实际执行 | 方法 | 判据对象 |
|---|---|---|---|---|
| G-1 | check-content-preservation | `node scripts/check-content-preservation.mjs` | 产物测试 | 源 MDX 散文抽样必须存活于渲染 HTML（映射逐字镜像 `content.config.ts` 的 `generateId`） |
| G-2 | check-dates | `node scripts/check-dates.mjs` | 产物测试 | 每篇 `date` 与产物 `<time datetime>` 为同一时刻（按 `blogConfig.timeZone` 解释，非字符串比较） |
| G-3 | check-summaries | `node scripts/check-summaries.mjs` | 静态+产物 | `summaries.json` 键集合 == loader 条目 id；`seo` 非空 ≤150 无换行；frontmatter 无 `description` 残留 |
| G-4 | check-heading-ids | `node scripts/check-heading-ids.mjs` | 产物测试 | 标题 id 四条不变式（无 `--`/首尾 `-`/首位数字补 `_`/幂等）+ TOC 链接与搜索索引锚点存在性 |
| G-5 | check-feeds | `node scripts/check-feeds.mjs` | 产物测试 | `subscriptions.opml` 中 myFeed 恰好 1 个；`created` ∈ {各自 date} ∪ {固定纪元}；`atom.xml` 结构完整 |
| G-6 | check-assets | `node scripts/check-assets.mjs` | 产物测试 | HTML+CSS 内本地资源引用全部落到 `dist` 真实文件（Astro 不校验 `public/` 引用，曾漏过字体 404） |
| G-7 | check-aria-current | `node scripts/check-aria-current.mjs` | 产物测试 | `aria-current="page"` ⟺ href 归一化等于当前页（双向），全量 68 页静态扫 |
| G-8 | check-self-contained | `node scripts/check-self-contained.mjs` | 静态分析 | import 不得逃出仓库根/引用 Nuxt 运行时与别名/指向 `baseline/`；站内路径存在；依赖已声明 |
| G-9 | check-ci-triggers | `node scripts/check-ci-triggers.mjs` | 元门禁 | 仅 1 条部署流水线；部署 `dist`；`on.push` 含 main；目标 `blog-public/main`；经 accept 跑门禁；名单脚本真实存在 |
| G-10 | check-build-warnings | `node scripts/check-build-warnings.mjs --log <构建日志>` | 日志分析 | 构建日志零告警（曾抓到 Lightning CSS 静默丢弃 `:deep()` 规则致头图样式丢失） |

### C. maintenance 档（`accept.mjs:134-142`，本地显式运行，不进 CI；本地实测每道约 0.0–0.1s）

| ID | 门禁 | 方法 | 判据对象 |
|---|---|---|---|
| M-1 | check-layout | 产物测试 | 三栏骨架 id/class、`data-modal-host`、`:has()` 收起选择器存在（2026-12-06 并入原 `check-integration` 接线断言，`check-layout.mjs:19-21`） |
| M-2 | check-prose-layer | 产物测试 | ProsePre/A/P/Table 标记与样式均落盘；shiki 只输出 CSS 变量时的颜色映射；`article` 锚点 class 棘轮（并入已删 `check-anchor-classes` 判据 1） |
| M-3 | check-breakpoints | 静态分析 | 全部 `@media` 断点 ∈ 已知集合（5 个，实测输出）；`layout-state.ts` 取值与 CSS 侧同源 |
| M-4 | check-contrast | 静态分析 | 前景令牌 vs 实际底色 ≥4.5:1（文字）/ 3:1（边界），另有卡片底/选中态/软底/按钮成对判据；读 `src/styles/color.css` |
| M-5 | check-component-fence | 源+产物 | `Component` 围栏展开的「用法」栏与源逐字相同；`source=`/文件名/围栏闭合等源侧判据 |
| M-6 | check-tab-panels | 源静态 | `#tabN` 落在 `<Tab>` 内、编号连续、`tabs` 长度一致、无嵌套；毫秒级 |
| M-7 | audit-dead-scope | 产物分析 | Astro scoped CSS 死规则普查，棘轮锁 3 条已知 |

### D. 未进流水线的配套脚本（手动运行，无 CI 成本）

- `scripts/check-summaries-red.mjs`、`scripts/tab-panels-red.mjs`：红绿双向自检（注入缺陷→断言变红→还原）。AGENTS.md 要求新增门禁做红绿验证，这两个是执行该要求的工具。`tab-panels-red` 跑 4 次 `astro build`（约 45s+），明确不进流水线（`check-tab-panels.mjs:13-15`）。
- `scripts/check-feed.ts`、`check-all-feeds.ts`：订阅源**外网**可用性检查（dev 工具）；`scripts/summary.ts`：摘要生成（`--write` 才调模型）；`scripts/new-blog.ts`：新建文章脚手架。均不在任何门禁名单内。

---

## 11.4 重复检查分析

### 11.4.1 唯一成立的真包含：M-1 内断点存在断言 ⊆ M-3

- `check-breakpoints.mjs:29-33` 自述分工：「那（check-layout）道门禁问『这两个断点在不在』；本门禁问『**只有**这两个断点在不在，而且 JS 与 CSS 是否一致』。」
- 若 `1080px`/`768px` 从 CSS 消失，M-3 的「集合封闭 + JS 值须有 CSS 对应」同样变红；若 JS 侧漂移，M-1 完全看不见而 M-3 能抓住。因此 M-1 的断点部分是**被真包含的冗余**，建议 P1 并入（决策 MERGE，门禁本身 KEEP，见 11.8）。
- 其余部分（骨架 id、`:has()`、modal host）与 M-3 无交集。

### 11.4.2 经核查「看似重复、实则不重复」的项（均附证据）

1. **G-6 vs 构建**：Astro 不校验 `public/` 引用，字体 404 曾全绿通过（`check-assets.mjs:5-12`）。构建成功 ≠ 资源存在，不重复。
2. **G-7 vs M-1/M-2**：`[aria-current]` 在两侧 CSS 是 0 条规则，几何门禁看不见（`check-aria-current.mjs:29-31`）。不重复。
3. **G-4 vs 构建**：锚点 id 错误不影响构建退出码；且 `dist/search-index.json` 的 slugger 与 DOM 是两条独立数据通路（`check-heading-ids.mjs:37-40`）。不重复。
4. **M-6 vs 构建期插件抛错**：`tab-panels.ts` 构建期已拦数量/跳号错误，M-6 是**源侧毫秒级快反馈**（改内容即红，不必等完整构建），构建是后兜底。分层有意，不重复（但若未来要削减，砍 M-6 而保构建期抛错是安全方向——本次不建议，因其成本≈0）。
5. **G-8 vs tsc/构建**：`tsconfig.check.json` 对 `scripts/**/*.mjs` 仅 `allowJs` 不 `checkJs`（`tsconfig.check.json:9-10`），`.astro` 内 import 不在 tsc 管辖；「引用本地存在但换机即断的隔壁项目」「引用 CI 不存在的 `baseline/`」两类构建在本地照样绿。G-8 覆盖的是编译器看不见的边界。不重复。
6. **G-9 判据 7 vs accept.mjs 缺失检测**：accept 对名单脚本缺失记 `SKIP+missing`，且 release 档 skip 策略全为 `never`（`accept.mjs:117-128` 皆为字符串，默认 never），缺失即违规红（`accept.mjs:246-258, 458-472`）。G-9 判据 7 提前到形状层报错，信息更近因但结论一致。属良性双保险，成本 0.1s，不建议动。
7. **G-2 vs 构建**：时区解释语义（`blogConfig.timeZone`）是渲染约定，类型系统表达不了；且 2026-10-04 CI（TZ=UTC）曾 40 页全红，证明判据真实有效（`check-dates.mjs:66-68`）。不重复。
8. **typecheck vs 构建**：`astro build` 不做类型检查；`astro sync` 在 CI 由 typecheck 与构建各跑一次，属生成步骤非重复验证。多平台构建：无（单 `dist/`）。
9. **Linter 间重叠**：仅一套 eslint（antfu + CSS 块），无第二 Linter；`tsconfig` 严格模式与 eslint 无规则级重复证据（仓库规则已要求客户端 bundle 边界等均为 eslint 独有职责，`eslint.config.mjs:83-104`）。不重复。

### 11.4.3 测试层重复

本仓库**无单元/集成/E2E 测试**，不存在「单元与集成重复验证同一业务规则」问题。各产物门禁扫描同一 `dist/` 但断言正交的不变量（散文存活 / 时刻相等 / id 结构 / 资源存在 / 无障碍契约），是「一次构建、多次只读断言」，IO 成本共摊，不构成重复执行。

---

## 11.5 编译器优先改进机会

审计结论：**本仓库已基本实现 compiler-first**，剩余机会均为小项。

1. **`SEO_DESCRIPTION_MAX` 双字面量**（`src/lib/shared/seo.ts` ↔ `scripts/check-summaries.mjs:60`，后者注释承认「刻意不 import…调整上限时要同步修改」）。G-3 实际校验产物，可抓漂移，但属「测试补类型系统缺口」而非源头消除。P2 方向：门禁脚本改从产物/单一 JSON 读上限，或构建期 codegen 注入。风险：低；收益：消除一处人工同步点。
2. **内容 id 映射双实现**：`src/lib/shared/content-id.ts` 的 `generateId` 与 G-1/G-3 内「离线版」各一份（`check-summaries.mjs:36-40` 要求「维护时同步复核」）。编译器无法约束「两处算法一致」（皆为运行时逻辑），当前靠注释+门禁自洽。P2 方向：抽纯函数单源（需解决门禁 `.mjs` 不加载 TS 的约束，见 `scripts/lib/ts-resolve.mjs`，`summary.ts` 已用该 loader——说明技术上可行）。
3. **不应做的**：G-2 的时区语义、G-5 的 `created` 演化语义、M-3 的「媒体查询不能用 `var()` 故用门禁锁字面量」（`check-breakpoints.mjs:7-9`）——三者皆是**语言/平台表达力边界**，无类型系统解法，门禁是正确位置。
4. **类型检查覆盖面核查**：`tsconfig.check.json:23-28` 的 include 顺序有语义（`.astro/types.d.ts` 必须首位，否则内容集合退化 `any` 致 7 处隐式 any 静默通过）。这是一处「顺序错即静默失守」的脆弱点，但已有注释锁定且 CI 稳定绿；列为 P3 观察项（若 Astro 升级，需重验该顺序假设）。

---

## 11.6 测试价值分析

按任务第 6 节五类划分（本仓库「测试」= 产物/源断言门禁，无传统测试用例）：

- **A 类（编译器可替代）**：**0 项**。逐项核查未发现「仅验证类型/签名/字段结构」的门禁。最接近的是 G-3 判据 3（frontmatter 无 `description`），但它防的是「真相源分裂」（改 frontmatter 不生效的静默失效），属迁移期真实事故形态，非类型问题。
- **B 类（静态分析覆盖）**：eslint（全库唯一风格/质量分析）、G-8（模块边界）、M-3（断点封闭）、M-7（scoped 死规则）、M-4（对比度计算）。职责互不重叠，见 11.4.2。
- **C 类（核心业务行为，应保留）**：G-1（正文穿过管线）、G-2（时间语义）、G-3（摘要真相源）、G-4（锚点/目录/搜索一致）、G-5（订阅语义）、G-7（无障碍契约）。这些是博客的**内容正确性合同**，编译器证明不了。
- **D 类（系统集成行为）**：G-6（产物资源完整性，线上 404 类）、G-10（构建告警，线上样式静默丢失类）、I-4（部署目标与 clean 策略）。按每次发布触发，频率合理（日均 <1 次，见 11.2 与 CI 历史）。
- **E 类（高成本深度测试）**：`tab-panels-red`（4 次构建，手动）、`check-summaries-red`（手动）。均已**不在流水线**，符合「重型检查按需触发」原则。无 race/fuzz/E2E——对纯静态内容站是合理缺席（无并发/外部协议/状态机/迁移；评论经第三方 Twikoo，不在构建管辖）。
- **低价值/覆盖率驱动测试**：**0 项**。无覆盖率阈值（`package.json` 与 CI 均无 coverage 配置），无为覆盖率存在的测试。

---

## 11.7 历史门禁债务

经 Git 历史 + 配置引用 + 运行记录三方核对，**无存活的历史遗留门禁**。已清理项（判断依据均为提交记录与 CI 失败日志）：

| 已清理项 | 证据 | 状态 |
|---|---|---|
| 浏览器级门禁（`check-runtime-dom`、`check-big-picture-layout` 等） | `6da0994 chore(gates): 移除浏览器级门禁`；CI 2026-10-13/14 三次失败皆因此类（CDP 无 page target、preview 端口冲突），失败与删除因果对应 | 已删，无残留引用 |
| Nuxt 基线对比（`compare-urls`、各门禁的 baseline 分支） | `4c7c991` 精简永绿门禁；现各门禁头注释明确「不再读基线」（如 `check-layout.mjs:13-18`、`check-prose-layer.mjs:15-23`） | 已退役 |
| `acceptance.ps1` → `accept.mjs` | `af623f7`；旧 runner 接线静默失效问题已结构性消除 | 已迁移 |
| `check-integration` → 并入 `check-layout` §6 | `5f3e1c9`；`check-layout.mjs:19-21` 留有合并记录 | 已合并 |
| `check-anchor-classes` → 判据 1 并入正文层门禁，判据 2/3 因不可证伪废弃 | `check-prose-layer.mjs:24-30` | 已合并/废弃 |
| `check-flip-gates`、`audit-css-blocks` 等维护期检查 | `4c7c991`、`7da84c6` | 已删 |

残留观察项（非执行债务）：`check-self-contained.mjs:5-26` 的「不得引用 `baseline/`」判据——`baseline/` 已 gitignore 且不在 checkout，其对应事故形态已不可能发生；但规则成本≈0 且防未来误用，KEEP，仅记录。

---

## 11.8 门禁决策表

（Evidence 列为关键证据路径；Cost 为本次审计实测或 CI 记录）

| ID | 门禁/步骤 | 决策 | 依据与风险 | Evidence | Cost |
|---|---|---|---|---|---|
| I-1 | pnpm install --frozen-lockfile | KEEP | lockfile 漂移的唯一卡点；去不掉 | `build.yml:70-75` | 约 10–20s |
| I-2 | typecheck（sync+tsc strict） | KEEP | 唯一类型权威；build 不做类型检查 | `package.json:20`、`tsconfig.check.json`、`build.yml:78` | 约 5–15s |
| I-3 | astro build | KEEP | 唯一产物来源；MDX 插件抛错是 Tab/围栏错误的后兜底 | `package.json:16`、`astro.config.mjs:43-49` | 约 20–60s（主成本） |
| I-4 | 部署到 blog-public | KEEP | 目标/分支/clean/CNAME 例外均有事故注释锁定 | `build.yml:111-123` | 约 10–30s |
| G-1 | content-preservation | KEEP | 曾抓到映射猜错致 55/63 页静默跳过；干草堆取渲染页 | `scripts/check-content-preservation.mjs:13-24` | 0.1s |
| G-2 | dates | KEEP | 语义比较（非字符串）；CI TZ=UTC 下 40 页全红实证 | `scripts/check-dates.mjs:60-73` | 0.1s |
| G-3 | summaries | KEEP | 真相源分裂是迁移常见残留；集合差集双向查 | `scripts/check-summaries.mjs:1-44` | 0.0s |
| G-4 | heading-ids | KEEP | 几何门禁看不见的断链；搜索索引是独立通路 | `scripts/check-heading-ids.mjs:37-49` | 0.1s |
| G-5 | feeds | KEEP | 抓过 myFeed 重复；created 演化判据防构建时钟偷时间 | `scripts/check-feeds.mjs:1-23` | 0.0s |
| G-6 | assets | KEEP | 抓过字体 404 全绿事故；构建器不管 public 引用 | `scripts/check-assets.mjs:5-12` | 0.0s |
| G-7 | aria-current | KEEP | 读屏契约；0 CSS 规则故几何门禁盲区 | `scripts/check-aria-current.mjs:27-31` | 0.1s |
| G-8 | self-contained | KEEP | tsc 不查 `.mjs`/`.astro` import；防换机即断与 baseline 引用 | `scripts/check-self-contained.mjs:12-26` | 0.1s |
| G-9 | ci-triggers | KEEP | 部署形状的唯一守护；防双轨部署互覆盖重演 | `scripts/check-ci-triggers.mjs:7-28` | 0.1s |
| G-10 | build-warnings | KEEP | 唯一读构建日志者；抓过 `:deep()` 静默丢规则；fail-closed（无日志退 2，本次实测验证） | `scripts/check-build-warnings.mjs:1-20`、`accept.mjs:430-446` | <1s（读日志） |
| M-1 | layout（含断点存在断言） | KEEP（子断言 MERGE，见下） | 骨架/modal/`:has()` 部分独立有值 | `scripts/check-layout.mjs:4-22` | 0.0s |
| M-1a | layout 内断点存在断言 | MERGE | 被 M-3 真包含；并入后行为不变 | `scripts/check-breakpoints.mjs:29-33` | —（并入后消除约 2 行断言） |
| M-2 | prose-layer | KEEP | 抓过整份 `article.css` 脱靶；shiki 变量映射盲区 | `scripts/check-prose-layer.mjs:4-13` | 0.1s |
| M-3 | breakpoints | KEEP | 唯一锁断点封闭+JS/CSS 同源者；自证方法完备 | `scripts/check-breakpoints.mjs:22-40` | 0.0s |
| M-4 | contrast | KEEP | 令牌微调最易坏且几何盲区；读源是已知近似（覆盖缺失时改读产物，已留切换条件） | `scripts/check-contrast.mjs:13-21` | 0.0s |
| M-5 | component-fence | KEEP | 围栏截断/未展开构建全绿；用法栏逐字判据 | `scripts/check-component-fence.mjs:13-20` | 0.0s |
| M-6 | tab-panels | KEEP | 源侧毫秒级快反馈；构建抛错为后兜底（分层有意） | `scripts/check-tab-panels.mjs:7-15` | 0.0s |
| M-7 | audit-dead-scope | KEEP | Astro scoped 跨组件失效是真事故（3355px 头图）；棘轮 3 条 | `scripts/audit-dead-scope.mjs:4-11` | 0.1s |
| L-1 | eslint（本地 `check:fast`） | REVIEW | 未进 CI：本地/CI 入口不一致。风险：风格回归可合入 main（构建不拦）；但 antfu 以风格为主，漏网后果限于可读性。需确认是有意（保持 CI 快）还是遗漏 | `package.json:21,23`、`eslint.config.mjs`、`build.yml`（无 lint 步骤） | 本地约数秒 |

---

## 11.9 推荐目标架构

结论：**当前架构已接近目标形态，建议保持，仅做 P1/P2 微调**。本仓库天然契合「编译器 + 静态分析 + 关键运行期验证」：

- **PR/日常（= 每次 push main，因本仓库 push 即发布）**：I-1 → I-2 → I-3 → G-1..G-10（现状；CI 约 35s–2min，主要为构建）。门禁总耗时 <1s，**零削减空间也无需削减**——瓶颈在构建本身，不在门禁。
- **维护档（现状，已是 DOWNGRADE 到位）**：M-1..M-7 本地按需运行，不阻断发布。`audit-dead-scope` 的棘轮与 M-4 的「覆盖出现即改读产物」切换条件已写明，无需再降级。
- **Release（现状）**：正式 `dist/` + 目标平台（GitHub Pages 静态）+ `clean` 部署 + CNAME 例外。EdgeOne 仅以 `edgeone.json` 记录控制台响应头规则（非 CI），口径一致，无需增门禁。
- **明确不建议增加的**：覆盖率阈值、单元测试框架、E2E/浏览器门禁（已删，CI 失败史证明其环境脆弱性高于内容站收益）、第二 Linter、构建矩阵、Nightly（日均发布 <1 次，无累积风险需要对冲）。

精简后仍保留的质量保证：类型正确（tsc strict）→ 内容合同（G-1..G-5）→ 线上可用性（G-6/G-10/I-4）→ 无障碍与边界（G-7/G-8）→ 流水线自身正确（G-9）→ 视觉深度（M 系，人工预览 + 按需运行）。每一层都有且仅有一道防线，无真空也无重叠（除 M-1a 一处）。

---

## 11.10 优先级实施计划

- **P0**：无。本次审计未发现「明确重复、无价值、删除零风险」的检查——近期的三轮精简（11.7）已把 P0 清空，这是本次最重要的发现之一。
- **P1**：
  1. 确认 eslint 是否进 CI（L-1，REVIEW 转决策）。修改对象：`build.yml` 加一步 `pnpm lint`，或在 AGENTS.md/审计报告书面确认「lint 仅本地」。预期效果：消除本地/CI 入口不一致。风险：extr 低；eslint 全量约数秒，不影响 CI 主导成本（构建）。注意 AGENTS.md 约束：CI 判定变更后用 `ACCEPT_FORCE_CI=1` 本机复核。
  2. M-1a 断点存在断言并入 M-3（MERGE）。修改对象：`scripts/check-layout.mjs` 删除 1080/768 存在断言（保留骨架部分），依 M-3 自证方法（注入 700px 断点）验证红绿。预期效果：消除唯一真包含重复。风险：接近零（M-3 已覆盖）。
- **P2**（需先改约束/单源，再动门禁）：
  1. `SEO_DESCRIPTION_MAX` 单源（G-3 注释已标记同步点）。方向：门禁从产物或共享 JSON 读上限。风险：低，需保持 `.mjs` 无 TS loader 约束（或复用 `scripts/lib/ts-resolve.mjs`）。
  2. `generateId` 离线版与 `content-id.ts` 单源。风险：中（id 规则是公开 URL 合同，改动需对拍），收益为长期维护性。
- **P3**（观察项，不行动）：`tsconfig.check.json` 的 include 顺序脆弱性（11.5-4）；M-4 若出现组件覆盖全局令牌则改读产物（切换条件已在脚本内写明）；若未来引入评论/交互后端，再评估 D/E 类门禁需求。

---

## 11.11 风险与未确认事项

1. **CI 执行记录**：通过 `gh` 获取近 30 天 12 次运行（2026-11-07—12-06，全 success）与近 90 天 30 次运行（27 success / 3 failure，失败皆为 2026-10-13/14 已删除的浏览器门禁：CDP 无 page target、preview 端口冲突）。单次流水线时长约 35s–2min（起止时间差，含队列）。**各步骤级耗时与失败分类未逐条拉取**（`--log-failed` 仅抽查失败 runs），结论「环境问题:真实代码问题 ≈ 3:0（90 天）」基于失败日志抽样，非全量统计。
2. **门禁 Cost**：G/M 系耗时为本次审计本地实测（`--skip-build`，17 道全绿，总计 <1s，逐道见 11.3/11.8）；I 系为 CI 记录估算。本地与 runner 性能差异未量化，但门禁皆为毫秒级静态扫描，量级结论不受影响。
3. **L-1（eslint 进 CI）**：无法从现有文档确认是「有意保持 CI 快」还是「遗漏」，故判 REVIEW 而非行动项。
4. **M-4 近似性**：读源码令牌而非产物（脚本内已声明切换条件），本次未做产物级复算，按脚本注释采信「0 处覆盖」实测结论。
5. **审计边界**：未运行全量构建（`dist/` 复用现存产物）；未核验线上行为；`lab/` 未跟踪目录与未提交工作区改动不在审计范围内；`edgeone.json` 仅确认其记录性质，未审计 CDN 控制台实际规则。
6. **报告文件**：本仓库根此前不存在 `CI-GATE-AUDIT.md`，本报告为新建，无覆盖冲突。
