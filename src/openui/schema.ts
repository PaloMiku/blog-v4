/**
 * 组件签名表：位置参数顺序、属性类型与默认值。
 *
 * 顺序就是**位置参数**的顺序（与上游 Intelligence UI 的 defineComponent 一致），
 * 作者可以只写位置参数：`StatCard("收入", "¥84,300", "+12.6%", "up")`。
 * 新增组件时这里和 `src/components/openui/Node.astro` 两处都要登记，
 * 漏一处会让构建期校验通过、渲染时空掉。
 */
import type { UiValue } from './types'

export type PropKind
	= | 'string'
		| 'number'
		| 'boolean'
		| 'enum'
		| 'nodes'
		| 'strings'
		| 'numbers'
		| 'records'
		| 'record'
		| 'any'

export interface PropSpec {
	name: string
	kind: PropKind
	/** 枚举候选（kind === 'enum'） */
	values?: readonly string[]
	/** 别名表名（见下方 ALIAS） */
	alias?: string
	default?: UiValue
	required?: boolean
	/** 数值范围，构建期钳制 */
	min?: number
	max?: number
}

export interface ComponentSpec {
	name: string
	props: PropSpec[]
}

const ACCENT = ['none', 'brand', 'success', 'warning', 'error'] as const
const VARIANT = ['default', 'brand', 'success', 'warning', 'error'] as const
const SIZE = ['sm', 'md', 'lg', 'xl'] as const
const WEIGHT = ['normal', 'medium', 'semibold', 'bold'] as const
const ALIGN = ['start', 'center', 'end', 'stretch'] as const
const JUSTIFY = ['start', 'center', 'end', 'between', 'around'] as const
const DIRECTION = ['column', 'row'] as const

/**
 * 枚举别名：作者与模型都爱写近义词。归一只发生在**校验阶段**，
 * 渲染层拿到的永远是合法值，组件里不再写第二份映射。
 */
const ALIAS: Record<string, Record<string, string>> = {
	accent: { info: 'brand', neutral: 'none', muted: 'none', danger: 'error' },
	variant: { info: 'brand', neutral: 'default', muted: 'default', danger: 'error', note: 'info', tip: 'info' },
	type: { column: 'bar', spline: 'line', curved: 'line', smooth: 'line' },
	size: { small: 'sm', medium: 'md', large: 'lg', xlarge: 'xl', xs: 'sm' },
	weight: {
		thin: 'normal',
		light: 'normal',
		regular: 'normal',
		heavy: 'bold',
		black: 'bold',
		bolder: 'bold',
		strong: 'bold',
	},
	align: { middle: 'center', flexstart: 'start', flexend: 'end' },
	justify: { middle: 'center', flexstart: 'start', flexend: 'end', spacebetween: 'between', spacearound: 'around', spaceevenly: 'around' },
	direction: { vert: 'column', vertical: 'column', horiz: 'row', horizontal: 'row', vstack: 'column', hstack: 'row', flex: 'column', block: 'column', inline: 'row' },
	format: { percentage: 'percent', money: 'currency', numeric: 'number', int: 'number' },
	trend: { rising: 'up', increase: 'up', falling: 'down', decrease: 'down', stable: 'flat', flat: 'flat' },
	status: { complete: 'done', completed: 'done', finished: 'done', doing: 'doing', inprogress: 'doing', pending: 'todo', open: 'todo' },
}

export function normalizeEnum(alias: string | undefined, value: string): string {
	if (!alias)
		return value
	const table = ALIAS[alias]
	if (!table)
		return value
	// 连字符写法（semi-bold / in-progress）先去连字符再查一次，省掉一批带引号的键
	return table[value] ?? table[value.replace(/[-_]/g, '')] ?? value
}

const children: PropSpec = { name: 'children', kind: 'nodes', default: [] }

/**
 * 组件表。位置顺序 = 位置参数顺序，勿重排：作者与历史文章都按这个顺序写。
 */
