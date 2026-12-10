# 仓库工作规则

本仓库是个人博客「Mikuの极光星」。仓库根即 Astro 站点根，`src/pages/` 使用文件路由。子目录有 `AGENTS.md` 时，同时遵循其局部规则。

## 开发与验收

- `pnpm check:fast` 运行类型检查和 Lint。`pnpm dev` 用于开发，`pnpm preview` 的启停由用户管理。`pnpm new` 新建文章。
- 未经用户明确同意，不主动新增、扩充或恢复自动化测试。
- 交互式小改按影响范围验证，默认省略完整门禁。用户明确要求验收，或多文件目标型工作需要终态验收时，运行 `pnpm accept`。汇报实际执行的检查和结果，区分构建、门禁和人工检查。
- `pnpm accept` 运行构建和发布档；`pnpm accept:maintenance` 追加维护检查。发布档仅依赖本地源码和产物，无需浏览器、联网或外部基线。搜索流程、AI 摘要展开与收起等交互用本地预览人工验收。
- `scripts/accept.mjs` 是门禁名单、分档和跳过策略的唯一来源。用 `node scripts/accept.mjs --print-policies` 确认接线，用 `--only <门禁名>` 定位单项，维护档门禁同时指定 `--profile maintenance`。`--skip-build` 复用 `dist/` 和匹配的构建日志。`--no-build-warnings` 表示明确放弃构建告警检查，须如实汇报。
- 新增门禁时同步接入对应档位，并在同一次改动中验证真实缺陷会使它失败、还原后会通过。专项红绿自检 `scripts/check-summaries-red.mjs` 和 `scripts/mdc-syntax-red.mjs` 单独运行。合并门禁前先核对判据等价或存在真包含关系。
- 新门禁默认禁止跳过。豁免要写明 `why`，允许的跳过也要在汇总中单列。修改 CI 判定后用 `ACCEPT_FORCE_CI=1` 本机复核。按名称过滤和校验统一复用 `gateName()`，筛选结果为空应报错。门禁失败时保留原始输出，重复问题按根因聚合。
- 判据尽量复用写入端的 ID、时间或解析规则。扫描产物时按标签、属性和选择器识别目标，排除注释和脚本文本等无关落点。检查正文和元数据时比较实际输出，视觉尺寸只能证明布局行为。对拍前确认部署版本和输入一致，排除时间戳等构建噪声，对随机行为用多次采样判断。
- Node 脚本尽量复用 `scripts/lib/paths.mjs`，以脚本位置解析仓库路径。统一从 `dist/` 读取产物。本机 `dist` 可能是指向 `.output/public` 的符号链接，统计用 `find -L dist` 或 `du -shL dist`。

## 代码与配置

- 依赖版本集中在 `pnpm-workspace.yaml` 的 catalogs。UI 使用 Astro 组件，交互用组件内原生 `<script>` 和 `data-*`，样式用原生 CSS，令牌放在 `src/styles/`。引入 Vue 岛时须同时配置 Astro 集成、依赖和 catalog。
- 内容、分类、友链在 `src/config/blog.ts`，第三方脚本和 Twikoo 在 `src/config/integrations.ts`。兼容开关集中在 `src/config/compat.ts`，逐项记录保留原因、验证证据、退出条件和复核日期。
- 主题标识取自 `src/config/site-meta.ts`，保持与本仓库包版本独立。导航、页脚和交互默认值放在可直接在浏览器求值的 `src/lib/app-config.ts`。内容 schema 和 loader 在 `src/content.config.ts`，构建管线在 `astro.config.mjs`。
- `src/lib/client.ts` 是浏览器共享工具入口。客户端模块避免引入站点配置、`parse-domain`、`node:*` 和 `src/lib/shared.ts` 聚合入口，遵循 `eslint.config.mjs` 的导入限制。可跨环境复用的模块通过 `configureContentId`、`configureTime` 等显式接收配置。客户端与共享实现的重复函数须保持行为一致。

## 内容与摘要

