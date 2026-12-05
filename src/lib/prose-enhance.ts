/**
 * prose 增强层的客户端行为：代码块复制/换行/折叠、表格换行切换、
 * 段落引用到评论区、行内代码复制兜底、标题锚点、链接浮层。
 * 构建期形状由 src/plugins/prose.ts 产出，本文件只管行为。
 *
 * ═══ 为什么标题锚点只能在这里做 ═══
 * Astro 的 heading id 由它自己的 rehype 阶段生成，在 `plugins/prose.ts`
 * **之后**才写入，构建期有大量标题还没有 id，所以包不出 `<a href="#id">`。
 * 这里在 DOM 就绪后补，与本项目已有的渐进增强（归档排序、下拉、Tab、模态栈）同一套路。
 *
 * 全部走**事件委托**挂在 document 上：prose 标记是构建期生成的，
 * 没有任何框架在客户端接管它们，逐个 addEventListener 会在
 * Astro 的 view-transition 导航后失效。
 */

/* ═══════════════════════ 标题锚点 ═══════════════════════ */

/**
 * 只处理 h1–h4。
 *
 * 锚点合同的深度是 4（与线上产物一致）：
 * **只把 h1–h4 包进锚点 `<a>`**，h5/h6 不包。侧栏三级导航用的正是 `h5`，
 * 一旦一并包上就会多出几十个锚点、几何门禁全红。
 *
 * 只能在客户端做：Astro 的 heading id 由它自己的 rehype 阶段生成，
 * **晚于** `plugins/prose.ts`，构建期包锚点会漏掉运行时还没有 id 的标题。
 */
const HEADINGS = 'h1[id], h2[id], h3[id], h4[id]'

function linkHeadings() {
	for (const h of document.querySelectorAll<HTMLElement>(HEADINGS)) {
		if (h.querySelector(':scope > a'))
			continue
		const id = h.id
		const anchor = document.createElement('a')
		anchor.href = `#${id}`
		anchor.className = 'heading-anchor'
		while (h.firstChild)
			anchor.appendChild(h.firstChild)
		h.appendChild(anchor)
	}
}

/* ═══════════════════════ 代码块 ═══════════════════════ */

async function copyText(text: string) {
	try {
		await navigator.clipboard.writeText(text)
		return true
	}
	catch {
		// 非安全上下文（http 局域网访问）下 clipboard API 不可用，退回 execCommand。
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
		ta.remove()
		return ok
	}
}

/**
 * 短暂替换按钮文字，给出反馈。
 *
 * ⚠️ 必须把原有子节点存下来再还原。`textContent = …` 会**连图标一起抹掉**，
 * 而还原时写回的是当初捕获的 `textContent`（对只含 `<svg>` 的按钮就是空串）——
 * 于是「引用整段到评论区」按钮闪一次字，图标就永久没了。
 * 代码块那几个按钮只有文字节点，不受影响，但同一个函数不能对它们也成立。
 */
function flash(button: HTMLElement, text: string, ms = 1600) {
	if (button.dataset.flashing === '1')
		return
	const original = [...button.childNodes]
	button.dataset.flashing = '1'
	button.textContent = text
	window.setTimeout(() => {
		button.replaceChildren(...original)
		delete button.dataset.flashing
	}, ms)
}

function codeText(pre: HTMLElement) {
	// 用 textContent 而不是 innerText：后者会受 CSS 换行影响。
	return pre.textContent ?? ''
}

function onCodeAction(event: Event) {
	const button = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-cb-action]')
	if (!button)
		return
	const figure = button.closest<HTMLElement>('.z-codeblock')
	if (!figure)
		return
	const pre = figure.querySelector('pre')
	const action = button.dataset.cbAction

	if (action === 'copy' && pre) {
		void copyText(codeText(pre)).then((ok) => {
			flash(button, ok ? '已复制' : '复制失败')
		})
		return
	}

	if (action === 'wrap' && pre) {
		const wrapped = pre.classList.toggle('wrap')
		button.textContent = wrapped ? '横向滚动' : '自动换行'
		return
	}

	if (action === 'collapse') {
		const collapsed = figure.classList.toggle('collapsed')
		button.setAttribute('aria-label', collapsed ? '展开代码块' : '折叠代码块')
		button.querySelector('.toggle-icon')?.classList.toggle('is-collapsed', collapsed)
	}
}

/**
 * 超过阈值的代码块默认折叠。构建期已写好 `collapsed` 的会被开头守卫整块跳过——
 * 那是有意的（三件套约束见 plugins/prose.ts 的 collapsible 注释），这里只兜漏网。
 */
