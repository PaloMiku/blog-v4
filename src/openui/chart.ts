/**
 * 图表几何：把 spec 里的数据算成**百分比坐标**。
 *
 * 为什么不用固定 viewBox：SVG 的 `viewBox` 缩放会把刻度文字一起缩小，
 * 390px 宽的手机上 11px 字号会变成 5px 左右。这里让 SVG 只画几何
 * （`preserveAspectRatio="none"` + `vector-effect: non-scaling-stroke`），
 * 文字与节点用 HTML 绝对定位，任何宽度下都是真实字号。
 */

export interface Series {
	name: string
	values: number[]
}

export interface ChartInput {
	type: 'bar' | 'line' | 'area'
	title?: string
	/** 规格里就是 JSON，形状在这里归一，调用方不必先转型 */
	series: unknown[]
	data: unknown[]
	labels: unknown[]
	height: number
	yFormat: 'number' | 'compact' | 'percent'
	showGrid: boolean
	stacked: boolean
}

export interface ChartBar {
	left: number
	width: number
	top: number
	height: number
	series: number
}

export interface ChartPoint {
	left: number
	top: number
	series: number
	index: number
	value: number
}

export interface ChartModel {
	type: ChartInput['type']
	height: number
	labels: string[]
	series: Series[]
	yTicks: Array<{ top: number, label: string }>
	xTicks: Array<{ left: number, label: string, edge: 'first' | 'last' | 'none' }>
	bars: ChartBar[]
	lines: Array<{ path: string, series: number }>
	areas: Array<{ path: string, series: number }>
	dots: ChartPoint[]
	zero: number
	hasData: boolean
	aria: string
	tooltip: string
}

const MAX_POINTS = 240

