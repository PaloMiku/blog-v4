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

/**
 * 文章级 View Transition 的触发器（Nuxt 侧过渡插件的 Astro 版）。
 *
 * 现状是「有契约、无触发」：`animation.css` 的快照规则、`BlogPanel` /
 * `BlogAside` / `Pagination` 的命名快照、`data-transition-enter` 钩子、
 * `list-transition.ts` 的 `articleTransitioning()` 守卫，全都在等
 * `<html data-article-transition>`，但没有任何代码置过它——再加上
 * `Base.astro` 从没接 `<ClientRouter />`，全站导航一直是整页硬切。
 *
 * 做法：捕获阶段监听 `a[data-transition-key]`（文章卡片、归档行、
 * 上下篇、相关阅读带的都是这个键）的左键普通点击，立旗并把被点的
 * 那张卡标成 `data-article-source`（`article-hero` 快照的旧端）。
 * 新页落定、过渡播完后撤旗——否则 `articleTransitioning()` 永远为真，
 * 列表 FLIP 与入场动画会被一直跳过。
 *
 * 不立旗的情况：修饰键/非左键（用户要新标签页）、`target=_blank`、
 * 站外链接、`prefers-reduced-motion`（此时快照动画本就被 CSS 掐掉，
 * 立旗只会误伤原生入场动画与 FLIP）。
 */
export function bindArticleTransition() {
	const root = document.documentElement
	if (root.dataset.articleTransitionBound)
		return
	root.dataset.articleTransitionBound = '1'

	let cleanupTimer = 0

	function clearFlags() {
		delete root.dataset.articleTransition
		for (const el of document.querySelectorAll('[data-article-source]')) {
			if (el instanceof HTMLElement)
				delete el.dataset.articleSource
		}
	}

	document.addEventListener('click', (event) => {
		if (event.defaultPrevented || event.button !== 0)
			return
		if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
			return
		const anchor = event.target instanceof Element
			? event.target.closest('a[data-transition-key]')
			: null
		if (!(anchor instanceof HTMLAnchorElement) || !anchor.href)
			return
		// 站外链接与新窗口走浏览器原生行为，不立旗。
		if (anchor.target === '_blank' || anchor.origin !== location.origin)
			return
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches)
			return
		if (cleanupTimer) {
			clearTimeout(cleanupTimer)
			cleanupTimer = 0
		}
		root.dataset.articleTransition = ''
		anchor.dataset.articleSource = ''
	}, { capture: true })

	/*
	 * 收尾放在 `astro:page-load`（swap 之后）再延一拍：
	 * 快照动画最长 0.3s（`--motion-duration`），早撤会把跑到一半的
	 * 命名快照掐成无名、晚撤无非多跳过一轮本就不会触发的 FLIP。
	 * 400ms 是盖住 0.3s 的最小余量。
	 */
	document.addEventListener('astro:page-load', () => {
		if (!root.hasAttribute('data-article-transition'))
			return
		if (cleanupTimer)
			clearTimeout(cleanupTimer)
		cleanupTimer = window.setTimeout(() => {
			cleanupTimer = 0
			clearFlags()
		}, 400)
	})
}

/**
 * 跨页保持 `<html>` 上的运行时状态，否则每次切页整站闪一下主题。
 *
 * 机理：ClientRouter 的 `swapRootAttributes` 会删掉 `<html>` 的全部属性
 * 再照新文档重建（只保留 astro 自己的那两个）。而新文档是解析器直接
 * 产出的、没跑过任何脚本：`dark` 类、`data-theme`（运行时按偏好写入）、
 * `data-season`（运行时按访问日期覆盖，构建值可能停在上一季）全都对不上，
 * 于是快照捕获到一半主题被掀掉又盖回来——深色下就是整页闪白一帧。
 *
 * 修法是 `astro:before-swap` 里先把当前值写进 `event.newDocument`，
 * 让重建抄到的是对的值而不是旧值。`data-article-transition` 故意不同步：
 * 它本就该在 swap 时清掉（旧端快照已捕获完毕），`bindArticleTransition`
 * 的 400ms 定时器只是兜底。
 */
export function bindViewStatePersist() {
	const root = document.documentElement
	if (root.dataset.viewStatePersistBound)
		return
	root.dataset.viewStatePersistBound = '1'

	document.addEventListener('astro:before-swap', (event) => {
		const incoming = (event as unknown as { newDocument?: Document }).newDocument?.documentElement
		if (!incoming)
			return
		// classSuffix 为空串，主题只认 `dark` / `light` 两个类（见 Base.astro）。
		incoming.classList.toggle('dark', root.classList.contains('dark'))
		incoming.classList.toggle('light', root.classList.contains('light'))
		if (root.dataset.theme)
			incoming.dataset.theme = root.dataset.theme
		if (root.dataset.season)
			incoming.dataset.season = root.dataset.season
	})
}

/**
 * 卡片边缘弧光的指针跟随。
 *
 * `reusable.css` 的 `::after` 光环圆心读 `--beam-x/y`，这里用 document 级
 * `pointermove` 事件委托统一写——卡片是服务端渲染的静态节点（分页/筛选
 * 靠克隆 `<template>` 重排），逐个绑定的写法会在客户端重排后漏掉新节点。
 *
 * 只在命中卡片时写属性：页面其余区域的指针移动只过一次 `closest`。
 * `dataset.beamReady` 保证 `astro:page-load` 重复触发时不叠加监听器。
 */
const BEAM_SELECTOR = '.card, .widget-card, .gradient-card'

export function bindCardBeam() {
	const root = document.documentElement
	if (root.dataset.beamReady)
		return
	root.dataset.beamReady = '1'

	let queued: PointerEvent | null = null
	let scheduled = false
	let lastCard: HTMLElement | null = null
	let lastX = -1
	let lastY = -1

	/*
	 * pointermove 在高频鼠标下每秒触发上百次，直接在监听器里
	 * `getBoundingClientRect()` + 写属性等于每动一像素强制同步布局一次。
	 * 归档页三十多行全是 `.gradient-card`，鼠标划过会肉眼可见地抖。
	 * 这里只记最新一帧rAF 里统一结算，坐标取整且与上次相同就不写。
	 */
	function flush() {
		scheduled = false
		const event = queued
		queued = null
		if (!event)
			return
		const card = event.target instanceof Element
			? event.target.closest(BEAM_SELECTOR)
			: null
		/*
		 * 归档行不同步：`reusable.css` 里 `.archive .gradient-card::after`
		 * 已经 `display: none`，这里再算一次 rect 只是白付整页重排。
		 */
		if (!(card instanceof HTMLElement) || card.closest('.archive')) {
			lastCard = null
			return
		}
		const rect = card.getBoundingClientRect()
		const x = Math.round(event.clientX - rect.left)
		const y = Math.round(event.clientY - rect.top)
		if (card !== lastCard || x !== lastX || y !== lastY) {
			card.style.setProperty('--beam-x', `${x}px`)
			card.style.setProperty('--beam-y', `${y}px`)
			lastCard = card
			lastX = x
			lastY = y
		}
	}

	document.addEventListener('pointermove', (event) => {
		queued = event
		if (!scheduled) {
			scheduled = true
			requestAnimationFrame(flush)
		}
	}, { passive: true })
}
