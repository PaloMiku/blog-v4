/**
 * NuxtTime 的相对时间格式化，抽出来供构建期调用。
 *
 * 抽成纯函数供构建期使用：`BlogStats.astro` 的相对时间要经只接受字符串的 DlGroup，
 * 构建期算好后直接传入，避免首屏先闪错误文案、再靠客户端脚本改写。
 *
 * 单位阶梯阈值取上一级单位的进位基数：60 秒 → 60 分 → 24 时 → 30 天 → 12 月。
 *
 * ⚠️ locale 必须用 `blogConfig.language`，不能留 undefined——后者会落在构建机
 * 运行时默认值上，使 CI（en-US）与中文机器构建出不同措辞，且离线门禁看不见。
 */
import blogConfig from '../config/blog'

/** 取第一个 `|值| < 阈值` 的单位；阈值本身是上一级单位的进位基数。 */
const RELATIVE_UNITS = [
	{ unit: 'second', seconds: 1, threshold: 60 },
	{ unit: 'minute', seconds: 60, threshold: 60 },
	{ unit: 'hour', seconds: 3600, threshold: 24 },
	{ unit: 'day', seconds: 86400, threshold: 30 },
	{ unit: 'month', seconds: 2592e3, threshold: 12 },
	{ unit: 'year', seconds: 31536e3, threshold: Infinity },
] as const

export function formatRelative(instant: string | number | Date, now = Date.now()): string {
	const ms = instant instanceof Date ? instant.getTime() : new Date(instant).getTime()
	if (Number.isNaN(ms))
		return 'Invalid Date'
	const diffInSeconds = (ms - now) / 1e3
	const { unit, seconds } = RELATIVE_UNITS.find(({ seconds: s, threshold }) => Math.abs(diffInSeconds / s) < threshold)
		?? RELATIVE_UNITS[RELATIVE_UNITS.length - 1]
	return new Intl.RelativeTimeFormat(blogConfig.language, { numeric: 'auto' }).format(Math.round(diffInSeconds / seconds), unit)
}
