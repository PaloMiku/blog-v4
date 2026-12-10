/**
 * OpenUI 表达式树 → 可渲染的 spec（校验、位置参数绑定、枚举归一、预算）。
 *
 * 失败语义是**整块回退**：任何结构性错误都返回 `ok: false`，调用方（MDC 转换器）
 * 把围栏原样留给 Shiki，读者看到的是普通代码块而不是半截界面。可以恢复的问题
 * （未知枚举、多余参数、未引用变量）只记 warning，界面照常渲染。
 */
import type { Expr, Statement } from './parser'
import type { ComponentSpec, PropSpec } from './schema'
import type { UiChild, UiNode, UiRecord, UiSpec, UiValue } from './types'
import { OpenUiSyntaxError, parseProgram } from './parser'
import { getComponent, normalizeEnum } from './schema'
import { isUiNode } from './types'

/** 资源预算：手写程序离这些上限很远，超了基本是粘贴错了内容 */
const MAX_SOURCE = 64 * 1024
const MAX_NODES = 2000
const MAX_DEPTH = 24
const MAX_ITEMS = 400
const MAX_STRING = 20000

export interface CompileFailure {
	ok: false
	message: string
	line: number
	column: number
}

export interface CompileWarning {
	/** 程序内行号（1 起），调用方负责加上围栏起始行 */
	line: number
	message: string
}

export interface CompileSuccess {
	ok: true
	spec: UiSpec
	warnings: CompileWarning[]
}

export type CompileResult = CompileSuccess | CompileFailure

class CompileError extends Error {
	readonly line: number
	readonly column: number

	constructor(message: string, line: number, column: number) {
		super(message)
		this.name = 'CompileError'
		this.line = line
		this.column = column
	}
}

export function compileOpenUI(source: string): CompileResult {
	const code = source.replace(/\r\n/g, '\n')
	if (!code.trim())
		return { ok: false, message: '程序为空', line: 1, column: 1 }
	if (code.length > MAX_SOURCE)
		return { ok: false, message: `程序超过 ${MAX_SOURCE} 字节，请拆成多个代码块`, line: 1, column: 1 }

	let statements: Statement[]
	try {
		statements = parseProgram(code)
	}
	catch (error) {
		if (error instanceof OpenUiSyntaxError)
			return { ok: false, message: error.message, line: error.line, column: error.column }
		throw error
	}

	try {
		const compiler = new Compiler(statements)
		return { ok: true, ...compiler.compile() }
	}
	catch (error) {
		if (error instanceof CompileError)
			return { ok: false, message: error.message, line: error.line, column: error.column }
		throw error
	}
}

class Compiler {
	private readonly statements = new Map<string, Statement>()
	private readonly resolved = new Map<string, UiNode>()
	private readonly visiting = new Set<string>()
	private readonly referenced = new Set<string>()
	private readonly warnings: CompileWarning[] = []
	private nodeCount = 0

	constructor(statements: Statement[]) {
		for (const statement of statements) {
			if (this.statements.has(statement.name))
				throw new CompileError(`变量 ${statement.name} 被重复定义`, statement.line, 1)
			this.statements.set(statement.name, statement)
		}
	}

	compile(): { spec: UiSpec, warnings: CompileWarning[] } {
		if (!this.statements.has('root'))
			throw new CompileError('程序必须包含 root 语句，例如 `root = Stack([...])`', 1, 1)
		const root = this.resolveStatement('root', 0)
		for (const [name, statement] of this.statements) {
			if (name !== 'root' && !this.referenced.has(name))
				this.warn(statement.line, `变量 ${name} 定义了但没有被引用`)
		}
		return { spec: { root }, warnings: this.warnings }
	}

	private resolveStatement(name: string, depth: number): UiNode {
		const cached = this.resolved.get(name)
		if (cached) {
			this.referenced.add(name)
			return cached
		}
		const statement = this.statements.get(name)
		if (!statement)
			throw new CompileError(`引用了未定义的变量 ${name}`, 1, 1)
		if (this.visiting.has(name))
			throw new CompileError(`变量 ${name} 出现循环引用`, statement.line, 1)
		this.visiting.add(name)
		const node = this.evaluateCall(statement.call, depth)
		this.visiting.delete(name)
		this.resolved.set(name, node)
		this.referenced.add(name)
		return node
	}