function initCodeCollapse() {
	for (const figure of document.querySelectorAll<HTMLElement>('.z-codeblock.collapsible')) {
		if (figure.classList.contains('collapsed'))
			continue
		figure.classList.add('collapsed')
		const button = figure.querySelector<HTMLElement>('[data-cb-action="collapse"]')
		button?.setAttribute('aria-label', '展开代码块')
		button?.querySelector('.toggle-icon')?.classList.add('is-collapsed')
	}
}

/**
 * 行内代码复制按钮的**兜底**。
 *
 * plugins/prose.ts 现在能在构建期认到 MDX 的 `<code lang="sh" copy={true}>`
 * （getAttr 补了 `attributes` 分支），正常情况下按钮已经在那儿了，这里直接跳过。
 * 保留它是因为构建期那条路依赖 MDX 属性被正确解析，万一某个写法没被认出来
 * （比如以后出现 `<code copy>` 裸属性以外的形态），复制按钮不至于整个消失。
 * 运行时 DOM 里它就是一个普通 <code>，补按钮即可。
 */
function initInlineCodeCopy() {
	for (const code of document.querySelectorAll<HTMLElement>('code[copy]')) {
		const lang = code.getAttribute('lang')
		if (lang)
			code.classList.add(`language-${lang}`)
		// ⚠️ 类名必须在这一步**无条件**补上，不能只在「要新建按钮」时顺手加。
		// 按钮可能已经由构建期 src/plugins/prose.ts 的 buildInlineCode 插好了，
		// 但那一侧调的是 hast 的 addClass，写的是 `properties.class`——
		// 对 MDX JSX 元素（属性在 `attributes` 数组里）**不生效**，
		// 于是「按钮在、类名不在」，运行时的守卫又因为按钮已存在而整段跳过。
		// 两边各做一半，正好谁都没补上类名。
		code.classList.add('copyable')
		if (code.querySelector(':scope > .copy-button'))
			continue
		const button = document.createElement('button')
		button.type = 'button'
		button.className = 'copy-button'
		button.setAttribute('aria-label', '复制')
		button.setAttribute('data-code-copy', '')
		button.textContent = '⧉'
		code.appendChild(button)
	}
}

function onInlineCodeCopy(event: Event) {
	const button = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-code-copy]')
	if (!button)
		return
	const code = button.closest('code')
	if (!code)
		return
	// 去掉按钮自身的文字，只复制用户看到的那段代码。
	const clone = code.cloneNode(true) as HTMLElement
	clone.querySelector('.copy-button')?.remove()
	clone.querySelector('.inline-code-check')?.remove()
	void copyText((clone.textContent ?? '').trim()).then((ok) => {
		flash(button, ok ? '已复制' : '复制失败')
		const icon = button.querySelector('.inline-code-icon')
		if (icon && ok) {
			icon.classList.add('is-copied')
			window.setTimeout(() => icon.classList.remove('is-copied'), 1600)
		}
	})
}

/* ═══════════════════════ 表格换行切换 ═══════════════════════ */

/**
 * 切换横向滚动 / 自动换行。
 *
 * 文案与图标都要换（两段文字 + 两个图标一起翻），
 * 所以只改 `.md-table-toggle-text`，整体 `textContent` 会被图标节点冲掉。
 * 图标的显隐由 `.md-table-toggle-box` 上的 `md-table-scroll` 交给 CSS，
 * 这里同步一下这个状态类即可。
 */
function onTableToggle(event: Event) {
	const button = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-md-table-action="toggle"]')
	if (!button)
		return
	const box = button.closest<HTMLElement>('.md-table-toggle-box')
	const figure = button.closest<HTMLElement>('.md-table')
	const table = figure?.querySelector('table')
	if (!table)
		return
	const nowScroll = table.classList.toggle('scroll')
	box?.classList.toggle('md-table-scroll', nowScroll)
	const label = button.querySelector<HTMLElement>('.md-table-toggle-text')
	if (label)
		label.textContent = nowScroll ? '自动换行' : '横向滚动'
}

/* ═══════════════════════ 链接浮层 ═══════════════════════ */