- 正文以 `src/content/**/*.mdx` 为准。保留 `permalink`、`hidePostPrefix` 和现有标题 ID 的公开 URL 行为。使用 `build.format: 'directory'` 时，比较路由前先归一化尾斜杠。
- 正文语法是 **MDC**（`::block{attrs}`、`#slot`、`:inline`、`{.class}`、` ```demo `），文件扩展名仍是 `.mdx`：Astro 按扩展名选 MDX 渲染器，`.md` 走不了组件。转换在 `src/plugins/mdc.ts` 的 Vite `load` 钩子里完成，早于 `@astrojs/mdx` 的 transform；`{}` 会被 MDX 当表达式，多属性在解析阶段就报错，所以**不能**改成 remark 插件。保持 `smartypants: false`，保留正文标点原样。
- ` ```openui ` 围栏在构建期编译成 `<OpenUI spec={…} />`：解析与校验在 `src/openui/compile.ts`，渲染组件在 `src/components/openui/`，组件签名表在 `src/openui/schema.ts`（新增组件须同时登记 `Node.astro` 的渲染表）。解析失败原样回退为普通代码块，日志带文件与行号；围栏内文本不进阅读时长。
- 组件示例通过 ` ```demo ` 围栏生成，语法栏逐字保留围栏正文。`::tab{tabs='[…]'}` 的面板用 `#tabN`，编号从 1 连续递增，数量与 `tabs` 一致（转换器与 `check-tab-slots` 双重校验）。`metaSlots` 仍走 `src/lib/meta-slot.ts`，支持纯文本和已注册的 PascalCase 组件，属性使用双引号字面量或布尔简写。未注册的组件应使构建失败。
- 批量编辑 frontmatter 时按 YAML 边界处理块标量，忽略正文代码块中的同名键。跑 `check-dates` 核对源码与产物时间；只改 frontmatter 时，用 `pnpm summary` 确认摘要增量判定保持一致。日期以 `blogConfig.timeZone` 为准，用 `Intl` 计算对应时刻的偏移，涉及时间判据时用 `TZ=UTC` 复核。
- `src/data/summaries.json` 是摘要的唯一来源，键须与正式文章的条目 ID 一一对应。`summary` 用于长摘要，`seo` 必须非空并符合 `SEO_DESCRIPTION_MAX`。两者都写在摘要数据里。
- `pnpm summary` 默认预览，加 `--write` 才调用模型并写盘。`sourceHash` 只跟踪正文，默认保留人工润色；`--only` 优先于 `--force`，两者同时使用时只重算指定条目。生成或解析失败时完整保留旧记录，包括旧哈希，确保下次可重试。
- 摘要生成使用 Node 原生环境变量加载和 `scripts/lib/llm.mjs` 的 OpenAI 兼容 `fetch`，保持零 LLM SDK 依赖。请求模型与 `$meta.model` 使用同一完整 ID，只有成功生成后才更新署名。日志避免输出密钥、请求头和请求体。
- 展示短名优先用 `$meta.modelLabel`，缺省时从模型 ID 推导，避免维护厂商 slug 到展示名的映射表。品牌图标用实际存在的 `simple-icons` 标识，无法识别时省略图标。缺少来源元数据时显示「AI 摘要」。
- 创作声明写在 frontmatter 的 `creation`：`ai` 取 `handwritten` / `ai-polished` / `ai-assisted` / `ai-generated`，`voice` 只在真的用了语音输入时写 `true`，`models` 用与 `summaryModel` 同一套完整模型 ID。展示文案、悬浮说明、图标与配色在 `src/lib/shared/creation.ts`，胶囊形状与配色在 `src/styles/creation.css`（Excerpt 与独立成栏两种形态共用）。`creation` 缺省时不渲染声明区。创作协助模型与摘要模型是两件事，各自独立显示。
## Astro 组件与样式

- 显式接收并转发组件属性和 `class`，在渲染后的 DOM 确认落点。图标可能有外层包装，调整字号、尺寸或对齐时检查实际承载元素。
- 跨组件、slot、`set:html` 和客户端新增节点通常缺少父组件的 Astro 作用域属性。保留模板内的局部锚点，只对需要跨越作用域的选择器使用 `:global()`。嵌套层级各自声明，避免顶层裸 `:global()`，脚本也不要补编译期作用域属性。
- 替换可能含有 `astro-icon` 精灵的子树前，先用 `src/lib/icon-sprite.ts` 的 `hoistIconSprites(root)` 保留 SVG `symbol`。精灵宿主用零尺寸和 `aria-hidden`，避免 `display: none`。
- 排查死 CSS 时查看构建产物和实际交互。运行时生成的 Twikoo、Shiki 和动画类要纳入检查。豁免用稳定的组件和选择器标识，避免把带哈希的产物文件名当键。

## 提交与发布

- 提交获授权后使用 Conventional Commits，主题说明结果，正文只保留必要信息。小修默认走 `main`，仅在用户要求分支或 PR 时另建分支。需要验收的提交须先通过相应检查。
- 推送 `main` 触发 `.github/workflows/build.yml`。CI 在部署前运行类型检查、Lint 和发布档，再把 `dist/` 发布到 `PaloMiku/blog-public`。构建通过 `tee` 保存日志时维持 `pipefail`。修改工作流后用 `node scripts/check-ci-triggers.mjs` 校验 YAML、门禁接线和部署目标。
- 查询 GitHub Issues、Actions 或发布状态时显式指定 `-R PaloMiku/blog-v4`，避免命中上游仓库。检查线上行为时先确认 CI 发布结果，再用无查询参数的 URL。EdgeOne 的响应头规则由控制台配置，`edgeone.json` 用于记录对应规则。
- Issue 分诊使用 `needs-triage`、`needs-info`、`ready-for-agent`、`ready-for-human`、`wontfix`，`wayfinder:*` 用于规划。领域术语统一写入根目录 `CONTEXT.md`，架构决定放 `docs/adr/`，按需创建。

## 维护本文

只保留影响后续操作的规则、适用条件和验证方法。页数、篇数、门禁现状从构建日志或相应脚本查询，待办进 Issue，事故过程留在 Git 历史。计划结束后保留结论、验收证据与回滚条件。仓库规则应能独立使用，避免依赖未跟踪的本地文档。
