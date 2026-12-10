/**
 * OpenUI Lang 的解析器（源码 → 表达式树）。
 *
 * 只覆盖**手写程序**用得上的子集，不做模型流式输出的容错恢复：
 *
 * - 语句 `name = Call(...)`，一行一条，也允许跨行（括号没闭合就继续读）
 * - 参数：位置参数 + 具名参数（`key: value` 与 `key = value` 两种写法）
 * - 字面量：字符串（单 / 双引号）、数字、布尔、`null` / `None` / `nil`、
 *   数组、对象（键可带引号），Python 风格的 `True` / `False` 一并归一
 * - 值可以是另一条语句的名字（引用），也可以是内联的组件调用
 * - 注释：`//` 行注释与 `/* *\/` 块注释
 *
 * 语法错误一律带行列号抛 `OpenUiSyntaxError`；解析**不**做任何类型判断，
 * 那是 `compile.ts` 的职责。
 */

export interface ExprBase {
	line: number
	column: number
}

export type Expr
	= | (ExprBase & { kind: 'literal', value: string | number | boolean | null })
		| (ExprBase & { kind: 'ref', name: string })
		| (ExprBase & { kind: 'array', items: Expr[] })
		| (ExprBase & { kind: 'object', entries: Array<[string, Expr]> })
		| (ExprBase & { kind: 'call', name: string, args: Expr[], named: Record<string, Expr> })

export interface Statement {
	name: string
	call: Extract<Expr, { kind: 'call' }>
	line: number
}

export class OpenUiSyntaxError extends Error {
	readonly line: number
	readonly column: number

	constructor(message: string, line: number, column: number) {
		super(message)
		this.name = 'OpenUiSyntaxError'
		this.line = line
		this.column = column
	}
}

const ESCAPES: Record<string, string> = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v' }

const LITERALS: Record<string, string | number | boolean | null> = {
	true: true,
	false: false,
	null: null,
	none: null,
	nil: null,
	undefined: null,
}

/** 语句体里的合法名字：首字母 + [A-Za-z0-9_$] */
const IDENT_RE = /[a-z_$][\w$]*/iy

export function parseProgram(source: string): Statement[] {
	return new Parser(source).parseProgram()
}

class Parser {
	private pos = 0
	private readonly lines: number[]
	private readonly src: string

	constructor(src: string) {
		this.src = src
		this.lines = [0]
		for (let i = 0; i < src.length; i++) {
			if (src[i] === '\n')
				this.lines.push(i + 1)
		}
	}

	parseProgram(): Statement[] {
		const out: Statement[] = []
		while (true) {
			this.skipTrivia()
			if (this.pos >= this.src.length)
				break
			const start = this.pos
			const name = this.readIdent()
			if (!name)
				throw this.error('语句必须以变量名开头，例如 `root = Stack([...])`')
			this.skipTrivia()
			this.expect('=', `变量 ${name} 后缺少 \`=\``)
			this.skipTrivia()
			const value = this.parseValue()
			if (value.kind !== 'call')
				throw this.error(`变量 ${name} 的值必须是一次组件调用`, start)
			const [line] = this.positionOf(start)
			out.push({ name, call: value, line })
			this.skipTrivia()
			this.consume(';')
		}
		return out
	}

	private parseValue(): Expr {
		this.skipTrivia()
		const start = this.pos
		const [line, column] = this.positionOf(start)
		const at = <T extends Omit<Expr, 'line' | 'column'>>(expr: T): T & ExprBase => ({ ...expr, line, column })
		const ch = this.peek()
		if (ch === undefined)
			throw this.error('缺少值')
		if (ch === '"' || ch === '\'' || ch === '`')
			return at({ kind: 'literal', value: this.readString(ch) })
		if (ch === '[')
			return at(this.parseArray())
		if (ch === '{')
			return at(this.parseObject())
		if (ch === '-' || ch === '.' || (ch >= '0' && ch <= '9'))
			return at({ kind: 'literal', value: this.readNumber() })
		const ident = this.readIdent()
		if (!ident)
			throw this.error(`无法识别的值 \`${ch}\``)
		const lower = ident.toLowerCase()
		if (Object.hasOwn(LITERALS, lower))
			return at({ kind: 'literal', value: LITERALS[lower] })
		if (this.peek() === '(')
			return this.parseCall(ident, start)
		return at({ kind: 'ref', name: ident })
	}

	private parseArray(): { kind: 'array', items: Expr[] } {
		this.expect('[')
		const items: Expr[] = []
		while (true) {
			this.skipTrivia()
			if (this.peek() === ']') {
				this.pos++
				return { kind: 'array', items }
			}
			items.push(this.parseValue())
			this.skipTrivia()
			if (this.peek() === ',') {
				this.pos++
				continue
			}
			this.expect(']', '数组缺少 `]`')
			return { kind: 'array', items }
		}
	}

