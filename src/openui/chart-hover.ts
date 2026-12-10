/**
 * 图表悬停：按需下载的小模块（`client.ts` 在第一次 pointerenter 时动态 import）。
 *
 * 只更新三类节点：竖线、数据点、tooltip。内容全部用 textContent 写入，
 * 不拼 HTML；序列来自构建期 spec，但仍然是外部数据。
 */
interface ChartPayload {
	labels: string[]
	series: Array<{ name: string, values: number[] }>
}

export function attachChart(root: HTMLElement): void {
	if (root.dataset.ouiHoverReady)
		return
	root.dataset.ouiHoverReady = '1'

	const plot = root.querySelector<HTMLElement>('.oui-chart__plot')
	const cursor = root.querySelector<HTMLElement>('.oui-chart__cursor')
	const tooltip = root.querySelector<HTMLElement>('.oui-chart__tooltip')
	if (!plot || !cursor || !tooltip)
		return
	// 闭包里 TS 不再保留上面的收窄，先落成非空局部量
	const plotEl = plot
	const cursorEl = cursor
	const tooltipEl = tooltip

	let payload: ChartPayload
	try {
		payload = JSON.parse(root.dataset.ouiChart ?? '') as ChartPayload
	}
	catch {
		return
	}
	if (!payload?.labels?.length || !payload.series?.length)
		return

	const bar = root.classList.contains('oui-chart--bar')
	const count = payload.labels.length
	const bandCenter = (index: number) => ((index + 0.5) / count) * 100
	const pointLeft = (index: number) => count === 1 ? 50 : (index / (count - 1)) * 100
	const xOf = (index: number) => bar ? bandCenter(index) : pointLeft(index)

	function show(event: PointerEvent): void {
		const rect = plotEl.getBoundingClientRect()
		if (!rect.width)
			return
		const ratio = Math.min(0.9999, Math.max(0, (event.clientX - rect.left) / rect.width))
		const index = bar ? Math.floor(ratio * count) : Math.round(ratio * (count - 1))
		const left = xOf(index)

		cursorEl.style.left = `${left}%`
		cursorEl.hidden = false
		tooltipEl.replaceChildren(buildTooltip(payload, index))
		tooltipEl.hidden = false
		tooltipEl.classList.toggle('is-flipped', left > 58)
		tooltipEl.style.left = `${left}%`

		for (const dot of plotEl.querySelectorAll<HTMLElement>('.oui-chart__dot'))
			dot.classList.toggle('is-active', Number(dot.dataset.ouiPoint) === index)
	}

	function hide(): void {
		cursorEl.hidden = true
		tooltipEl.hidden = true
		for (const dot of plotEl.querySelectorAll('.oui-chart__dot'))
			dot.classList.remove('is-active')
	}

	plotEl.addEventListener('pointermove', show)
	plotEl.addEventListener('pointerleave', hide)
}

function buildTooltip(payload: ChartPayload, index: number): DocumentFragment {
	const fragment = document.createDocumentFragment()
	const title = document.createElement('div')
	title.className = 'oui-chart__tooltip-title'
	title.textContent = payload.labels[index] ?? ''
	fragment.append(title)

	const list = document.createElement('ul')
	list.className = 'oui-chart__tooltip-list'
	for (const [seriesIndex, series] of payload.series.entries()) {
		const item = document.createElement('li')
		const swatch = document.createElement('span')
		swatch.className = `oui-swatch oui-series-${seriesIndex}`
		swatch.setAttribute('aria-hidden', 'true')
		const name = document.createElement('span')
		name.className = 'oui-chart__tooltip-name'
		name.textContent = series.name
		const value = document.createElement('span')
		value.className = 'oui-chart__tooltip-value'
		const raw = series.values[index]
		value.textContent = Number.isFinite(raw) ? String(raw) : '—'
		item.append(swatch, name, value)
		list.append(item)
	}
	fragment.append(list)
	return fragment
}
