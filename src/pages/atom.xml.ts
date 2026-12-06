import type { APIRoute } from 'astro'
import { pascalCase } from 'es-toolkit/string'
import XmlBuilder from 'fast-xml-builder'
import { Temporal } from 'temporal-polyfill'
import blogConfig from '../config/blog'
import { themeName, themeVersion } from '../config/site-meta'
import { getAllContent, toPath } from '../lib/content'
import { toZonedTemporal } from '../lib/shared'

/** 对应 Nuxt 的 server/routes/atom.xml.get.ts；buildTime 为构建期常量，文章按 updated 降序。 */

const buildTime = Temporal.Now.zonedDateTimeISO().toString()

const builder = new XmlBuilder({
	attributeNamePrefix: '$',
	cdataPropName: '$',
	format: true,
	ignoreAttributes: false,
	textNodeName: '_',
})

function formatIsoDate(date?: string) {
	if (!date)
		return
	try {
		return toZonedTemporal(date).toInstant().toString()
	}
	catch {
		console.error('Invalid date format', date)
		return date
	}
}

function getUrl(path: string | undefined) {
	return new URL(path ?? '', blogConfig.url).toString()
}

function renderContent(post: { path: string, image?: string, title?: string, summary?: string }) {
	return [
		post.image && `<img src="${post.image}" alt="${post.title}" />`,
		post.summary && `<p>${post.summary}</p>`,
		`<a class="view-full" href="${getUrl(post.path)}" target="_blank">点击查看全文</a>`,
	].join(' ')
}

/**
 * `ORDER BY updated DESC`：无 updated 的沉底（对齐 SQLite 的 NULL 规则），
 * 并列时按 path 升序稳定破平；排序键用 instant 而非字符串，避免带/不带时区混排错位。
 */
function sortByUpdatedDesc(a: { path: string, updated?: string }, b: { path: string, updated?: string }): number {
	const key = (e: { updated?: string }) => (e.updated ? toZonedTemporal(e.updated).toInstant().epochMilliseconds : -Infinity)
	const diff = key(b) - key(a)
	return diff !== 0 ? diff : a.path.localeCompare(b.path)
}

export const prerender = true

export const GET: APIRoute = async () => {
	const posts = (await getAllContent())
		.filter(entry => entry.data.isPost)
		.map(entry => ({
			path: toPath(entry),
			title: entry.data.title,
			image: entry.data.image,
			summary: entry.data.summary,
			updated: entry.data.updated,
			// content schema 无 author 字段，直接取站点作者（对应基线的 fallback）
			author: blogConfig.author.name,
			categories: entry.data.categories,
			published: entry.data.published ?? entry.data.date,
		}))
		.sort(sortByUpdatedDesc)
		.slice(0, blogConfig.feed.limit)

	const entries = posts.map(post => ({
		id: getUrl(post.path),
		title: post.title ?? '',
		updated: formatIsoDate(post.updated),
		author: { name: post.author },
		content: {
			$type: 'html',
			$: renderContent(post),
		},
		link: { $href: getUrl(post.path) },
		summary: post.summary,
		category: { $term: post.categories?.[0] },
		published: formatIsoDate(post.published),
	}))

	const feed = {
		$xmlns: 'http://www.w3.org/2005/Atom',
		id: blogConfig.url,
		title: blogConfig.title,
		updated: buildTime,
		description: blogConfig.description, // RSS 2.0
		author: {
			name: blogConfig.author.name,
			email: blogConfig.author.email,
			uri: blogConfig.author.homepage,
		},
		link: [
			{ $href: getUrl('atom.xml'), $rel: 'self' },
			{ $href: blogConfig.url, $rel: 'alternate' },
		],
		language: blogConfig.language, // RSS 2.0
		generator: {
			$uri: 'https://github.com/L33Z22L11/blog-v3',
			$version: themeVersion,
			_: pascalCase(themeName),
		},
		icon: blogConfig.favicon,
		logo: blogConfig.author.avatar, // Ratio should be 2:1
		rights: `© ${Temporal.Now.plainDateISO().year.toString()} ${blogConfig.author.name}`,
		subtitle: blogConfig.subtitle || blogConfig.description,
		entry: entries,
	}

	return new Response(builder.build({
		'?xml': { $version: '1.0', $encoding: 'UTF-8' },
		'?xml-stylesheet': blogConfig.feed.enableStyle ? { $type: 'text/xsl', $href: '/assets/atom.xsl' } : undefined,
		feed,
	}), {
		headers: { 'Content-Type': 'application/xml' },
	})
}
