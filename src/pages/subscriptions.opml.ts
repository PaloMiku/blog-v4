import type { APIRoute } from 'astro'
import type { FeedEntry, FeedGroup, FeedGroupEntry } from '../lib/types/feed'
import XmlBuilder from 'fast-xml-builder'
import blogConfig from '../config/blog'
import feeds from '../lib/feeds'
import { toZonedTemporal } from '../lib/shared'

/**
 * 对应 Nuxt 的 server/routes/subscriptions.opml.get.ts；数据是友链的静态列表。
 * 刻意不用 Nuxt 的 buildTime：那会让两次构建产物不同，而这份 OPML 无需不可复现的时间戳。
 */

/** 无 date 条目的 created 用固定纪元，不写入构建时钟（判据见 scripts/check-feeds.mjs） */
const CREATED_EPOCH = '2000-01-01T00:00:00Z'

const builder = new XmlBuilder({
	attributeNamePrefix: '$',
	format: true,
	ignoreAttributes: false,
})

function mapEntry(item: FeedEntry) {
	return {
		$text: item.title || item.sitenick || item.author,
		$type: 'rss',
		$xmlUrl: item.feed,
		$created: item.date ? toZonedTemporal(item.date).toInstant().toString() : CREATED_EPOCH,
		$description: item.desc,
		$htmlUrl: item.link || item.feed,
	}
}

/** entries 是 FeedEntry | FeedGroup 的联合，只有 FeedEntry 带 feed 字段。 */
function isFeedEntry(entry: FeedGroupEntry): entry is FeedEntry {
	return 'feed' in entry
}

function flattenGroups(groups: FeedGroup[]) {
	// 嵌套的 FeedGroup 不带 feed，这里一律滤掉（不递归展开子分组）。
	return groups.flatMap(({ entries }) => entries.filter(isFeedEntry).filter(({ feed }) => feed).map(mapEntry))
}

export const prerender = true

export const GET: APIRoute = async () => {
	// feeds.ts 已含 myFeed，重复预置会让订阅器里同站出现两遍
	const outlines = flattenGroups(feeds)

	// 友链是静态数据，无「最后修改时间」来源，dateModified 取建站时间
	const established = toZonedTemporal(blogConfig.timeEstablished).toInstant().toString()

	const opml = {
		$version: '2.0',
		head: {
			title: `${blogConfig.title}的友链订阅`,
			dateCreated: established,
			dateModified: established,
			ownerName: blogConfig.author.name,
			ownerEmail: blogConfig.author.email,
			ownerId: blogConfig.author.homepage,
			docs: 'https://opml.org/spec2.opml',
		},
		body: { outline: outlines },
	}

	return new Response(builder.build({
		'?xml': { $version: '1.0', $encoding: 'UTF-8' },
		opml,
	}), {
		headers: { 'Content-Type': 'application/xml' },
	})
}
