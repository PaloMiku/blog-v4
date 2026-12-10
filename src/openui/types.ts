/**
 * OpenUI 程序编译后的形态。
 *
 * 这里是**构建期**产物：` ```openui ` 围栏在 Vite `load` 阶段被解析、校验、
 * 归一成这棵纯数据树，再序列化成 `<OpenUI spec={…} />` 的属性。渲染层只读
 * 这棵树，不再解析源码，因此客户端既没有解析器也没有求值器。
 */
export type UiScalar = string | number | boolean | null

export interface UiNode {
	name: string
	props: Record<string, UiValue>
	children: UiChild[]
}

export type UiChild = UiNode | string

export type UiValue = UiScalar | UiValue[] | UiRecord | UiNode

export interface UiRecord {
	[key: string]: UiValue
}

export interface UiSpec {
	root: UiNode
}

export function isUiNode(value: unknown): value is UiNode {
	return typeof value === 'object'
		&& value !== null
		&& typeof (value as UiNode).name === 'string'
		&& typeof (value as UiNode).props === 'object'
		&& Array.isArray((value as UiNode).children)
}

export function isUiRecord(value: unknown): value is UiRecord {
	return typeof value === 'object' && value !== null && !Array.isArray(value) && !isUiNode(value)
}
