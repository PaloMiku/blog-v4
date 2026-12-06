/**
 * 不该被搜索引擎收录的路径，判定口径的唯一事实源。
 *
 * robots.txt 的 Disallow、`<meta name="robots">` 的 noindex、sitemap 过滤
 * 三处必须对同一批路径达成一致，故判定口径集中在这里。
 *
 * robots.txt 的 Disallow 只是「别抓」：被禁的 URL 爬虫根本不会访问，meta noindex
 * 也就没机会生效，两者必须同时存在才构成完整屏蔽。
 *
 * 判据用「路径段」正则：`/preview`（单数页）与 `/previews/*`（复数目录）都要覆盖，
 * 并兼容 sitemap URL 的尾斜杠。
 */
const NOINDEX_PATTERN = /^\/previews?(?:\/|$)/

/**
 * 该路径是否应输出 `noindex, nofollow`。
 *
 * 404 页不在这里判定——它由布局按 `pathname === '/404'` 单独处理，
 * 因为 404 是产物形态（`404.html`）而不是一条真实路由。
 */
export function isNoindexPath(pathname: string): boolean {
	return NOINDEX_PATTERN.test(pathname)
}