/**
 * 外链显示域名、内链显示解码后的 href——文案由 plugins/prose.ts 在构建期
 * 算好写进 `data-tip`，这里只做显隐。
 *
 * ⚠️ 不引入 tooltip 第三方库，浮层用 `.tippy-box` / `.tippy-content` 类名复刻
 * 以复用 main.css 既有样式。定位策略：`position: absolute` +
 * 实测偏移，而不是 fixed + 视口翻转。代价是链接贴着视口上沿时浮层会被裁掉
 * 一角——Comment.astro 的浮层也是同样的取舍。
 *
 * ═══ 为什么这 4 处浮层没有抽成共享模块（2026-10-08 复核，别再试一次）═══
 * `partial/Dropdown.astro`、`post/Comment.astro`、`content/FeedCard.astro`
 * 也都用 `.tippy-box` + `.tippy-content`，看着像同一套东西抄了 4 遍，
 * 但逐个读过之后它们的**定位坐标系、宿主元素、markup 形状全都不同**，
 * 抽 `showTip`/`hideTip` 只会得到一个四维配置对象，不是去重：
 *
 *   Dropdown   纯 CSS 定位（`position:absolute; top:100%; left:0`），**没有任何 JS 定位**；
 *              面板留在组件内，不传送到 body。
 *   Comment    JS 定位，但坐标系是 **section 局部**（`rect.bottom - sectionRect.top`），
 *              不传送到 body。
 *   FeedCard   `position: fixed` + 视口上沿翻转 + 左右夹边，且**开时传送到 body、
 *              关时搬回 wrapper**；另外它**没有 `.tippy-content` 这层壳**。
 *   本文件     运行时 `createElement` + `position:absolute` + **页面绝对坐标**
 *              （`scrollX/scrollY`）+ 挂 body + 单例重挂。
 *
 * 真正共享的只有类名与 `hidden` 开关那几行，抽象收益为负。
 * 另：这里的 `data-placement="top"` 与 `plugins/prose.ts` buildTable 里那个一样，
 * 是沿自旧实现的**死属性**——全仓库没有任何 `[data-placement]` 的 CSS 规则
 * （实测 grep 只有这两处赋值、零处消费），改它不影响渲染，故保持原样。
 */
let linkTip: HTMLElement | null = null

function ensureLinkTip() {
	if (!linkTip) {
		linkTip = document.createElement('span')
		linkTip.className = 'tippy-box z-link-tip'
		linkTip.setAttribute('data-placement', 'top')
		linkTip.hidden = true
		const content = document.createElement('span')
		content.className = 'tippy-content'
		linkTip.appendChild(content)
	}
	// 挂 body：absolute 的参照物是初始包含块，偏移量好算，也不会被
	// .z-codeblock 的 `contain: paint` 之类的祖先裁掉。
	//
	// ⚠️ 每次都确认一遍是否还挂在文档里：Astro 的 view-transition 导航会换掉
	// body 的子节点，脚本挂上去的浮层会被一起丢掉（`astro:before-swap` 时
	// 只能把它藏起来，救不回来）。这里补挂一次即可，元素本身复用。
	if (!linkTip.isConnected)
		document.body.appendChild(linkTip)
	return linkTip
}

/**
 * 浮层宿主判定：链接浮层与 `<Tip>` 的说明共用同一个 `.tippy-box`。
 *
 * 两者的差异只有一处——Tip 需要能被键盘用户触发，所以额外监听
 * `focusin`/`focusout`。文案来源有两个：Tip 由 `<Tip tip="…">` 输出
 * `data-tip-text`，外链由 `plugins/prose.ts` 在构建期写入 `data-tip`。
 */
const TIP_HOST_SELECTOR = 'a.z-link[data-tip], .tip[data-tip-text]'

/** 取浮层文案。Tip 用 `data-tip-text`，链接用 `data-tip`，两者都退回空串。 */
function tipTextOf(host: HTMLElement): string {
	return host.dataset.tipText || host.dataset.tip || ''
}

function showLinkTip(host: HTMLElement) {
	const text = tipTextOf(host)
	if (!text)
		return
	const box = ensureLinkTip()
	const content = box.firstElementChild as HTMLElement
	if (content.textContent !== text)
		content.textContent = text
	box.hidden = false
	// offsetWidth 要在 hidden 解除之后才量得到，故先置可见再定位。
	//
	// 横向夹边：贴在正文最左侧/最右侧的 Tip，居中对齐会让浮层被视口裁掉半截。
	// 夹在 8px 边距内，代价是极端位置上的箭头不再正对文字——比整块看不见好。
	const rect = host.getBoundingClientRect()
	const left = Math.min(
		Math.max(rect.left + window.scrollX + rect.width / 2 - box.offsetWidth / 2, window.scrollX + 8),
		window.scrollX + document.documentElement.clientWidth - box.offsetWidth - 8,
	)
	box.style.top = `${rect.top + window.scrollY - box.offsetHeight - 6}px`
	box.style.left = `${left}px`
}

function hideLinkTip() {
	if (linkTip)
		linkTip.hidden = true
}

