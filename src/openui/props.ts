/**
 * 渲染层的取値助手。
 *
 * spec 在构建期已经过 `compile.ts` 校验，但组件仍然只按「值可能是任何东西」
 * 来读：序列化边界（JSON 属性）与将来的手工 spec 都不保证类型。所有取值
 * 都有兜底，组件里不出现 `as`。
 */
import type { UiChild, UiNode, UiRecord } from './types'
import { isUiNode } from './types'

export function readString(value: unknown, fallback = ''): string {
	if (typeof value === 'string')
		return value
	if (typeof value === 'number' || typeof value === 'boolean')
		return String(value)
	return fallback
}

export function readNumber(value: unknown, fallback = 0): number {
	const n = typeof value === 'number' ? value : Number(value)
	return Number.isFinite(n) ? n : fallback
}

export function readBoolean(value: unknown): boolean {
	return value === true || value === 'true'
}

export function readRecords(value: unknown): UiRecord[] {
	if (!Array.isArray(value))
		return []
	return value.filter((item): item is UiRecord => typeof item === 'object' && item !== null && !Array.isArray(item) && !isUiNode(item))
}

export function readStrings(value: unknown): string[] {
	if (!Array.isArray(value))
		return typeof value === 'string' ? [value] : []
	return value.map(item => readString(item))
}

export function readChildren(value: unknown): UiChild[] {
	if (!Array.isArray(value))
		return []
	return value.filter((item): item is UiChild => typeof item === 'string' || isUiNode(item))
}

export function readNode(value: unknown): UiNode | null {
	return isUiNode(value) ? value : null
}

export function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value))
}

/**
 * 只允许 http(s)、mailto、站内绝对路径（单个 `/`）与锚点。
 * `//host` 是协议相对 URL，会跳到站外，必须当作外链而不是站内路径。
 */
export function safeHref(value: string): string | null {
	const href = value.trim()
	if (!href)
		return null
	if (/^https?:\/\//i.test(href) || /^mailto:/i.test(href))
		return href
	if (href.startsWith('#') || (href.startsWith('/') && !href.startsWith('//')))
		return href
	return null
}

export function isExternal(href: string): boolean {
	return /^https?:\/\//i.test(href)
}
