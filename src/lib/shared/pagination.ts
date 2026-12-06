/**
 * 列表分页 / 排序的共用纯函数。
 *
 * ═══ 为什么集中在一个文件 ═══
 * `getPaginationIndicator` 与 `compareValues` 原先在构建期与客户端各有一份副本。
 * 分页那份尤其必须同源：筛选改变 totalPages 后，构建期算的页码失效，
 * `index.astro` 的 `syncPager()` 要用同一算法重画，否则按钮数与页数对不上。
 *
 * ⚠️ 本文件必须同时能在构建期与浏览器求值（Pagination.astro frontmatter 与各页
 * `<script>` 都 import 它），所以只能用纯 JS：无 `node:` 模块、无构建期配置、无副作用。
 *
 * ⚠️ 刻意不从 `src/lib/shared.ts` 桶导出：那个桶会 re-export 整张 domainIcons 映射，
 * 客户端 import 会把它一起打进产物。
 *
 * 注释里不要贴看起来像 import 说明符的路径串——`check-self-contained` 不剥注释，
 * 会把它当真 import 解析而误报。
 */

/**
 * 页码指示器：返回要渲染的页码数组，`-1` 表示省略号。
 *
 * 规则（与 Nuxt 侧 composable 逐字一致）：
 * 首页恒在、末页（`total > 1` 时）恒在，中间保留 `expand` 页，
 * 两端被省略的区间各插一个 `-1`。
 */
export function getPaginationIndicator(current: number, total: number, expand = 2) {
	const pages: number[] = [1]
	const start = Math.max(2, current - expand)
	const end = Math.min(total - 1, current + expand)
	if (start > 2)
		pages.push(-1) // -1 means ellipsis
	for (let i = start; i <= end; i++) pages.push(i)
	if (end < total - 1)
		pages.push(-1)
	if (total > 1)
		pages.push(total)
	return pages
}

/**
 * es-toolkit `compareAscending` 的字符串分支：**用 `<` / `>`，不是 `localeCompare`**。
 *
 * ⚠️ 构建期 `src/lib/content.ts` 的 `sortArticles` 用的是 `localeCompare`，
 * 客户端这里用 `<` / `>`。两者对 ISO 日期串结果一致（`'2024-03-15' < '2024-03-16'`
 * 的码点序与字典序同向），所以首屏顺序与重排后顺序不会打架。
 * 换成 `localeCompare` 才会引入分歧——那才是缺陷，不要顺手「统一」成它。
 */
export function compareValues(a: string, b: string) {
	if (a < b)
		return -1
	if (a > b)
		return 1
	return 0
}