/** 全站事件委托：prose 标记是构建期生成的，view-transition 导航后要继续有效。 */
function onLinkPointerOver(event: Event) {
	const host = (event.target as HTMLElement | null)?.closest<HTMLElement>(TIP_HOST_SELECTOR)
	if (host)
		showLinkTip(host)
	else
		hideLinkTip()
}

function onLinkPointerOut(event: Event) {
	const host = (event.target as HTMLElement | null)?.closest<HTMLElement>(TIP_HOST_SELECTOR)
	// 在同一个宿主内部移动（文字 ↔ 域名图标）不算离开
	const related = (event as PointerEvent).relatedTarget
	if (host && related instanceof Node && host.contains(related))
		return
	hideLinkTip()
}

/** 键盘焦点进入可悬浮元素时显示说明（与 hover 同一条路径）。 */
function onFocusIn(event: Event) {
	const host = (event.target as HTMLElement | null)?.closest<HTMLElement>(TIP_HOST_SELECTOR)
	if (host)
		showLinkTip(host)
	else
		hideLinkTip()
}

/* ═══════════════════════ 划选菜单：复制 / 引用到评论区 ═══════════════════════ */

/**
 * 划选正文后浮出的操作菜单（2026-12-03 取代原来的「段落右侧悬浮按钮」）。
 *
 * ## 为什么换掉段落按钮
 *
 * 旧实现给每个 `.prose-paragraph` 注入一颗 hover 才显现的按钮，点击后**整段**进评论区。
 * 问题有三个：只有桌面指针设备能用（触屏完全看不到）、只能引整段（想引半句没办法）、
 * 每段都藏一颗按钮（34 段 × 1 颗，正文右侧因此长期留 1.8em 的空白）。
 * 划选菜单把入口收进浏览器原生的「选中文字」这个动作里，三个问题一起消失。
 *
 * ## 为什么用 mouseup / selectionchange 而不是 mouseup 一处
 *
 * 桌面端按住鼠标拖完松手会触发 `mouseup`；移动端与键盘用户（Shift+方向键）
 * 都不会有 `mouseup`，只能靠 `selectionchange`。两处都挂，靠 `show()` 幂等去重。
 *
 * ⚠️ **不拦截原生右键菜单，也不拦截原生复制**：菜单是额外入口，不是替换。
 * 拖蓝之后按 Ctrl+C 仍然照常工作，这是用户最熟的路径，不能因为有菜单就夺走。
 */
const SELECTION_MENU = 'selection-menu'

/** 菜单动作：复制所选文本 / 引用所选文本到评论区 */
type SelectionAction = 'copy' | 'quote'

interface MenuAction {
	action: SelectionAction
	icon: string
	label: string
}

/**
 * 图标名写在这里是安全的：图标走**内联路径**（见 `MENU_ICONS`），不依赖按页隔离的 sprite。
 * 名字必须真实存在于 `@iconify-json/tabler`，由 `scripts/check-prose-layer.mjs` 校验。
 */
const MENU_ACTIONS: MenuAction[] = [
	{ action: 'copy', icon: 'tabler:copy', label: '复制' },
	{ action: 'quote', icon: 'tabler:message-circle-2', label: '引用' },
]

let menuEl: HTMLElement | null = null
/** 菜单对应的选区文本。`mousedown` 在菜单上时选区会先被清掉，所以要提前存一份。 */
let menuSelection = ''

/**
 * 菜单图标：内联路径，**不查 sprite**。
 *
 * sprite（`symbol#ai:*`）是按页隔离的，只含本页渲染过的图标；
 * 菜单在客户端才创建，构建期没有对应节点，硬写 `#ai:tabler:copy`
 * 会在没渲染过该图标的页面上画出**空白**且不报错（`prose-enhance.ts`
 * 旧注释记的正是这个坑）。
 *
 * 代价是图标数据复制自 `@iconify-json/tabler`（MIT），因此必须与源包逐字一致——
 * `scripts/check-prose-layer.mjs` 会拿这份常量与包内数据比对，漂移即红。
 */
const MENU_ICONS: Record<string, string> = {
	'copy': '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M7 9.667A2.667 2.667 0 0 1 9.667 7h8.666A2.667 2.667 0 0 1 21 9.667v8.666A2.667 2.667 0 0 1 18.333 21H9.667A2.667 2.667 0 0 1 7 18.333z"/><path d="M4.012 16.737A2 2 0 0 1 3 15V5c0-1.1.9-2 2-2h10c.75 0 1.158.385 1.5 1"/></g>',
	'message-circle-2': '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m3 20l1.3-3.9A9 8 0 1 1 7.7 19z"/>',
}

