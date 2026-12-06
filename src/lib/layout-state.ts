/**
 * 站点外壳的布局状态（Astro 版），对应 Nuxt 侧的 `app/stores/layout.ts`。
 *
 * ## 为什么需要它
 * `useLayoutStore` 是 Pinia store，Nuxt 侧靠它把「左侧栏 / 右侧栏 / 搜索 / 灯箱」
 * 四个抽屉的开关状态共享给 `BlogSidebar`、`BlogAside`、`BlogPanel`、`Mask` 四个组件。
 * Astro 没有响应式运行时，但这四个组件必须在客户端保持一致状态
 * （例如 Panel 点开右侧栏 → Aside 要加 `.show` → Mask 要显示），
 * 所以这里提供一个零依赖的发布订阅单例。
 *
 * ## 为什么不用 Vue 岛
 * 这层状态只有一个枚举值，桥接成本远大于收益；且各组件的 DOM 更新都是
 * 「加/减一个 class」，几十行原生 JS 即可（见各组件的 `<script>`）。
 *
 * ## 作用域
 * 只应由 `.astro` 组件的 `<script>`（客户端）import。
 * frontmatter 是构建期代码，import 本模块会把 `document` 访问带进 SSR 阶段。
 *
 * 遗留取舍：`avoidTargets` / `useAvoidTransform` 未移植——面板与注册目标几何上不重叠，
 * 省略它与线上不可区分，但这是几何巧合而非不变式。
 * 搜索态 `'search'` 是联动：SearchModal.astro 订阅本状态，进出时开/关搜索弹窗。
 */
export type LayoutState = 'none' | 'sidebar' | 'aside' | 'search' | 'lightbox'

/**
 * 两侧栏各自的「多窄以下成为抽屉」断点。**唯一的定义处。**
 *
 * ## 为什么它必须只有一份
 * CSS 的 `@media`（盒子常驻列还是抽屉）与 JS 的 `aria-hidden` / `inert` 若各写一份、
 * 只靠注释同步，一旦漂移就会出现「抽屉已滑出画布却仍可 Tab 进去」：CSS 认为是抽屉，
 * JS 认为是常驻列，收起时没写 inert。
 *
 * ⚠️ 两处 `@media` 真的**要各写一次**（媒体查询条件里不能插值 `var()`，
 * 所以全站断点只能靠字面量 + 门禁把住，见 `scripts/check-breakpoints.mjs`），
 * 改任何一侧都要核另一侧。
 */
export const LAYOUT_BREAKPOINTS = {
	/** `#blog-sidebar`：≤768px 成为左侧抽屉（与 `.hide-above-mobile` 同值） */
	sidebar: '768px',
	/** `#blog-aside`：≤1080px 成为右侧抽屉（与 `.hide-above-tablet` 同值） */
	aside: '1080px',
} as const

/** 上面那个表拼成 `matchMedia` 用的查询串 */
export function drawerMediaQuery(key: keyof typeof LAYOUT_BREAKPOINTS): string {
	return `(max-width: ${LAYOUT_BREAKPOINTS[key]})`
}

let state: LayoutState = 'none'
const subscribers = new Set<(state: LayoutState) => void>()

function emit() {
	// 复制一份再遍历：回调里可能会退订自己
	for (const fn of [...subscribers])
		fn(state)
}

export function setLayoutState(next: LayoutState) {
	if (next === state)
		return
	state = next
	emit()
}

/** 与 Nuxt 侧 `layoutStore.toggle` 同语义：重复点击同一个键则关闭 */
export function toggleLayout(key: LayoutState) {
	setLayoutState(state === key ? 'none' : key)
}

export function closeLayout() {
	setLayoutState('none')
}

/**
 * 读当前抽屉状态，**不发命令**。
 * 存在是因为要按抽屉当前形态决定侧栏可见性与滚动范围：侧栏开着和关着时
 * 不是同一回事，没有理由为了看一眼就把状态重设一遍。
 * 只读单个值而不导出订阅者集合，是为了不把「谁在听」变成外部可改的东西——
 * 那会让订阅集在模块外被遍历或替换，emit 的复制遍历也就失去意义。
 */
export function getLayoutState(): LayoutState {
	return state
}

/**
 * 当前抽屉状态是否就是 `key`，等价于 `getLayoutState() === key`。
 * `'none'` 是合法入参：传它就是问「现在是不是什么都没开」，答 `true`。
 * 之所以不把 `'none'` 特判成恒 `false`，是因为这层不做语义解释——
 * 「是否打开」与「是否等于」一旦分成两套规则，调用方就得记住两件事，
 * 而互斥枚举的 `===` 是唯一不需要解释的那一条。
 */
export function isLayoutOpen(key: LayoutState): boolean {
	return state === key
}

/**
 * 订阅布局状态变化。
 * 回调会**立即以当前状态执行一次**，这样各组件不必再单独写一次初始化
 * （等价于 Vue 侧 computed 首次求值就拿到 store 初值）。
 *
 * @returns 取消订阅函数
 */
export function subscribeLayout(fn: (state: LayoutState) => void): () => void {
	subscribers.add(fn)
	fn(state)
	return () => {
		subscribers.delete(fn)
	}
}

let globalsBound = false

/**
 * 绑定全局副作用：Esc 关闭、离开页面时复位、`[data-layout-toggle]` 事件委托。
 * 幂等，多个组件各自调用也只挂一份监听。
 *
 * 事件委托放在这里（而不是各自的组件里）是有意的：
 * BlogPanel、BlogSidebar、BlogAside、Mask 是同级的兄弟组件，
 * 任何一个都可能先于其它初始化。若各自绑 `[data-layout-toggle]`，
 * 「侧栏里的搜索按钮」就会依赖 BlogPanel 是否已初始化——这种隐式顺序依赖
 * 在拆分组件或调整布局顺序时会静默失效。集中在这里就没有这个问题。
 */
export function bindLayoutGlobals() {
	if (globalsBound)
		return
	globalsBound = true

	document.addEventListener('keydown', (e) => {
		if (state !== 'none' && e.key === 'Escape') {
			e.preventDefault()
			closeLayout()
		}
	})

	document.addEventListener('click', (e) => {
		const target = e.target as Element | null
		const btn = target?.closest?.('[data-layout-toggle]')
		if (btn)
			toggleLayout(btn.getAttribute('data-layout-toggle') as LayoutState)
	})

	// 切页前复位布局状态
	document.addEventListener('astro:before-swap', closeLayout)
}
