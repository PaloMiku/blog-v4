/**
 * 季节：判定、展示文案与配色令牌名。
 *
 * 两处消费者：`BlogHeader.astro`（标题后的季节胶囊，四枚都渲染，由 CSS 按
 * `<html data-season>` 只显示一枚）与 `Base.astro`（构建期把季节写进 `<html>`，
 * 再由内联脚本按访问时日期刷新，驱动 `color.css` 的主色覆盖与胶囊显隐）。
 * 两处必须得出**同一个季节**，否则胶囊写着「春」而全站还是冬色。
 * 判定因此只留在这里一份：服务端用 `Astro` 侧的构建时间算，客户端用
 * `new Date()` 算，算法逐字相同、输入只有一个时刻。
 *
 * ## 为什么按气象季节而不是节气
 *
 * 站点语言是中文，但读者对「三月到五月是春天」的直觉比对「立春到立夏」
 * 强得多，后者还要一张节气表。四季等长（各三个月）也让样式覆盖写成
 * 四个平铺的 `data-season` 值，不需要按日落切换。
 *
 * ## 时区
 *
 * 与 `blogConfig.timeZone` 一致（Asia/Shanghai），不 import 站点配置——
 * 这里是 `shared/` 纯模块层，理由同 `time.ts`：拖进整个 blogConfig 会让
 * 客户端 bundle 变大，也让模块依赖真实配置。站点侧在 `lib/shared.ts`
 * 的 barrel 里调 `configureSeason` 绑定，默认值与站点配置相同。
 */

import { Temporal } from 'temporal-polyfill'

let seasonCfg = {
	timeZone: 'Asia/Shanghai',
}

/** 站点配置绑定口（barrel 调用；幂等，后调覆盖先调） */
export function configureSeason(cfg: { timeZone?: string }) {
	if (cfg.timeZone)
		seasonCfg = { ...seasonCfg, timeZone: cfg.timeZone }
}

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const

export type Season = typeof SEASONS[number]

/** 胶囊文案。单字，与「一排胶囊不喊叫」的克制取法一致 */
export const SEASON_LABELS: Record<Season, string> = {
	spring: '春',
	summer: '夏',
	autumn: '秋',
	winter: '冬',
}

/**
 * 胶囊的悬浮说明。只有一句与季节相配的诗，不再解释「这是站点主题」——
 * 胶囊本身就在站名旁边，读者一点即懂；悬浮时多一行说明反而打断那口气。
 */
export const SEASON_TIPS: Record<Season, string> = {
	spring: '春风有信，花开有期。',
	summer: '蝉鸣悠长，万物热烈。',
	autumn: '落叶知秋，晚风寄思。',
	winter: '岁暮天寒，静候春归。',
}

/** 胶囊图标，取 `Icon.astro` 可解析的 tabler 标识 */
export const SEASON_ICONS: Record<Season, string> = {
	spring: 'tabler:leaf',
	summer: 'tabler:sun',
	autumn: 'tabler:leaf-off',
	winter: 'tabler:snowflake',
}

/** 12 个月 → 季节。三月到五月为春，以此类推 */
const MONTH_SEASON: readonly Season[] = [
	'winter', // 1
	'winter', // 2
	'spring', // 3
	'spring', // 4
	'spring', // 5
	'summer', // 6
	'summer', // 7
	'summer', // 8
	'autumn', // 9
	'autumn', // 10
	'autumn', // 11
	'winter', // 12
]

/** 输入是不是合法季节（用于 schema 之外的手工校验与测试） */
export function isSeason(value: unknown): value is Season {
	return typeof value === 'string' && (SEASONS as readonly string[]).includes(value)
}

/**
 * 某个时刻落在哪个季节。按 `seasonCfg.timeZone` 取当地月份，
 * 因此北京时间 3 月 1 日 00:30 已经是春，而 UTC 下这个时刻还在 2 月。
 *
 * 输入接受 `Date`、ISO 字符串或 `Temporal.Instant`（Astro 构建期的
 * `new Date()` 与浏览器里的 `new Date()` 都能直接传）。
 */
export function seasonOf(at: Date | string | Temporal.Instant): Season {
	const instant = at instanceof Temporal.Instant
		? at
		: Temporal.Instant.from(at instanceof Date ? at.toISOString() : at)
	// `month` 是 1~12，直接当下标
	return MONTH_SEASON[instant.toZonedDateTimeISO(seasonCfg.timeZone).month - 1] ?? 'winter'
}

/** 当前季节 */
export function currentSeason(): Season {
	return seasonOf(new Date())
}