function menuIcon(name: string) {
	const body = MENU_ICONS[name.replace('tabler:', '')]
	if (!body)
		return ''
	return `<svg class="selection-menu-icon" width="1em" height="1em" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`
}

/**
 * 正文容器。只在它内部划选才弹菜单——页头标题、侧栏、评论区都不该触发。
 * `.article` 是正文的唯一入口（见 `styles/article.css` 的注释）。
 */
function articleRoot(): HTMLElement | null {
	return document.querySelector<HTMLElement>('article.article')
}

/** 选区是否落在正文里，且不是空的/纯空白 */
function selectionInArticle(selection: Selection | null): boolean {
	if (!selection || selection.isCollapsed || selection.rangeCount === 0)
		return false
	const text = selection.toString().trim()
	if (!text)
		return false
	const root = articleRoot()
	if (!root)
		return false
	const range = selection.getRangeAt(0)
	const container = range.commonAncestorContainer
	const node = container.nodeType === Node.TEXT_NODE ? container.parentElement : container as HTMLElement
	if (!node || !root.contains(node))
		return false
	// 区级元素（代码块、表格）里的整块选中不算——那是「复制代码」的活，
	// 菜单在这里只会挡住用户想点的原生行为。
	return !node.closest('pre, figure.z-codeblock, .md-table')
}

function ensureMenu(): HTMLElement {
	if (menuEl)
		return menuEl
	const el = document.createElement('div')
	el.className = SELECTION_MENU
	el.setAttribute('role', 'toolbar')
	el.setAttribute('aria-label', '划选操作')
	el.hidden = true
	for (const { action, icon, label } of MENU_ACTIONS) {
		const btn = document.createElement('button')
		btn.type = 'button'
		btn.dataset.selectionAction = action
		// 窄屏只留图标，文字被 CSS 隐藏，因此可达名必须挂在按钮上
		btn.setAttribute('aria-label', label === '复制' ? '复制所选内容' : '引用所选内容到评论区')
		btn.title = label
		btn.innerHTML = `${menuIcon(icon)}<span>${label}</span>`
		el.appendChild(btn)
	}
	// 菜单内的 mousedown 必须阻止默认行为：否则点击按钮前浏览器先清空选区，
	// 按钮虽然还能读到提前存下的 text，但页面上的高亮会闪一下消失。
	el.addEventListener('mousedown', e => e.preventDefault())
	document.body.appendChild(el)
	menuEl = el
	return el
}

/**
 * 收起菜单。
 *
 * 直接 `hidden = true` 会让动画来不及播放，所以分两步：先挂退出类，
 * 等动画结束再真正隐藏。用 `animationend` 而不是 `setTimeout`，
 * 时长由 CSS（含 `prefers-reduced-motion` 的置零）决定，JS 里不复制一份时间常量。
 *
 * ⚠️ 必须能被打断：划选新的文本时 `hide` 与 `show` 会接连发生，
 * 若退出动画还没跑完就隐藏，新菜单会闪一下不见。`cancelHide` 负责这件事。
 */
let hideTimer: number | undefined

/**
 * 退出动画的实际时长（毫秒）。以 CSS 的计算值为准，不在这里复制一份常量：
 * `prefers-reduced-motion` 下 `animation.css` 会把 `.selection-menu` 的动画整个关掉，
 * 此时应立刻隐藏，而不是干等一个不会发生的动画。
 */
function exitDuration(menu: HTMLElement) {
	const { animationDuration, animationName } = getComputedStyle(menu)
	if (!animationName || animationName === 'none')
		return 0
	const first = animationDuration.split(',')[0]?.trim() ?? ''
	const ms = first.endsWith('ms') ? Number.parseFloat(first) : Number.parseFloat(first) * 1000
	return Number.isFinite(ms) ? ms : 0
}

function cancelHide(menu: HTMLElement) {
	if (hideTimer !== undefined) {
		clearTimeout(hideTimer)
		hideTimer = undefined
	}
	menu.classList.remove('is-leaving')
}

