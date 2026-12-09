# Clarity Astro

Clarity Astro 是纸鹿的 [Nuxt Clarity](https://github.com/L33Z22L11/blog-v3) 的重写 Fork。项目沿用上游的设计和阅读体验，以 Astro、MDX 和原生 CSS 重写内容管线、路由和交互，构建为静态站点。Clarity 的设计受 [Stellar](https://github.com/xaoxuu/hexo-theme-stellar) 启发。

Astro 版也独立维护组件演示语法、增量摘要生成、创作声明和相关阅读。迁移内容或同步上游功能前，请查阅[与 Nuxt Clarity 的差异](docs/upstream-differences.md)。

> [!CAUTION]
> **禁止将本仓库连同原站的身份信息和内容原样部署为自己的站点。** 公开部署前，须更换站名、域名、头像、标识和作者资料，替换站点内容，并移除或更换原有的统计与评论配置。不得将原站文章以自己的名义发布。代码复用与文章转载分别适用文末的许可。

## 本地开发

推荐使用 Node.js 24.11+（24.x），其余支持版本见 [package.json](package.json) 的 `engines`。pnpm 使用同文件 `packageManager` 指定的版本。

```sh
pnpm install
pnpm dev
```

| 命令 | 用途 |
| --- | --- |
| `pnpm build` | 构建静态站点到 `dist/` |
| `pnpm preview` | 本地预览已构建的产物 |
| `pnpm check:fast` | 运行类型检查和 ESLint |
| `pnpm accept` | 构建并运行发布检查 |
| `pnpm accept:maintenance` | 运行发布检查及 CSS、视觉静态检查和豁免台账审计 |

## 内容维护

- 用 `pnpm new` 新建文章，文件生成在 [`src/content/posts/`](src/content/posts/)。文章和独立页面用 MDX 渲染，正文沿用上游的 MDC 语法（`::block`、`#slot`、`:inline`），frontmatter 字段见 [内容 schema](src/content.config.ts)。可用 `permalink` 指定文章 URL。
- [`src/content/previews/`](src/content/previews/) 存放预览内容与组件示例。这些页面也会生成到静态产物中，私密草稿请留在仓库之外。
- 文章摘要和 SEO 描述存放在 [`src/data/summaries.json`](src/data/summaries.json)。`pnpm summary` 预览待处理条目。需要调用模型生成时，复制 [`.env.example`](.env.example) 为 `.env`，填入 OpenAI 兼容接口配置，再运行 `pnpm summary --write`。
- 用 `pnpm check:feed example.com` 检查一个站点的订阅源。`pnpm check:feed/all` 批量检查友链，报告写入 `logs/`。

## 自部署

按照开头的声明完成个性化配置。替换文章和独立页面时，同步清理对应的摘要条目。

| 配置 | 位置 |
| --- | --- |
| 站名、作者、头像、语言、时区、分类 | [`src/config/blog.ts`](src/config/blog.ts) |
| 对外站点地址 | [`src/config/blog.ts`](src/config/blog.ts) 的 `blogConfig.url` 和 [`astro.config.mjs`](astro.config.mjs) 的 `site`，两处使用同一正式域名 |
| 导航、站点 Logo、页脚链接 | [`src/lib/app-config.ts`](src/lib/app-config.ts) |
| 备案信息 | [`src/config/site-meta.ts`](src/config/site-meta.ts) |
| 友链列表 | [`src/lib/feeds.ts`](src/lib/feeds.ts) |
| 统计脚本、Twikoo 评论 | [`src/config/integrations.ts`](src/config/integrations.ts)，替换为自己的服务或移除相应接入 |

静态托管的构建命令是 `pnpm build`，发布目录是 `dist/`。仓库附带 [GitHub Actions 工作流](.github/workflows/build.yml)，在推送 `main` 后运行类型检查、构建和发布检查，再发布静态产物。

沿用工作流时，设置自己的发布仓库和 `DEPLOY_KEY`，并在 [`scripts/check-ci-triggers.mjs`](scripts/check-ci-triggers.mjs) 中同步修改校验的发布目标。使用 EdgeOne 时，在控制台按 [`edgeone.json`](edgeone.json) 配置 `/api/*` 与 `*.opml` 的响应类型。

## 贡献与许可

问题与建议可提交到 [Issues](https://github.com/PaloMiku/blog-v4/issues)，欢迎提交 Pull Request。仓库规则见 [AGENTS.md](AGENTS.md)，文档结构见 [docs/AGENTS.md](docs/AGENTS.md)。

- 站点代码采用 [MIT](LICENSE) 许可。
- 博客文章采用 [CC BY-NC-SA 4.0](LICENCE-CC-BY-NC-SA) 许可。转载须署名、限非商业使用，改作须按相同许可发布。[许可说明](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans)
