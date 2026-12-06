// 条目 id 即 URL 合同（Nuxt→Astro 迁移期定型，此后改动会断开线上既有链接，
// 属产品规则而非临时兼容分支）：
//   1. frontmatter.permalink 优先，直接作为条目 id
//   2. `index` 表示所在目录本身：`games/index` → `games`
//   3. blogConfig.article.hidePostPrefix 去掉 /posts 前缀
//      （`/posts/foo` → `/foo`，`/posts/a/b` → `/a/b`）
//
// 本模块是不依赖 astro / 站点配置的纯函数版本，配置经 `configureContentId` 绑定。
// 改动这里等价于改动 URL 合同，先读上面三条再动手。
let contentIdCfg = {
	/** 与 blogConfig.article.hidePostPrefix 同源；站点侧绑定见 content.config.ts */
	hidePostPrefix: true,
}

/** 站点配置绑定口（幂等，后调覆盖先调） */
export function configureContentId(cfg: { hidePostPrefix?: boolean }) {
	if (typeof cfg.hidePostPrefix === 'boolean')
		contentIdCfg = { ...contentIdCfg, hidePostPrefix: cfg.hidePostPrefix }
}

export function generateId({ entry, data, base }: { entry: string, data: Record<string, unknown>, base: URL }) {
	const permalink = data.permalink
	if (typeof permalink === 'string' && permalink)
		return permalink.replace(/^\/+|\/+$/g, '')

	// 去掉 base 与扩展名，得到相对内容根的路径
	let rel = entry.replace(String(base), '').replace(/\.[^./]+$/, '')
	rel = rel.replace(/^\/+/, '')

	// index.md 表示所在目录本身，与 Nuxt 的文件路由一致：`games/index.md` → `games`
	rel = rel.replace(/(^|\/)index$/, '$1')
	rel = rel.replace(/\/+$/, '')

	if (contentIdCfg.hidePostPrefix && rel.startsWith('posts/'))
		rel = rel.slice('posts/'.length)

	return rel
}