function hideSelectionMenu() {
	const menu = menuEl
	if (!menu || menu.hidden || menu.classList.contains('is-leaving'))
		return
	/*
	 * ⚠️ 必须先摘掉 `is-entering`。
	 *
	 * `&[data-anchor='top'].is-entering` 的特异性是 (0,3,0)，而 `&.is-leaving` 只有
	 * (0,1,0)——两个类同时在身上时，**入场动画会压过退出动画**，菜单不是缩回去
	 * 而是直接消失（`hidden` 一挂就没了）。实测只在动画进行中点击才会撞上，
	 * 但那时正是用户最常操作的时刻。
	 */
	menu.classList.remove('is-entering')
	menu.classList.add('is-leaving')
	const wait = exitDuration(menu)
	if (!wait) {
		menu.hidden = true
		menu.classList.remove('is-leaving')
		menu.style.removeProperty('left')
		menu.style.removeProperty('top')
		return
	}
	// 用定时器而不是 `animationend`：用户可能在动画中途就选中了新文本，
	// 那次 animationend 会被取消，菜单就永远停在不该在的位置上。
	hideTimer = window.setTimeout(() => {
		menu.hidden = true
		menu.classList.remove('is-leaving')
		menu.style.removeProperty('left')
		menu.style.removeProperty('top')
		hideTimer = undefined
	}, wait)
}

/**
 * 把菜单放到选区上方居中；上方放不下就翻到下方。
 *
 * 用 `getBoundingClientRect` 而不是 `getClientRects()[0]`：跨行选区会返回多个矩形，
 * 取第一个会把菜单钉在第一行的左上角，看起来像飘在别处。
 *
 * 同时把**入场方向**写进 `data-anchor`：菜单在选区上方时从下往上淡入，
 * 在下方时从上往下淡入——动画方向始终指向选区，读起来才像「从选区长出来的」。
 */
function positionMenu(menu: HTMLElement, range: Range) {
	const rect = range.getBoundingClientRect()
	const margin = 8
	// 先记下入场前的可见状态：后面的 `hidden = false` 会把它改掉
	const wasVisible = isMenuSettled(menu)
	menu.hidden = false
	cancelHide(menu)
	menu.style.removeProperty('left')
	menu.style.removeProperty('top')
	const box = menu.getBoundingClientRect()
	let left = rect.left + rect.width / 2 - box.width / 2
	left = Math.max(margin, Math.min(left, innerWidth - box.width - margin))
	let top = rect.top - box.height - margin
	// 上方放得下就放上方（锚在下沿），否则翻到下方（锚在上沿）
	const placement = top < margin ? 'bottom' : 'top'
	if (placement === 'bottom')
		top = rect.bottom + margin
	menu.dataset.anchor = placement
	menu.style.left = `${Math.round(left)}px`
	menu.style.top = `${Math.round(top + scrollY)}px`

	// 只有「刚出现」才重播入场；已经可见时拖动选区只跟位置，不闪。
	if (!wasVisible) {
		menu.classList.remove('is-entering')
		// 读一次布局强制重排，否则同一个类名在连续的 show 里不会重启动画
		void menu.offsetWidth
		menu.classList.add('is-entering')
		// 动画结束后摘掉类：`animation-fill-mode: both` 会让元素停在最后一帧，
		// 类若一直留着，退出动画（用的是另一条 animation 简写）会被它压过。
		menu.addEventListener('animationend', () => {
			menu.classList.remove('is-entering')
		}, { once: true })
	}
}

/**
 * 菜单此刻是否已经可见且就位。
 *
 * 划选过程中 `selectionchange` 会连续触发很多次，每次都重放入场动画会让菜单
 * 不停「跳」。只有从「不可见 / 正在退出」转为可见时才播入场；
 * 已经可见时只更新位置（位置本身用 `left`/`top` 的变化自然过渡）。
 */
function isMenuSettled(menu: HTMLElement) {
	return !menu.hidden && !menu.classList.contains('is-leaving')
}

function showSelectionMenu() {
	const selection = window.getSelection()
	if (!selectionInArticle(selection)) {
		hideSelectionMenu()
		return
	}
	const text = selection!.toString().trim()
	const menu = ensureMenu()
	menuSelection = text
	positionMenu(menu, selection!.getRangeAt(0))
}

async function runSelectionAction(action: SelectionAction, button: HTMLElement) {
	const text = menuSelection
	hideSelectionMenu()
	window.getSelection()?.removeAllRanges()
	if (!text)
		return
	if (action === 'copy') {
		// 复制成功与否如实回报：非安全上下文下 copyText 会退回 execCommand。
		flash(button, (await copyText(text)) ? '已复制' : '复制失败', 1200)
		return
	}
	const inserted = await insertQuote(text)
	flash(button, inserted ? '已插入' : '已复制', 1200)
}

function onSelectionMenuClick(event: Event) {
	const button = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-selection-action]')
	if (!button)
		return
	const action = button.dataset.selectionAction as SelectionAction | undefined
	if (!action)
		return
	void runSelectionAction(action, button)
}

