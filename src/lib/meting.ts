/**
 * Meting 兼容接口的客户端解析，Music 卡片与侧栏 MiniPlayer 共用。
 * 零依赖，可直接进入浏览器 bundle。
 */

export interface MetingTrack {
	title: string
	artist: string
	url: string
	pic: string
}

function text(value: unknown): string {
	return typeof value === 'string' ? value.trim() : ''
}

/** 各实现的字段名有 `title/author` 与 `name/artist` 两种写法，都接住 */
export function normalizeTrack(value: unknown): MetingTrack {
	const record = value && typeof value === 'object' ? value as Record<string, unknown> : {}
	return {
		title: text(record.title) || text(record.name),
		artist: text(record.author) || text(record.artist),
		url: text(record.url),
		pic: text(record.pic),
	}
}

export function normalizeTracks(payload: unknown): MetingTrack[] {
	if (!Array.isArray(payload))
		return []

	return payload.map(normalizeTrack).filter(track => track.url)
}

export function metingRequestUrl(
	endpoint: string,
	server: string,
	type: 'song' | 'playlist',
	id: string,
	base: string,
): URL {
	const url = new URL(endpoint, base)
	url.searchParams.set('server', server)
	url.searchParams.set('type', type)
	url.searchParams.set('id', id)
	return url
}
