import type { APIRoute, GetStaticPaths } from 'astro'
import type { ContentEntry } from '../../lib/content'
import { getAllContent } from '../../lib/content'

/**
 * `/raw/<id>.md` —— 对应 `@nuxt/content` 的内置 markdown 端点，是公开可收录的 URL，
 * 删掉会断外链。
 *
 * raw 路径 = 页面 URL + `.md`，而 `entry.id` 恰好就是页面路径（generateId 已处理
 * permalink / 去 posts 前缀 / 剥 index.md），所以直接拼 `raw/${entry.id}.md`。
 *
 * 路由文件用 `[...slug].ts` 而非 `[...slug].md.ts`：Astro 对 spread 段不做扩展名处理，
 * 把 `.md` 放进参数值才会生成 `/raw/<id>.md`。
 */
export const prerender = true

export const getStaticPaths: GetStaticPaths = async () => {
	const entries = await getAllContent()
	return entries.map(entry => ({
		params: { slug: `${entry.id}.md` },
		props: { entry },
	}))
}

/**
 * `entry.body` 已剥离 frontmatter，无需再剥。
 * 输出对齐基线：`# 标题` + 空行 + `> 摘要` + 空行 + 正文 + 末尾换行。
 */
function toMarkdown(entry: ContentEntry) {
	const head: string[] = []
	if (entry.data.title)
		head.push(`# ${entry.data.title}`)
	// 基线恒有这一行：文章填摘要，独立页为空引用（`> `）
	head.push(`> ${entry.data.summary ?? ''}`)

	const body = (entry.body ?? '').trim()
	return `${[...head, body].filter(Boolean).join('\n\n')}\n`
}

export const GET: APIRoute = ({ props }) => {
	const { entry } = props as { entry: ContentEntry }

	return new Response(toMarkdown(entry), {
		headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
	})
}