	private parseObject(): { kind: 'object', entries: Array<[string, Expr]> } {
		this.expect('{')
		const entries: Array<[string, Expr]> = []
		while (true) {
			this.skipTrivia()
			if (this.peek() === '}') {
				this.pos++
				return { kind: 'object', entries }
			}
			const ch = this.peek()
			let key: string
			if (ch === '"' || ch === '\'' || ch === '`') {
				key = this.readString(ch)
			}
			else {
				// 裸键：允许中文、连字符等非 ASCII 写法，读到 `:` 为止。
				// 表头常是中文，强制加引号只会让作者写错一次再回来查文档。
				const start = this.pos
				while (this.pos < this.src.length && !':,'.includes(this.src[this.pos]))
					this.pos++
				key = this.src.slice(start, this.pos).trim()
				if (!key)
					throw this.error('对象的键不能为空')
			}
			this.skipTrivia()
			this.expect(':', `对象的键 ${key} 后缺少 \`:\``)
			entries.push([key, this.parseValue()])
			this.skipTrivia()
			if (this.peek() === ',') {
				this.pos++
				continue
			}
			this.expect('}', '对象缺少 `}`')
			return { kind: 'object', entries }
		}
	}

	private parseCall(name: string, start: number): Expr {
		this.expect('(')
		const args: Expr[] = []
		const named: Record<string, Expr> = {}
		while (true) {
			this.skipTrivia()
			if (this.peek() === ')') {
				this.pos++
				break
			}
			// 具名参数：标识符后面紧跟 `:` 或单个 `=`。先读标识符再回退，
			// 这样 `Card([a])` 里裸标识符（引用）不会被误吞。
			const save = this.pos
			const key = this.readIdent()
			if (key) {
				this.skipTrivia()
				const c = this.peek()
				const singleEq = c === '=' && this.src[this.pos + 1] !== '='
				if (c === ':' || singleEq) {
					this.pos++
					named[key] = this.parseValue()
				}
				else {
					this.pos = save
					args.push(this.parseValue())
				}
			}
			else {
				args.push(this.parseValue())
			}
			this.skipTrivia()
			if (this.peek() === ',') {
				this.pos++
				continue
			}
			this.expect(')', `组件 ${name} 的参数列表缺少 \`)\``)
			break
		}
		const [line, column] = this.positionOf(start)
		return { kind: 'call', name, args, named, line, column }
	}

	private readString(quote: string): string {
		this.pos++
		let out = ''
		while (this.pos < this.src.length) {
			const ch = this.src[this.pos]
			if (ch === quote) {
				this.pos++
				return out
			}
			if (ch === '\n')
				throw this.error('字符串不能跨行，请用 \\n 转义')
			if (ch !== '\\') {
				out += ch
				this.pos++
				continue
			}
			const next = this.src[this.pos + 1]
			this.pos += 2
			if (next === undefined)
				throw this.error('字符串以反斜杠结尾')
			if (next === 'u') {
				const hex = /^[0-9a-f]{4}/i.exec(this.src.slice(this.pos))
				if (!hex)
					throw this.error('\\u 后面必须是 4 位十六进制')
				out += String.fromCharCode(Number.parseInt(hex[0], 16))
				this.pos += 4
				continue
			}
			out += ESCAPES[next] ?? next
		}
		throw this.error('字符串没有闭合')
	}

	private readNumber(): number {
		const rest = this.src.slice(this.pos)
		const m = /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i.exec(rest)
		if (!m)
			throw this.error('数字格式不正确')
		this.pos += m[0].length
		return Number(m[0])
	}

	private readIdent(): string | null {
		IDENT_RE.lastIndex = this.pos
		const m = IDENT_RE.exec(this.src)
		if (!m)
			return null
		this.pos += m[0].length
		return m[0]
	}

	/** 跳过空白与注释；跨行也在这里处理 */
	private skipTrivia(): void {
		while (this.pos < this.src.length) {
			const ch = this.src[this.pos]
			if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
				this.pos++
				continue
			}
			if (ch === '/' && this.src[this.pos + 1] === '/') {
				while (this.pos < this.src.length && this.src[this.pos] !== '\n') this.pos++
				continue
			}
			if (ch === '/' && this.src[this.pos + 1] === '*') {
				const end = this.src.indexOf('*/', this.pos + 2)
				if (end < 0)
					throw this.error('块注释没有闭合')
				this.pos = end + 2
				continue
			}
			break
		}
	}

	private peek(): string | undefined {
		return this.src[this.pos]
	}

	private consume(ch: string): boolean {
		if (this.src[this.pos] !== ch)
			return false
		this.pos++
		return true
	}

	private expect(ch: string, message = `缺少 \`${ch}\``): void {
		if (this.src[this.pos] !== ch)
			throw this.error(message)
		this.pos++
	}

	private positionOf(index: number): [number, number] {
		let lo = 0
		let hi = this.lines.length - 1
		while (lo < hi) {
			const mid = (lo + hi + 1) >> 1
			if (this.lines[mid] <= index)
				lo = mid
			else
				hi = mid - 1
		}
		return [lo + 1, index - this.lines[lo] + 1]
	}

	private error(message: string, index = this.pos): OpenUiSyntaxError {
		const [line, column] = this.positionOf(Math.min(index, this.src.length))
		return new OpenUiSyntaxError(message, line, column)
	}
}
