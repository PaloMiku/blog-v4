import type { APIRoute } from 'astro'
import blogConfig from '../config/blog'
import { getAllContent, toPath } from '../lib/content'

/**
 * 对应 Nuxt `nuxt-llms` + `@nuxt/content` 的 llms feature：输出标题/描述 +
 * `## Content` 节。href 保留 `/raw/**` 形态以维持链接保真。
 * 基线查询无 ORDER BY（插入序不可复现），这里改为 date 升序、path 兜底。
 */

function toRawHref(path: string) {
	// 对应基线的 getDocumentLink：`/raw<path>.md`，目录收尾成 index.md
	let href = `/raw${path}.md`
	if (href.endsWith('/.md'))
		href = `${href.slice(0, -3)}index.md`
	return new URL(href, blogConfig.url).toString()
}

export const prerender = true

export const GET: APIRoute = async () => {
	const entries = await getAllContent()

	const links = entries
		.map(entry => ({
			date: entry.data.date,
			path: toPath(entry),
			title: entry.data.title || '',
			description: entry.data.summary || '',
		}))
		.sort((a, b) => {
			if (a.date !== b.date)
				return (a.date ?? '').localeCompare(b.date ?? '')
			return a.path.localeCompare(b.path)
		})
		.map(link => link.description
			? `- [${link.title}](${toRawHref(link.path)}): ${link.description}`
			: `- [${link.title}](${toRawHref(link.path)})`)

	return new Response([
		`# ${blogConfig.title}`,
		`> ${blogConfig.description}`,
		'## Content',
		links.join('\n'),
	].join('\n\n'), {
		headers: { 'Content-Type': 'text/plain; charset=utf-8' },
	})
}
