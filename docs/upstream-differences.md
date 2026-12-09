# Clarity Astro 与 Nuxt Clarity 的差异

以下以上游纸鹿的 Nuxt Clarity `3.8.1` 为对照基线。Clarity Astro 延续了 Clarity 的文章列表、归档、目录、搜索、评论和订阅体验，并为 Astro 的静态构建重写了实现。 [上游源码](https://github.com/L33Z22L11/blog-v3/tree/3.8.1)

## 框架与内容

| 项目 | Nuxt Clarity 3.8.1 | Clarity Astro |
| --- | --- | --- |
| 框架与构建 | Nuxt 4、Vue 和 Nitro，支持 `nuxt build` 与 `nuxt generate` | Astro 7 在构建时生成静态页面和端点，`pnpm build` 输出 `dist/`。交互由 Astro 组件中的原生浏览器脚本接管。 [上游清单](https://github.com/L33Z22L11/blog-v3/blob/3.8.1/package.json) · [本仓库配置](../astro.config.mjs) |
| 内容与路由 | Nuxt Content 查询集合并渲染 Markdown/MDC，Vue 页面负责路由 | Astro Content Collections 加载 `src/content/` 下的 MDX，`getStaticPaths()` 生成内容页。正文沿用上游的 MDC 语法，由 `src/plugins/mdc.ts` 在 Vite `load` 阶段转换成 JSX。保留 `permalink` 与 `hidePostPrefix` 行为，并兼容既有标题锚点。 [上游内容配置](https://github.com/L33Z22L11/blog-v3/blob/3.8.1/content.config.ts) · [内容配置](../src/content.config.ts) · [MDC 转换](../src/plugins/mdc.ts) · [标题 ID](../src/plugins/heading-ids.ts) |
| 组件与示例 | Vue/MDC 组件，通过 `demo` 围栏展示效果和源码 | 内容组件是 Astro 组件，通过组件表注入。`demo` 围栏把同一段 MDC 展开成「现场效果 / 组件语法」两个面板，语法栏逐字保留围栏正文。`::tab` 支持 `#tab1`、`#tab2` 等面板标记。 [上游演示插件](https://github.com/L33Z22L11/blog-v3/blob/3.8.1/remark-plugins/remark-demo.ts) · [组件表](../src/lib/content-components.ts) · [MDC 转换](../src/plugins/mdc.ts) |
| 特殊内容语法 | 数学公式由 KaTeX 处理，`mermaid` 和 `music-abc` 围栏渲染为组件 | 现有构建链不包含这三种渲染方式。迁移相关内容时，需先改成普通代码块、图片等可用格式，或自行接入相应渲染。 [上游渲染配置](https://github.com/L33Z22L11/blog-v3/blob/3.8.1/nuxt.config.ts) · [Astro 渲染配置](../astro.config.mjs) |

## 阅读、搜索与发布

| 功能 | Nuxt Clarity 3.8.1 | Clarity Astro |
| --- | --- | --- |
| 全文搜索 | 用 Nuxt Content 查询标题分节，再由 MiniSearch 在浏览器匹配 | 构建时输出 `/search-index.json`，首次打开搜索时加载索引与 MiniSearch。搜索结果可跳到相应标题。 [上游搜索](https://github.com/L33Z22L11/blog-v3/blob/3.8.1/app/components/popover/Search.vue) · [索引生成](../src/pages/search-index.json.ts) · [搜索组件](../src/components/popover/SearchModal.astro) |
| 摘要与 SEO | 用 frontmatter 的 `description` 同时提供文章摘录和页面描述 | 按文章 ID 在 `summaries.json` 分开存长摘要 `summary` 和 SEO 描述 `seo`。`pnpm summary` 预览增量，`--write` 调用模型并保存结果，成功生成的条目可记录模型来源。 [上游文章页](https://github.com/L33Z22L11/blog-v3/blob/3.8.1/app/pages/%5B...slug%5D.vue) · [摘要数据](../src/data/summaries.json) · [生成脚本](../scripts/summary.ts) |
| 创作声明 | 上游文章页面和内容 schema 无对应字段 | 可在 `creation` 中声明 AI 参与程度、语音输入和协助创作的模型。创作声明与摘要模型来源独立展示。 [内容配置](../src/content.config.ts) · [摘要组件](../src/components/post/Excerpt.astro) |
| 相关阅读 | 页尾有上一篇和下一篇 | 保留上下篇导航，并在构建时根据合集、分类、标签等文章元数据计算相关阅读。 [上游文章页](https://github.com/L33Z22L11/blog-v3/blob/3.8.1/app/pages/%5B...slug%5D.vue) · [相关阅读](../src/components/post/PostRelated.astro) · [排序逻辑](../src/lib/content.ts) |
| 订阅及内容端点 | Nitro 提供 Atom、友链 OPML 和站点统计，由 Nuxt 模块生成 `llms.txt` 及其原文链接 | 用 Astro 静态端点保留 `/atom.xml`、`/subscriptions.opml`、`/api/stats`、`/llms.txt` 和 `/raw/<id>.md` 等入口。 [上游配置](https://github.com/L33Z22L11/blog-v3/blob/3.8.1/nuxt.config.ts) · [Astro 路由](../src/pages/) |
| 部署与检查 | 上游提供 Nuxt 构建和静态生成命令 | `pnpm check:fast` 做类型检查和 Lint，`pnpm accept` 构建并运行发布检查，`pnpm accept:maintenance` 追加维护审计。 [命令清单](../package.json) · [发布检查](../scripts/accept.mjs) |

## 从 Nuxt Clarity 迁移

1. 将文章移入 `src/content/`，正文可直接沿用上游的 MDC 语法（`.md` 内容改扩展名为 `.mdx`）。按组件表核对可用组件，演示写法可参考 [MDC 示例](../src/content/previews/example.mdx)。
2. 将已有 `description` 按用途迁入摘要数据。若需要保留现有链接，核对 `permalink`、`hidePostPrefix`、标题锚点和原文路径。 [条目 ID 规则](../src/lib/shared/content-id.ts) · [原文端点](../src/pages/raw/%5B...slug%5D.ts)
3. 按 README 的自部署说明配置站点和第三方服务。构建后检查文章、搜索跳转、订阅源和评论，再部署 `dist/`。 [自部署](../README.md#自部署)
