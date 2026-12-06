/**
 * 在整块替换子树前，把 astro-icon 的 symbol 定义搬到常驻宿主。
 *
 * astro-icon 每个图标实例渲染成 `<svg><symbol id="ai:…"/>…<use href="#ai:…"/></svg>`，
 * symbol 定义全局只有一份（挂在文档顺序第一个用到该图标的 svg 上），其余都是 `<use>`。
 * `<use>` 按文档级 id 解析，所以首屏卡片被 `replaceChildren` 换掉时，它携带的 symbol
 * 一并消失，所有引用同时变空白——且是解析期变化，MutationObserver 抓不到。
 * 不能给每个实例补 symbol（id 重复），也不能运行时重建字形（数据在构建期）；
 * 只能替换前把定义捞到不会被替换的宿主，`<use>` 解析不关心 symbol 在哪个 svg 里。
 *
 * ⚠️ 宿主不能用 `display:none`：部分浏览器在祖先 svg 隐藏时不展开 `<use>` 影子树，
 * 这里用零尺寸 + `aria-hidden` 的常规 sprite sheet 藏法。
 */

const SVG_NS = 'http://www.w3.org/2000/svg'
const HOST_ID = 'z-icon-sprite-host'

function ensureHost(): SVGElement {
	const existing = document.getElementById(HOST_ID)
	// 用 instanceof 而不是 `as SVGElement`：getElementById 的返回类型是 HTMLElement，
	// 直接断言会被 tsc 判成 TS2352（HTMLElement 与 SVGElement 没有足够重叠）。
	if (existing instanceof SVGElement)
		return existing

	const host = document.createElementNS(SVG_NS, 'svg')
	host.id = HOST_ID
	host.setAttribute('aria-hidden', 'true')
	// 只装 symbol，本身不渲染任何东西；藏法不能用 display:none，见文件头注
	host.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden')
	document.body.appendChild(host)
	return host
}

/**
 * 在**替换 `root` 的子树之前**调用：把 `root` 内的 astro-icon symbol 定义搬到常驻宿主。
 *
 * 幂等：搬过一次之后 `root` 里就没有 symbol 了，重复调用是 no-op。
 * 跨页安全：宿主挂在 `document.body` 下，不属于任何页面容器。
 */
export function hoistIconSprites(root: Element): void {
	const symbols = root.querySelectorAll('symbol[id^="ai:"]')
	if (!symbols.length)
		return

	const host = ensureHost()
	for (const symbol of symbols) {
		// 只有一份定义（astro-icon 的去重保证），直接搬；已存在同名说明是别的实例，
		// 保留先到的那份即可，`<use>` 解析结果不变。
		if (document.getElementById(symbol.id) !== symbol)
			continue
		host.appendChild(symbol)
	}
}
