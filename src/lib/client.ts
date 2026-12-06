/**
 * 客户端安全的工具集。
 *
 * ## 为什么不能直接用 `lib/shared.ts`
 *
 * 该桶 re-export 的 `shared/time.ts` 顶层引入整个 blog 配置、`shared/link.ts` 依赖
 * `parse-domain`，两者都会把非纯依赖拖进客户端 chunk 且摇不掉。
 * 因此会进浏览器 bundle 的代码只能从本文件取，或就地内联。
 *
 * - `<script>`（打包到客户端）→ 用本文件
 * - Astro frontmatter（只构建期跑）→ 用 `lib/shared.ts`，无此顾虑
 *
 * 下面给出自包含的域名处理实现，避免把整条 parse-domain 链带进客户端。
 */

const ESCAPE_MAP: Record<string, string> = {
	'&': '&amp;',
	'<': '&lt;',
	'>': '&gt;',
	'"': '&quot;',
	'\'': '&#39;',
}

/** 与 `shared/utils/str.ts` 的 `escape` 同语义，但零依赖 */
export function escapeHtml(str: string): string {
	return String(str).replace(/[&<>"']/g, c => ESCAPE_MAP[c] ?? c)
}

export function escapeRegExp(str: string): string {
	return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** 与 `shared/utils/link.ts` 同名函数等价（无自动导入依赖） */
export function safelyDecodeUriComponent(str: string): string {
	try {
		return decodeURIComponent(str)
	}
	catch {
		return str
	}
}

/**
 * 在文本中高亮关键词。
 * 与 `shared/utils/str.ts` 的 `highlightHtml` 输出一致，但只依赖本文件的
 * `escape` / `escapeRegExp`（原实现用 `es-toolkit/string`，会把该包拉进客户端）。
 */
export function highlightHtml(
	text: string,
	words?: string | string[] | null,
	className = 'highlight',
): string {
	if (!words)
		return escapeHtml(text)

	const list = Array.isArray(words) ? words : [words]
	const filtered = list.filter(Boolean).map(w => w.trim()).sort((a, b) => b.length - a.length)
	if (!filtered.length)
		return escapeHtml(text)

	const re = new RegExp(`(${filtered.map(escapeRegExp).join('|')})`, 'gi')
	const lower = new Set(filtered.map(w => w.toLowerCase()))
	return text
		.split(re)
		.map(part => (
			lower.has(part.toLowerCase())
				? `<span class="${className}">${escapeHtml(part)}</span>`
				: escapeHtml(part)
		))
		.join('')
}

export async function copyText(text: string) {
	try {
		await navigator.clipboard.writeText(text)
		return true
	}
	catch {
		// 非安全上下文（http 局域网访问）下 clipboard API 不可用，退回 execCommand。
		const focused = document.activeElement
		const ta = document.createElement('textarea')
		ta.value = text
		ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none'
		document.body.appendChild(ta)
		ta.select()
		let ok = false
		try {
			ok = document.execCommand('copy')
		}
		catch {
			ok = false
		}
		finally {
			ta.remove()
			if (focused instanceof HTMLElement)
				focused.focus({ preventScroll: true })
		}
		return ok
	}
}