/**
 * 划选状态机：**拖选过程中不弹菜单，松手后才弹**。
 *
 * ## 为什么不能只靠 `selectionchange`
 *
 * `selectionchange` 在拖选的**每一帧**都会触发。早先在这里直接 `showSelectionMenu()`，
 * 于是按住鼠标拖过一段文字的过程中菜单就一路跟着出现了——它还会 steal 掉一截视线，
 * 看着像划到哪弹到哪。正确的手感是：拖的时候只有系统的高亮，松手才浮出菜单。
 *
 * ## 三种输入各自的「结束」信号
 *
 * | 输入 | 结束信号 |
 * | --- | --- |
 * | 鼠标拖选 | `mouseup` |
 * | 触屏拖选 | `touchend`（移动端不一定补发 `mouseup`） |
 * | 键盘 Shift+方向键 | 没有结束事件，只能靠 `selectionchange` 后**停顿**判断 |
 *
 * 前两者是即时信号，走 `onSelectionEnd`；键盘靠 `scheduleKeyboardShow` 的短延时，
 * 每来一次新的 `selectionchange` 就重置计时器，连续按方向键时不会中途闪烁。
 */

/** 拖选是否进行中。`mousedown` 置真，`mouseup` 置假。 */
let dragging = false

/** 键盘划选的落定延时：按键连发间隔约 30–50ms，120ms 足以区分「还在按」和「停了」。 */
const KEYBOARD_SETTLE_MS = 120
let keyboardTimer: number | undefined

function cancelKeyboardShow() {
	if (keyboardTimer !== undefined) {
		clearTimeout(keyboardTimer)
		keyboardTimer = undefined
	}
}

/** 等选区落定再读，避免读到半截 */
function onSelectionEnd(event: Event) {
	// 菜单自身的点击不算新的划选
	if ((event.target as HTMLElement | null)?.closest?.(`.${SELECTION_MENU}`))
		return
	dragging = false
	cancelKeyboardShow()
	// 等浏览器把选区落定再读
	setTimeout(showSelectionMenu, 0)
}

function onSelectionChange() {
	const selection = window.getSelection()
	if (!selection || selection.isCollapsed) {
		cancelKeyboardShow()
		hideSelectionMenu()
		return
	}
	// 拖选进行中：只保证菜单不提前出现，等 mouseup/touchend 再说
	if (dragging) {
		hideSelectionMenu()
		return
	}
	// 非拖选（键盘 Shift+方向键、或浏览器自己改的选区）：停稳后再弹
	cancelKeyboardShow()
	keyboardTimer = window.setTimeout(() => {
		keyboardTimer = undefined
		showSelectionMenu()
	}, KEYBOARD_SETTLE_MS)
}

/**
 * 按下鼠标 / 手指：进入拖选态，先收起菜单。
 *
 * ⚠️ **必须排除菜单自身**。这条监听挂在 `document` 上，用户点「引用」按钮时
 * 它同样会触发；不排除的话顺序是这样：
 *
 *   1. `mousedown` 落在按钮上 → `dragging = true` + `hideSelectionMenu()`
 *   2. 按钮当场被 `hidden`（`hideSelectionMenu` 里做的事），
 *      它从渲染树里消失，**`mouseup` 与随后的 `click` 都落不到它身上**
 *   3. 于是「引用」永远没反应，连菜单都没了
 *
 * 症状就是「点了引用毫无动静」——而且只在真机上手点才复现，
 * 脚本里直接对按钮派发 click 不会经过这条 mousedown，测不出来。
 *
 * 判据与 `onSelectionEnd` 用同一个 `.closest()` 写法，两处必须一起维护。
 */
function onDragStart(event: Event) {
	if ((event.target as HTMLElement | null)?.closest?.(`.${SELECTION_MENU}`))
		return
	dragging = true
	cancelKeyboardShow()
	hideSelectionMenu()
}

function initSelectionMenu() {
	// 只在有正文的页面启用（首页、归档页没有 article.article）
	if (!articleRoot())
		return
	document.addEventListener('mousedown', onDragStart)
	document.addEventListener('touchstart', onDragStart, { passive: true })
	document.addEventListener('mouseup', onSelectionEnd)
	document.addEventListener('touchend', onSelectionEnd, { passive: true })
	document.addEventListener('selectionchange', onSelectionChange)
	window.addEventListener('scroll', hideSelectionMenu, { passive: true })
	window.addEventListener('resize', hideSelectionMenu)
	document.addEventListener('astro:before-swap', hideSelectionMenu)
	// Esc 收起菜单；同时把隐藏的菜单从 Tab 序里移开（hidden 已经做到，这里只兜底焦点）
	document.addEventListener('keydown', (e) => {
		if (e.key === 'Escape')
			hideSelectionMenu()
	})
}

