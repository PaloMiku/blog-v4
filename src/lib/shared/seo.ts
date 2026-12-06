/**
 * meta description 的截断规则（纯函数，无 node / astro 依赖）。
 *
 * 截断规则供生成期与渲染期共用——两份实现一旦漂移，门禁只校验 JSON 不校验渲染路径，
 * 会出现「门禁全绿但产物 meta description 超长」的静默失败。
 *
 * ⚠️ 本模块只放纯函数，刻意不放 `readSummaries` / `hashSource`（带 node:fs / node:crypto）：
 * Base.astro 是全站共用的根布局，把 node 依赖引进根作用域会波及客户端脚本。
 */

/**
 * 截断上限。Google 的结果摘要在 155~160 字符附近截断，超出的部分永远显示不出来，
 * 只是白占权重。150 而非 160：留一点余量，避免中英混排时按字节/字素折算的偏差顶到边界。
 *
 * ⚠️ 这是一次**对线上行为的主动偏离**，不是修回归：Nuxt 基线同样不截断，
 * 所以 parity 档的 `live:head` 会就此报出差异。那是预期内的，
 * 别把 `live:head` 在描述栏上的差异当缺陷去"修"。
 */
export const SEO_DESCRIPTION_MAX = 150

/** 超长时按句子边界回退，实在切不出句子边界再硬切，避免把词劈开 */
export function clampDescription(text: string, max = SEO_DESCRIPTION_MAX): string {
	const trimmed = text.trim()
	if (trimmed.length <= max)
		return trimmed
	const head = trimmed.slice(0, max - 1)
	const lastStop = Math.max(
		head.lastIndexOf('。'),
		head.lastIndexOf('！'),
		head.lastIndexOf('？'),
		head.lastIndexOf('. '),
		head.lastIndexOf('! '),
		head.lastIndexOf('? '),
	)
	// 回退到最近的句子边界；最近的边界若在 60% 之前，说明这句太长，
	// 那种情况下宁可硬切也不要丢掉大半内容。
	return `${lastStop > max * 0.6 ? head.slice(0, lastStop + 1) : head}…`
}