export function buildChart(input: ChartInput): ChartModel {
	const series = normalizeSeries(input)
	const labels = normalizeLabels(input, series)
	const all = series.flatMap(s => s.values).filter(value => Number.isFinite(value))
	const n = Math.max(labels.length, ...series.map(s => s.values.length), 1)
	const hasData = all.length > 0

	const minRaw = Math.min(0, ...all)
	const maxRaw = input.stacked
		? Math.max(0, ...Array.from({ length: n }, (_, i) => series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0)))
		: Math.max(0, ...all)
	const { min, max } = niceRange(minRaw, maxRaw)
	const span = max - min || 1
	const yOf = (value: number) => ((max - value) / span) * 100
	const zero = yOf(0)
	const xOf = (index: number) => n === 1 ? 50 : (index / (n - 1)) * 100
	const bandCenter = (index: number) => ((index + 0.5) / n) * 100

	const bars: ChartBar[] = []
	const lines: ChartModel['lines'] = []
	const areas: ChartModel['areas'] = []
	const dots: ChartPoint[] = []

	if (hasData) {
		if (input.type === 'bar') {
			const band = 100 / n
			if (input.stacked) {
				const width = band * 0.68
				for (let i = 0; i < n; i++) {
					let start = 0
					series.forEach((s, si) => {
						const value = Math.max(0, s.values[i] ?? 0)
						if (value <= 0)
							return
						bars.push({
							left: band * i + (band - width) / 2,
							width,
							top: yOf(start + value),
							height: Math.max(0.5, yOf(start) - yOf(start + value)),
							series: si,
						})
						start += value
					})
				}
			}
			else {
				const group = band * 0.72
				const width = group / Math.max(1, series.length)
				series.forEach((s, si) => {
					for (let i = 0; i < Math.min(n, s.values.length); i++) {
						const value = s.values[i]
						if (!Number.isFinite(value))
							continue
						const top = yOf(Math.max(0, value))
						bars.push({
							left: band * i + (band - group) / 2 + width * si,
							width: Math.max(0.4, width * 0.86),
							top,
							height: Math.max(0.5, Math.abs(Math.min(0, value) - Math.max(0, value)) / span * 100),
							series: si,
						})
					}
				})
			}
		}
		else {
			series.forEach((s, si) => {
				const points = s.values.slice(0, MAX_POINTS).map((value, i) => ({
					x: xOf(i),
					y: yOf(Number.isFinite(value) ? value : 0),
					value,
					i,
				}))
				if (!points.length)
					return
				const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${round(p.x)},${round(p.y)}`).join(' ')
				lines.push({ path, series: si })
				if (input.type === 'area')
					areas.push({ path: `${path} L${round(points.at(-1)!.x)},${round(zero)} L${round(points[0].x)},${round(zero)} Z`, series: si })
				if (n <= 24) {
					for (const p of points)
						dots.push({ left: p.x, top: p.y, series: si, index: p.i, value: p.value })
				}
			})
		}
	}

	const tickCount = 3
	const yTicks = Array.from({ length: tickCount }, (_, i) => {
		const value = max - (span * i) / (tickCount - 1)
		return { top: (i / (tickCount - 1)) * 100, label: formatNumber(value, input.yFormat) }
	})

	const xTicks = labels.map((label, index) => ({
		left: input.type === 'bar' ? bandCenter(index) : xOf(index),
		label,
		edge: (index === 0 ? 'first' : index === labels.length - 1 ? 'last' : 'none') as 'first' | 'last' | 'none',
	}))

	return {
		type: input.type,
		height: input.height,
		labels,
		series,
		yTicks,
		xTicks,
		bars,
		lines,
		areas,
		dots,
		zero,
		hasData,
		aria: `${input.title ?? '数据图表'}；${labels.join('、')}`,
		tooltip: JSON.stringify({ labels, series: series.map(s => ({ name: s.name, values: s.values })) }),
	}
}

/** 用于 aria 与 tooltip 的紧凑数字 */
export function formatNumber(value: number, format: ChartInput['yFormat']): string {
	if (!Number.isFinite(value))
		return '—'
	const abs = Math.abs(value)
	if (format === 'percent')
		return `${round(value)}%`
	if (format === 'compact' && abs >= 1e8)
		return `${round(value / 1e8)}亿`
	if (format === 'compact' && abs >= 1e4)
		return `${round(value / 1e4)}万`
	return Math.abs(value) >= 1000
		? value.toLocaleString('zh-CN', { maximumFractionDigits: 1 })
		: String(round(value))
}

export function formatCell(value: unknown, format: string): string {
	if (value === null || value === undefined || value === '')
		return ''
	if (format === 'text')
		return String(value)
	const n = typeof value === 'number' ? value : Number(String(value).replace(/[^\d.-]/g, ''))
	if (!Number.isFinite(n))
		return String(value)
	if (format === 'percent')
		return `${n.toFixed(1)}%`
	if (format === 'currency')
		return `¥${n.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}`
	if (format === 'compact')
		return formatNumber(n, 'compact')
	return n.toLocaleString('zh-CN', { maximumFractionDigits: 2 })
}

export interface PieSegment {
	left: number
	size: number
	percent: number
	color: number
	label: string
	value: number
}

export function buildPie(data: unknown[], donut: boolean): { segments: PieSegment[], total: number, donut: boolean } {
	const items = data
		.map(asRecord)
		.map(item => ({ label: String(item.label ?? ''), value: asNumber(item.value) }))
		.filter(item => Number.isFinite(item.value) && item.value > 0)
	const total = items.reduce((sum, item) => sum + item.value, 0)
	let cursor = 0
	const segments = items.map((item, index) => {
		const size = total > 0 ? (item.value / total) * 100 : 0
		const segment = { left: cursor, size, percent: size, color: index % 7, label: item.label, value: item.value }
		cursor += size
		return segment
	})
	return { segments, total, donut }
}

export function sparklinePath(values: number[], width: number, height: number): string {
	if (!values.length)
		return ''
	const min = Math.min(...values)
	const max = Math.max(...values)
	const span = max - min || 1
	const pad = 2
	return values.map((value, index) => {
		const x = values.length === 1 ? width / 2 : (index / (values.length - 1)) * width
		const y = pad + (1 - (value - min) / span) * (height - pad * 2)
		return `${index === 0 ? 'M' : 'L'}${round(x)},${round(y)}`
	}).join(' ')
}

function asRecord(value: unknown): Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function asNumber(value: unknown): number {
	const n = typeof value === 'number' ? value : Number(value)
	return Number.isFinite(n) ? n : Number.NaN
}

function normalizeSeries(input: ChartInput): Series[] {
	const rows = input.series.map(asRecord)
	const withValues = rows.filter(row => Array.isArray(row.values) && row.values.length > 0)
	const pointShape = rows.length > 0 && withValues.length === 0 && rows.every(row => 'value' in row)
	if (pointShape)
		return [{ name: input.title ?? '值', values: rows.map(row => asNumber(row.value)) }]
	if (withValues.length) {
		return withValues.slice(0, 6).map(row => ({
			name: String(row.name ?? ''),
			values: (row.values as unknown[]).slice(0, MAX_POINTS).map(asNumber),
		}))
	}
	const points = input.data.map(asRecord)
	if (points.length)
		return [{ name: input.title ?? '值', values: points.map(row => asNumber(row.value)) }]
	return []
}

function normalizeLabels(input: ChartInput, series: Series[]): string[] {
	if (input.labels.length)
		return input.labels.map(String).slice(0, MAX_POINTS)
	if (input.data.length)
		return input.data.map(asRecord).map(row => String(row.label ?? ''))
	const length = Math.max(...series.map(s => s.values.length), 0)
	return Array.from({ length }, (_, i) => String(i + 1))
}

function niceRange(min: number, max: number): { min: number, max: number } {
	if (max === min)
		return { min: Math.min(0, min), max: max === 0 ? 1 : max * 1.1 }
	const niceMax = niceCeil(max)
	const niceMin = min < 0 ? -niceCeil(-min) : 0
	return { min: niceMin, max: niceMax }
}

function niceCeil(value: number): number {
	if (value <= 0)
		return 0
	const magnitude = 10 ** Math.floor(Math.log10(value))
	for (const step of [1, 2, 2.5, 5, 10]) {
		const candidate = step * magnitude
		if (candidate >= value)
			return candidate
	}
	return 10 * magnitude
}

function round(value: number): number {
	return Math.round(value * 100) / 100
}

/** 饼图扇形路径（百分比角度，0% 在 12 点方向、顺时针） */
export function pieSlicePath(left: number, size: number, radius: number, cx = 60, cy = 60): string {
	if (size <= 0)
		return ''
	if (size >= 99.999)
		return `M${cx - radius},${cy} A${radius},${radius} 0 1 1 ${cx + radius},${cy} A${radius},${radius} 0 1 1 ${cx - radius},${cy} Z`
	const start = (left / 100) * Math.PI * 2 - Math.PI / 2
	const end = ((left + size) / 100) * Math.PI * 2 - Math.PI / 2
	const x1 = round(cx + radius * Math.cos(start))
	const y1 = round(cy + radius * Math.sin(start))
	const x2 = round(cx + radius * Math.cos(end))
	const y2 = round(cy + radius * Math.sin(end))
	const large = size > 50 ? 1 : 0
	return `M${cx},${cy} L${x1},${y1} A${radius},${radius} 0 ${large} 1 ${x2},${y2} Z`
}