/**
 * 把所选文本写进 Twikoo 的输入框。以下口径是既有交互的合同，逐条对齐（勿改）：
 *
 *   - 引用格式：`> ` + 折叠空白后的正文 + `\n\n`
 *   - 输入框按 textarea → .el-textarea__inner → contenteditable 的顺序找
 *   - 最多等 6s、每 120ms 探一次
 *   - 已有内容则空两行追加，派发 input + change 并聚焦
 *   - 先滚到 #twikoo；6s 还没出现输入框就退回剪贴板
 *
 * ⚠️ 返回值必须**如实反映**有没有插进去——绝不能在没写任何东西时闪「已插入」。
 * 成功时闪「已插入」，退回剪贴板时另给一句不同的提示。
 */

/** 输入框选择器：按评论编辑器各种形态的回退查找顺序，顺序不能改。 */
const COMMENT_INPUT_SELECTORS = [
	'textarea',
	'.el-textarea__inner',
	'[contenteditable="plaintext-only"]',
	'[contenteditable="true"]',
]

function getCommentInput() {
	const root = document.querySelector('#twikoo')
	if (!root)
		return null
	for (const selector of COMMENT_INPUT_SELECTORS) {
		const target = root.querySelector(selector)
		if (target instanceof HTMLTextAreaElement)
			return target
		if (target instanceof HTMLElement && target.isContentEditable)
			return target
	}
	return null
}

function setInputContent(target: HTMLTextAreaElement | HTMLElement, value: string) {
	if (target instanceof HTMLTextAreaElement)
		target.value = target.value.trim() ? `${target.value.trim()}\n\n${value.trim()}` : value
	else
		target.textContent = target.textContent?.trim() ? `${target.textContent.trim()}\n\n${value.trim()}` : value
	target.dispatchEvent(new Event('input', { bubbles: true }))
	target.dispatchEvent(new Event('change', { bubbles: true }))
	target.focus()
}

/** 等待输入框出现：最多 6s、每 120ms 探一次（慢网络下 Twikoo 加载不完是常态）。 */
async function waitCommentInput(timeout = 6000, step = 120) {
	const start = Date.now()
	while (Date.now() - start < timeout) {
		const target = getCommentInput()
		if (target)
			return target
		await new Promise(resolve => setTimeout(resolve, step))
	}
	return null
}

async function insertQuote(text: string) {
	const normalized = text.replace(/\s+/g, ' ').trim()
	if (!normalized)
		return false
	const quoteText = `> ${normalized}\n\n`

	document.querySelector('#twikoo')?.scrollIntoView({ behavior: 'smooth', block: 'start' })

	const input = await waitCommentInput()
	if (input) {
		setInputContent(input, quoteText)
		return true
	}

	// 输入框 6s 内没出现（Twikoo 还没加载完 / 换了个编辑器）：
	// 退回剪贴板，让用户自己粘。
	//
	// ⚠️ copyText 的结果要如实回传，好让提示能区分「插进去了」和
	// 「只进了剪贴板」。两处都不谎称「已插入」。
	return copyText(quoteText)
}

/* ═══════════════════════ 装配 ═══════════════════════ */

let wired = false

function init() {
	linkHeadings()
	initCodeCollapse()
	initSelectionMenu()
	initInlineCodeCopy()
}

export function initProseEnhance() {
	init()
	if (wired)
		return
	wired = true
	document.addEventListener('click', onCodeAction)
	document.addEventListener('click', onInlineCodeCopy)
	document.addEventListener('click', onTableToggle)
	document.addEventListener('click', onSelectionMenuClick)
	document.addEventListener('pointerover', onLinkPointerOver)
	document.addEventListener('pointerout', onLinkPointerOut)
	/*
	 * 键盘可达性：Tip 是 `tabindex="0"` 的 span，只用指针事件的话
	 * 键盘用户在它上面永远看不到说明。`focusin`/`focusout` 冒泡，
	 * 在 document 上委托一次即可，与 pointer 那两条走同一个显隐函数。
	 */
	document.addEventListener('focusin', onFocusIn)
	document.addEventListener('focusout', hideLinkTip)
	// tippy 不会追着滚动走，这里直接收起；同理切页前也别留着上一页的浮层。
	document.addEventListener('scroll', hideLinkTip, { passive: true, capture: true })
	document.addEventListener('astro:before-swap', hideLinkTip)
	// Astro 的客户端导航（view transition）不会整页重载，重新跑一遍。
	document.addEventListener('astro:page-load', init)
}

if (document.readyState === 'loading')
	document.addEventListener('DOMContentLoaded', initProseEnhance)
else
	initProseEnhance()