	private evaluateCall(call: Extract<Expr, { kind: 'call' }>, depth: number): UiNode {
		if (depth > MAX_DEPTH)
			throw new CompileError('组件嵌套层级过深', call.line, call.column)
		const spec = getComponent(call.name)
		if (!spec)
			throw new CompileError(`未知组件 ${call.name}`, call.line, call.column)
		this.nodeCount++
		if (this.nodeCount > MAX_NODES)
			throw new CompileError(`组件数量超过 ${MAX_NODES}，请拆成多个代码块`, call.line, call.column)

		const bound = this.bind(spec, call)
		const props: Record<string, UiValue> = {}
		let children: UiChild[] = []

		for (const prop of spec.props) {
			const expr = bound[prop.name]
			if (expr === undefined) {
				if (prop.required)
					throw new CompileError(`组件 ${spec.name} 缺少必填参数 ${prop.name}`, call.line, call.column)
				if (prop.default !== undefined && prop.name !== 'children')
					props[prop.name] = prop.default
				continue
			}
			const value = this.resolve(expr, depth)
			const coerced = this.coerce(spec, prop, value, expr)
			if (prop.name === 'children')
				children = coerced as UiChild[]
			else if (coerced !== undefined)
				props[prop.name] = coerced
		}

		return { name: spec.name, props, children }
	}

	/**
	 * 位置参数绑定。
	 *
	 * 与上游一致：先按声明顺序对齐，值放不进去时**向后找**一个能接住它的槽。
	 * 这条规则让 `Section("标题", [卡片])` 这种省略可选参数的写法成立——
	 * 数组不会被硬塞进 `subtitle: string`。必填槽拿不到合适的值时才强制取队首，
	 * 让 `coerce` 给出具体错误。
	 */
	private bind(spec: ComponentSpec, call: Extract<Expr, { kind: 'call' }>): Record<string, Expr> {
		const bound: Record<string, Expr> = {}
		for (const [key, expr] of Object.entries(call.named)) {
			if (!spec.props.some(prop => prop.name === key)) {
				this.warn(call.line, `组件 ${spec.name} 没有属性 ${key}，已忽略`)
				continue
			}
			bound[key] = expr
		}

		const queue = [...call.args]
		for (const prop of spec.props) {
			if (bound[prop.name] || queue.length === 0)
				continue
			const index = queue.findIndex(expr => this.fits(prop, expr))
			if (index === 0) {
				bound[prop.name] = queue.shift()!
				continue
			}
			if (index > 0 && prop.name === 'children') {
				bound[prop.name] = queue.splice(index, 1)[0]
				continue
			}
			if (prop.required) {
				bound[prop.name] = queue.shift()!
				continue
			}
			// 可选槽：值不属于这里就留给后面的槽
		}

		if (queue.length)
			this.warn(call.line, `组件 ${spec.name} 有 ${queue.length} 个多余参数，已忽略`)
		return bound
	}