export const COMPONENTS: ComponentSpec[] = [
	// ---------- 布局 ----------
	{
		name: 'Stack',
		props: [
			children,
			{ name: 'direction', kind: 'enum', values: DIRECTION, alias: 'direction', default: 'column' },
			{ name: 'gap', kind: 'number', default: 12, min: 0, max: 96 },
			{ name: 'align', kind: 'enum', values: ALIGN, alias: 'align' },
			{ name: 'justify', kind: 'enum', values: JUSTIFY, alias: 'justify' },
			{ name: 'padding', kind: 'number', default: 0, min: 0, max: 96 },
			{ name: 'wrap', kind: 'boolean', default: false },
		],
	},
	{
		name: 'Row',
		props: [
			children,
			{ name: 'gap', kind: 'number', default: 12, min: 0, max: 96 },
			{ name: 'align', kind: 'enum', values: ALIGN, alias: 'align' },
			{ name: 'justify', kind: 'enum', values: JUSTIFY, alias: 'justify' },
			{ name: 'wrap', kind: 'boolean', default: true },
		],
	},
	{
		name: 'Col',
		props: [
			children,
			{ name: 'gap', kind: 'number', default: 12, min: 0, max: 96 },
			{ name: 'align', kind: 'enum', values: ALIGN, alias: 'align' },
		],
	},
	{
		name: 'Box',
		props: [
			children,
			{ name: 'padding', kind: 'number', default: 16, min: 0, max: 96 },
			{ name: 'background', kind: 'enum', values: ['none', 'surface', 'tint', 'sunken'], default: 'surface' },
			{ name: 'border', kind: 'boolean', default: true },
			{ name: 'radius', kind: 'enum', values: SIZE, default: 'md' },
			{ name: 'elevated', kind: 'boolean', default: false },
		],
	},
	{
		name: 'Grid',
		props: [
			children,
			{ name: 'columns', kind: 'number', default: 2, min: 1, max: 6 },
			{ name: 'gap', kind: 'number', default: 12, min: 0, max: 96 },
			{ name: 'minWidth', kind: 'number', default: 160, min: 0, max: 600 },
		],
	},
	{ name: 'Divider', props: [{ name: 'label', kind: 'string' }] },
	{ name: 'Spacer', props: [{ name: 'size', kind: 'number', default: 16, min: 0, max: 160 }] },

	// ---------- 容器 ----------
	{
		name: 'Card',
		props: [
			children,
			{ name: 'padding', kind: 'number', default: 16, min: 0, max: 96 },
			{ name: 'accent', kind: 'enum', values: ACCENT, alias: 'accent', default: 'none' },
			{ name: 'elevated', kind: 'boolean', default: false },
		],
	},
	{
		name: 'CardHeader',
		props: [
			{ name: 'title', kind: 'string', required: true },
			{ name: 'subtitle', kind: 'string' },
			{ name: 'icon', kind: 'string' },
		],
	},
	{
		name: 'Section',
		props: [
			{ name: 'title', kind: 'string', required: true },
			{ name: 'subtitle', kind: 'string' },
			children,
		],
	},
	{
		name: 'Callout',
		props: [
			{ name: 'title', kind: 'string' },
			{ name: 'text', kind: 'string', required: true },
			{ name: 'variant', kind: 'enum', values: VARIANT, alias: 'variant', default: 'default' },
		],
	},
	{
		name: 'Quote',
		props: [
			{ name: 'text', kind: 'string', required: true },
			{ name: 'source', kind: 'string' },
		],
	},

	// ---------- 文本 ----------
	{
		name: 'Heading',
		props: [
			{ name: 'text', kind: 'string', required: true },
			{ name: 'level', kind: 'number', default: 2, min: 1, max: 3 },
		],
	},
	{
		name: 'TextContent',
		props: [
			{ name: 'text', kind: 'string', required: true },
			{ name: 'size', kind: 'enum', values: SIZE, alias: 'size', default: 'md' },
			{ name: 'muted', kind: 'boolean', default: false },
			{ name: 'weight', kind: 'enum', values: WEIGHT, alias: 'weight' },
			{ name: 'mono', kind: 'boolean', default: false },
		],
	},
	{
		name: 'Text',
		props: [
			{ name: 'text', kind: 'string', required: true },
			{ name: 'size', kind: 'enum', values: SIZE, alias: 'size', default: 'md' },
			{ name: 'weight', kind: 'enum', values: WEIGHT, alias: 'weight' },
			{ name: 'color', kind: 'enum', values: ['primary', 'secondary', 'tertiary', 'brand', 'success', 'warning', 'error'], alias: 'color' },
			{ name: 'align', kind: 'enum', values: ['start', 'center', 'end'], alias: 'align' },
			{ name: 'mono', kind: 'boolean', default: false },
		],
	},
	{
		name: 'BulletList',
		props: [
			{ name: 'items', kind: 'strings', required: true },
			{ name: 'ordered', kind: 'boolean', default: false },
		],
	},
	{
		name: 'KeyValue',
		props: [
			{ name: 'items', kind: 'records', required: true },
			{ name: 'columns', kind: 'number', default: 2, min: 1, max: 4 },
		],
	},
	{
		name: 'CodeBlock',
		props: [
			{ name: 'code', kind: 'string', required: true },
			{ name: 'language', kind: 'string' },
			{ name: 'title', kind: 'string' },
			{ name: 'showLineNumbers', kind: 'boolean', default: false },
		],
	},
	{
		name: 'Badge',
		props: [
			{ name: 'text', kind: 'string', required: true },
			{ name: 'variant', kind: 'enum', values: VARIANT, alias: 'variant', default: 'default' },
		],
	},
	{
		name: 'BadgeGroup',
		props: [
			{ name: 'items', kind: 'strings', required: true },
			{ name: 'variant', kind: 'enum', values: VARIANT, alias: 'variant', default: 'default' },
		],
	},
	{
		name: 'Link',
		props: [
			{ name: 'text', kind: 'string', required: true },
			{ name: 'href', kind: 'string', required: true },
			{ name: 'external', kind: 'boolean', default: false },
		],
	},
	{
		name: 'Icon',
		props: [
			{ name: 'name', kind: 'string', required: true },
			{ name: 'size', kind: 'number', default: 16, min: 8, max: 64 },
			{ name: 'color', kind: 'enum', values: ['primary', 'secondary', 'tertiary', 'brand', 'success', 'warning', 'error'], alias: 'color' },
		],
	},

	// ---------- 数据 ----------
	{
		name: 'StatCard',
		props: [
			{ name: 'label', kind: 'string', required: true },
			{ name: 'value', kind: 'string', required: true },
			{ name: 'delta', kind: 'string' },
			{ name: 'trend', kind: 'enum', values: ['up', 'down', 'flat'], alias: 'trend' },
			{ name: 'icon', kind: 'string' },
			{ name: 'note', kind: 'string' },
			{ name: 'accent', kind: 'enum', values: ACCENT, alias: 'accent', default: 'none' },
		],
	},
	{
		name: 'Table',
		props: [
			{ name: 'title', kind: 'string' },
			{ name: 'columns', kind: 'strings' },
			{ name: 'data', kind: 'records', required: true },
			{ name: 'compact', kind: 'boolean', default: false },
			{ name: 'sortable', kind: 'boolean', default: false },
			{ name: 'striped', kind: 'boolean', default: false },
			{ name: 'columnSpecs', kind: 'records' },
			{ name: 'highlightRow', kind: 'number', min: 0, max: 999 },
			{ name: 'summary', kind: 'record' },
		],
	},
	{
		name: 'ProgressBar',
		props: [
			{ name: 'label', kind: 'string' },
			{ name: 'value', kind: 'number', required: true },
			{ name: 'max', kind: 'number', default: 100 },
			{ name: 'variant', kind: 'enum', values: VARIANT, alias: 'variant', default: 'brand' },
		],
	},
	{
		name: 'ComparisonBar',
		props: [
			{ name: 'title', kind: 'string' },
			{ name: 'items', kind: 'records', required: true },
			{ name: 'showValue', kind: 'boolean', default: true },
			{ name: 'unit', kind: 'string' },
		],
	},
	{
		name: 'Timeline',
		props: [{ name: 'items', kind: 'records', required: true }],
	},
	{
		name: 'Steps',
		props: [
			{ name: 'items', kind: 'strings', required: true },
			{ name: 'current', kind: 'number', min: 0, max: 99 },
		],
	},
	{
		name: 'Checklist',
		props: [
			{ name: 'title', kind: 'string' },
			{ name: 'items', kind: 'records', required: true },
		],
	},

	// ---------- 图表 ----------
	{
		name: 'Chart',
		props: [
			{ name: 'title', kind: 'string' },
			{ name: 'type', kind: 'enum', values: ['bar', 'line', 'area'], alias: 'type', default: 'bar' },
			{ name: 'series', kind: 'records', default: [] },
			{ name: 'data', kind: 'records', default: [] },
			{ name: 'labels', kind: 'strings', default: [] },
			{ name: 'height', kind: 'number', default: 220, min: 160, max: 480 },
			{ name: 'yFormat', kind: 'enum', values: ['number', 'compact', 'percent'], alias: 'format', default: 'compact' },
			{ name: 'showLegend', kind: 'boolean', default: true },
			{ name: 'showGrid', kind: 'boolean', default: true },
			{ name: 'stacked', kind: 'boolean', default: false },
		],
	},
	{
		name: 'PieChart',
		props: [
			{ name: 'title', kind: 'string' },
			{ name: 'data', kind: 'records', required: true },
			{ name: 'donut', kind: 'boolean', default: false },
			{ name: 'size', kind: 'number', default: 120, min: 80, max: 240 },
		],
	},
	{
		name: 'Sparkline',
		props: [
			{ name: 'values', kind: 'numbers', required: true },
			{ name: 'width', kind: 'number', default: 120, min: 40, max: 400 },
			{ name: 'height', kind: 'number', default: 32, min: 16, max: 120 },
		],
	},

	// ---------- 交互 ----------
	{
		name: 'Tabs',
		props: [
			{ name: 'items', kind: 'records', required: true },
			{ name: 'active', kind: 'number', default: 0, min: 0, max: 99 },
		],
	},
	{
		name: 'Accordion',
		props: [{ name: 'items', kind: 'records', required: true }],
	},
	{
		name: 'SegmentedControl',
		props: [
			{ name: 'items', kind: 'strings', required: true },
			{ name: 'active', kind: 'number', default: 0, min: 0, max: 99 },
		],
	},
]

const BY_NAME = new Map(COMPONENTS.map(spec => [spec.name, spec]))

export function getComponent(name: string): ComponentSpec | undefined {
	return BY_NAME.get(name)
}
