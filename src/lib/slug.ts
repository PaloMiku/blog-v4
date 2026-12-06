/**
 * 标题 id（锚点 slug）的 Nuxt 后处理，全项目只此一份实现。
 *
 * 线上是 github-slugger + 三个后处理：折叠连续短横、去首尾短横、首位数字补 `_`。
 * Astro 的 rehypeHeadingIds 只有 slugger、没有后处理，同一标题会产出不同 id，
 * 导致目录链接与分享出去的锚点在两站之间失效——而页高与计算样式门禁都看不见。
 *
 * 调用点只有 `src/plugins/heading-ids.ts`，规则与实现分离以便在 diff 上区分两者的改动。
 * 三步后处理幂等（`scripts/check-heading-ids.mjs` 把这条当不变式查）。
 * 本模块只做后处理，不重跑 slugger——那会让重复标题计数走两遍、产出与 DOM 对不上。
 */
export function nuxtHeadingId(slug: string): string {
	return String(slug)
		.replace(/-+/g, '-')
		.replace(/^-|-$/g, '')
		.replace(/^(\d)/, '_$1')
}