	/** 形状判断，只回答「这个槽能不能接住这种写法」，不做类型转换 */
	private fits(prop: PropSpec, expr: Expr): boolean {
		if (expr.kind === 'literal') {
			const value = expr.value
			if (value === null)
				return !prop.required
			switch (prop.kind) {
				case 'string': return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
				case 'number': return typeof value === 'number' || (typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Number(value)))
				case 'boolean': return typeof value === 'boolean' || value === 'true' || value === 'false'
				case 'enum': return typeof value === 'string'
				case 'nodes': return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
				default: return false
			}
		}
		if (expr.kind === 'ref' || expr.kind === 'call')
			return prop.kind === 'nodes'
		if (expr.kind === 'array') {
			switch (prop.kind) {
				case 'nodes': return true
				case 'strings': return expr.items.every(item => item.kind === 'literal' && typeof item.value !== 'boolean')
				case 'numbers': return expr.items.every(item => item.kind === 'literal' && typeof item.value === 'number')
				case 'records': return expr.items.every(item => item.kind === 'object')
				default: return false
			}
		}
		if (expr.kind === 'object')
			return prop.kind === 'record' || prop.kind === 'any'
		return false
	}

	private resolve(expr: Expr, depth: number): UiValue {
		switch (expr.kind) {
			case 'literal': return expr.value
			case 'ref': return this.resolveStatement(expr.name, depth)
			case 'array': return expr.items.map(item => this.resolve(item, depth))
			case 'object': {
				const record: UiRecord = {}
				for (const [key, value] of expr.entries)
					record[key] = this.resolve(value, depth)
				return record
			}
			case 'call': return this.evaluateCall(expr, depth + 1)
		}
	}

	private coerce(spec: ComponentSpec, prop: PropSpec, value: UiValue, expr: Expr): UiValue | undefined {
		const fail = (message: string): never => {
			throw new CompileError(`${spec.name}.${prop.name} ${message}`, expr.line, expr.column)
		}
		switch (prop.kind) {
			case 'string': {
				if (value === null || value === undefined) {
					if (prop.required)
						fail('不能为空')
					return undefined
				}
				if (typeof value === 'string')
					return this.text(value, expr)
				if (typeof value === 'number' || typeof value === 'boolean')
					return String(value)
				return fail('需要字符串')
			}
			case 'number': {
				const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN
				if (!Number.isFinite(n))
					return fail('需要数字')
				return Math.min(prop.max ?? Number.POSITIVE_INFINITY, Math.max(prop.min ?? Number.NEGATIVE_INFINITY, n))
			}
			case 'boolean': {
				if (typeof value === 'boolean')
					return value
				if (value === 'true')
					return true
				if (value === 'false')
					return false
				return fail('需要 true / false')
			}
			case 'enum': {
				if (typeof value !== 'string')
					return fail('需要字符串枚举')
				const normalized = normalizeEnum(prop.alias, value)
				if (!prop.values?.includes(normalized)) {
					const fallback = prop.default ?? prop.values?.[0]
					this.warn(expr.line, `${spec.name}.${prop.name} 不认识取值 ${value}，已按 ${fallback} 处理`)
					return fallback
				}
				return normalized
			}
			case 'nodes':
				return this.toChildren(value, fail)
			case 'strings': {
				const items = Array.isArray(value) ? value : [value]
				return items.slice(0, MAX_ITEMS).map((item) => {
					if (item === null || item === undefined)
						return ''
					if (typeof item === 'string')
						return this.text(item, expr)
					if (typeof item === 'number' || typeof item === 'boolean')
						return String(item)
					return fail('需要字符串数组')
				})
			}
			case 'numbers': {
				const items = Array.isArray(value) ? value : [value]
				const numbers: number[] = []
				for (const item of items.slice(0, MAX_ITEMS)) {
					const n = typeof item === 'number' ? item : Number(item)
					if (!Number.isFinite(n))
						return fail('需要数字数组')
					numbers.push(n)
				}
				return numbers
			}
			case 'records': {
				if (!Array.isArray(value))
					return fail('需要对象数组')
				if (value.length > MAX_ITEMS)
					this.warn(expr.line, `${spec.name}.${prop.name} 超过 ${MAX_ITEMS} 条，已截断`)
				return value.slice(0, MAX_ITEMS).map((item) => {
					if (typeof item !== 'object' || item === null || Array.isArray(item) || isUiNode(item))
						return fail('每一项都必须是对象')
					return this.sanitize(item, expr)
				})
			}
			case 'record': {
				if (typeof value !== 'object' || value === null || Array.isArray(value) || isUiNode(value))
					return fail('需要对象')
				return this.sanitize(value, expr)
			}
			case 'any':
				return this.sanitize(value, expr)
		}
	}

	private toChildren(value: UiValue, fail: (message: string) => never): UiChild[] {
		const items = Array.isArray(value) ? value : value === null || value === undefined ? [] : [value]
		if (items.length > MAX_ITEMS)
			fail(`子组件超过 ${MAX_ITEMS} 个`)
		return items.map((item) => {
			if (isUiNode(item))
				return item
			if (typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean')
				return String(item)
			return fail('子节点只能是组件或文本')
		})
	}

	private sanitize(value: UiValue, expr: Expr): UiValue {
		if (value === null || typeof value === 'number' || typeof value === 'boolean')
			return value
		if (typeof value === 'string')
			return this.text(value, expr)
		if (Array.isArray(value)) {
			if (value.length > MAX_ITEMS)
				this.warn(expr.line, `数组超过 ${MAX_ITEMS} 项，已截断`)
			return value.slice(0, MAX_ITEMS).map(item => this.sanitize(item, expr))
		}
		if (isUiNode(value))
			return value
		const record: UiRecord = {}
		for (const [key, item] of Object.entries(value))
			record[key] = this.sanitize(item, expr)
		return record
	}

	private text(value: string, expr: Expr): string {
		if (value.length <= MAX_STRING)
			return value
		this.warn(expr.line, `字符串超过 ${MAX_STRING} 字符，已截断`)
		return value.slice(0, MAX_STRING)
	}

	private warn(line: number, message: string): void {
		if (this.warnings.length >= 20)
			return
		this.warnings.push({ line, message })
	}
}
