/**
 * 客户端交互：Tabs、Accordion、分段控件、表格排序，以及图表悬停。
 *
 * 全部是渐进增强：没有脚本时构建期 HTML 仍然可读（面板用 `hidden` 标记，
 * 首屏面板可见）。初始化按根节点幂等，`astro:page-load`（View Transitions）
 * 与首次加载走同一入口。
 */
const SELECTORS = {
	tabs: '[data-oui="tabs"]',
	accordion: '[data-oui="accordion"]',
	segmented: '[data-oui="segmented"]',
	table: 'table[data-oui="table"]',
	chart: '[data-oui="chart"]',
} as const

export function initOpenUI(): void {
	initTabs()
	initAccordions()
	initSegmented()
	initTables()
	initCharts()
}

function each<T extends HTMLElement>(selector: string, run: (root: T) => void): void {
	for (const root of document.querySelectorAll<T>(selector)) {
		if (root.dataset.ouiReady)
			continue
		root.dataset.ouiReady = '1'
		run(root)
	}
}

function initTabs(): void {
	each<HTMLElement>(SELECTORS.tabs, (root) => {
		const tabs = [...root.querySelectorAll<HTMLButtonElement>('[data-oui-tab]')]
		const panels = [...root.querySelectorAll<HTMLElement>('[data-oui-panel]')]
		if (!tabs.length)
			return

		const select = (index: number, focus = false) => {
			const clamped = Math.max(0, Math.min(tabs.length - 1, index))
			for (const [i, tab] of tabs.entries()) {
				const on = i === clamped
				tab.classList.toggle('is-active', on)
				tab.setAttribute('aria-selected', on ? 'true' : 'false')
				tab.tabIndex = on ? 0 : -1
				if (on && focus)
					tab.focus()
			}
			for (const panel of panels)
				panel.hidden = Number(panel.dataset.ouiPanel) !== clamped
		}

		// 嵌套 Tabs：用 closest 校验归属，内层点击不会切外层
		root.addEventListener('click', (event) => {
			const target = event.target
			if (!(target instanceof Element))
				return
			const button = target.closest<HTMLButtonElement>('[data-oui-tab]')
			if (!button || button.closest(SELECTORS.tabs) !== root)
				return
			select(Number(button.dataset.ouiTab))
		})

		root.addEventListener('keydown', (event) => {
			if (!(event.target instanceof Element) || !event.target.closest('[data-oui-tab]'))
				return
			const current = tabs.findIndex(tab => tab.getAttribute('aria-selected') === 'true')
			const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
			if (!step)
				return
			event.preventDefault()
			select((current + step + tabs.length) % tabs.length, true)
		})
	})
}

function initAccordions(): void {
	each<HTMLElement>(SELECTORS.accordion, (root) => {
		root.addEventListener('click', (event) => {
			const target = event.target
			if (!(target instanceof Element))
				return
			const trigger = target.closest<HTMLElement>('[data-oui-acc-trigger]')
			if (!trigger || trigger.closest(SELECTORS.accordion) !== root)
				return
			const index = trigger.dataset.ouiAccTrigger
			const panel = root.querySelector<HTMLElement>(`[data-oui-acc-panel="${index}"]`)
			if (!panel)
				return
			const open = trigger.getAttribute('aria-expanded') === 'true'
			trigger.setAttribute('aria-expanded', open ? 'false' : 'true')
			panel.hidden = open
		})
	})
}

function initSegmented(): void {
	each<HTMLElement>(SELECTORS.segmented, (root) => {
		root.addEventListener('click', (event) => {
			const target = event.target
			if (!(target instanceof Element))
				return
			const button = target.closest<HTMLButtonElement>('[data-oui-segment]')
			if (!button || button.closest(SELECTORS.segmented) !== root)
				return
			for (const item of root.querySelectorAll<HTMLButtonElement>('[data-oui-segment]')) {
				const on = item === button
				item.classList.toggle('is-active', on)
				item.setAttribute('aria-pressed', on ? 'true' : 'false')
			}
		})
	})
}

function initTables(): void {
	each<HTMLTableElement>(SELECTORS.table, (table) => {
		const body = table.tBodies[0]
		if (!body)
			return
		const directions = new Map<string, 'asc' | 'desc'>()

		table.addEventListener('click', (event) => {
			const target = event.target
			if (!(target instanceof Element))
				return
			const button = target.closest<HTMLButtonElement>('[data-oui-sort]')
			if (!button)
				return
			const key = button.dataset.ouiSort
			const column = [...table.tHead?.rows[0]?.cells ?? []].findIndex(cell => cell.contains(button))
			if (!key || column < 0)
				return
			const direction = directions.get(key) === 'asc' ? 'desc' : 'asc'
			directions.set(key, direction)
			sortRows(body, column, direction)

			for (const header of table.querySelectorAll('th')) {
				header.removeAttribute('aria-sort')
				header.classList.remove('is-sorted')
			}
			const th = button.closest('th')
			th?.setAttribute('aria-sort', direction === 'asc' ? 'ascending' : 'descending')
			th?.classList.add('is-sorted')
			button.dataset.direction = direction
		})
	})
}

function sortRows(body: HTMLTableSectionElement, column: number, direction: 'asc' | 'desc'): void {
	const rows = [...body.rows]
	const factor = direction === 'asc' ? 1 : -1
	rows.sort((a, b) => {
		const left = a.cells[column]
		const right = b.cells[column]
		const numeric = left?.dataset.sortType === 'number' || right?.dataset.sortType === 'number'
		if (numeric) {
			const aValue = Number(left?.dataset.sortValue ?? '')
			const bValue = Number(right?.dataset.sortValue ?? '')
			return ((Number.isFinite(aValue) ? aValue : 0) - (Number.isFinite(bValue) ? bValue : 0)) * factor
		}
		return String(left?.dataset.sortValue ?? '').localeCompare(String(right?.dataset.sortValue ?? ''), 'zh-CN') * factor
	})
	for (const row of rows) body.append(row)
}

function initCharts(): void {
	for (const root of document.querySelectorAll<HTMLElement>(SELECTORS.chart)) {
		if (root.dataset.ouiChartReady)
			continue
		root.dataset.ouiChartReady = '1'
		// 图表悬停只在**第一次指进来**时下载，单纯把页面滚过去不付这份成本
		root.addEventListener('pointerenter', () => {
			import('./chart-hover')
				.then(module => module.attachChart(root))
				.catch(() => {})
		}, { once: true })
	}
}

if (document.readyState === 'loading')
	document.addEventListener('DOMContentLoaded', initOpenUI)
else
	initOpenUI()

document.addEventListener('astro:page-load', initOpenUI)
