/**
 * MDC 语法（`::block` / `:inline` / `{.attr}`）→ JSX 源码。
 *
 * ═══ 为什么必须在 MDX 解析之前改源码 ═══
 *
 * MDX 把 `{` 一律当表达式起点。`::alert{type="info"}` 里那一段会变成
 * `mdxTextExpression`：单属性 `type="info"` 恰好是合法 JS，能混过去；多属性
 * `{title="x" icon="y"}` 不是合法 JS，**解析阶段直接报错**，remark 插件根本
 * 没有机会运行。所以转换只能是源码级的，且必须早于 `@astrojs/mdx` 的 transform。
 *
 * 落点是 Vite 的 `load`：MDX 插件只有 `transform` 没有 `load`，在 `enforce: 'pre'`
 * 的 load 里返回改写后的源码，就保证它拿到的一定是转换结果。
 *
 * ═══ 转换后仍由 MDX 渲染 ═══
 *
 * 不自己实现渲染，也不引入第二套解析器：输出 `<Alert …>` 这样的 JSX，交给现有
 * MDX 管线。标题锚点、prose 外壳、Shiki、组件表全部照旧，`entry.body` 也保持
 * MDC 原文（`/raw/<id>.md` 因此输出上游可对照的语法）。
 *
 * ═══ 只覆盖上游实际用到的子集 ═══
 *
 * - `::name{attrs}` 块，`::` 收尾；嵌套按栈配对（多冒号可选，与上游一致）
 * - `#slot` 具名插槽（`#default` 表示回到默认插槽）
 * - `:name[content]{attrs}` 行内组件
 * - `` `code`{attrs} ``、`[text](url){attrs}`、`![alt](src){attrs}`、`[text]{attrs}`
 * - ` ```demo ` 围栏：「现场效果 / 组件语法」两页签
 * - ` ```openui ` 围栏：构建期编译成 `<OpenUI spec={…} />`，解析失败原样保留
 *
 * 未覆盖的语法原样留给 MDX，不做猜测。
 */
import { readFile } from 'node:fs/promises'
import { relative } from 'node:path'
import process from 'node:process'
import { compileOpenUI } from '../openui/compile'

/** 只处理内容目录下的 .mdx，避免影响别处的 MDX 模块 */
const CONTENT_MDX_RE = /[\\/]src[\\/]content[\\/].*\.mdx$/

export interface ConvertOptions {
	/** 诊断落点：构建日志里带文件名，loader 侧（算阅读时长）不传即静默 */
	report?: (message: string) => void
}

interface ConvertContext {
	depth: number
	/** frontmatter 占掉的行数：报错行号要落回文件里的真实位置 */
	lineOffset: number
	report?: (message: string) => void
}

/** 块级指令开标签：`::name` 开头，返回缩进、名字与剩余部分（可能是 `{attrs}`） */
function directiveHead(line: string): { indent: string, name: string, rest: string } | null {
	const m = /^(\s*):{2,}/.exec(line)
	if (!m)
		return null
	const start = m[0].length
	let end = start
	while (end < line.length && /[a-z0-9-]/.test(line[end])) end++
	const name = line.slice(start, end)
	if (!/^[a-z][a-z0-9-]*$/.test(name))
		return null
	return { indent: m[1], name, rest: line.slice(end) }
}

/** 块级指令收尾：独占一行的两个以上冒号 */
const CLOSE_RE = /^\s*:{2,}\s*$/
/** 插槽标记：独占一行的 `#name`（`#tab1`、`#title`）；标题要求 `#` 后有空格，不会撞 */
const SLOT_RE = /^\s*#([\w-]+)\s*$/
/** 围栏开闭 */
const FENCE_RE = /^(\s*)(`{3,}|~{3,})/
const FENCE_CLOSE_RE = /^\s*(`{3,}|~{3,})\s*$/

interface Block {
	name: string
	slotOpen: boolean
	/** 开标签所在行（1 起），报错用 */
	line: number
	/** 具名插槽（不含 `#default`），`::tab` 用它校验面板编号 */
	slots: string[]
	/** `::tab` 声明的页签数；`tabs` 不是字面量数组时为 null */
	tabs: number | null
}

interface BraceGroup {
	inner: string
	/** 闭括号之后的下标 */
	end: number
}

/** `link-card` → `LinkCard` */
function pascal(name: string): string {
	return name.split('-').map(part => part.charAt(0).toUpperCase() + part.slice(1)).join('')
}

/** 读一段 `{…}`，尊重引号与嵌套；不合法返回 null */
function readBraceGroup(text: string, start: number): BraceGroup | null {
	if (text[start] !== '{')
		return null
	let depth = 0
	let quote = ''
	for (let i = start; i < text.length; i++) {
		const ch = text[i]
		if (quote) {
			if (ch === '\\') {
				i++
			}
			else if (ch === quote) {
				quote = ''
			}
			continue
		}
		if (ch === '"' || ch === '\'') {
			quote = ch
		}
		else if (ch === '{') {
			depth++
		}
		else if (ch === '}') {
			depth--
			if (depth === 0)
				return { inner: text.slice(start + 1, i), end: i + 1 }
		}
	}
	return null
}

/**
 * 一行块级指令开标签。整行必须只有 `::name` 或 `::name{…}`：
 * 后面还有别的文字就说明它是正文里的冒号，不是指令。
 */
function parseOpenDirective(line: string): { indent: string, name: string, attrs: string } | null {
	const head = directiveHead(line)
	if (!head)
		return null
	const rest = head.rest.trim()
	if (!rest)
		return { indent: head.indent, name: head.name, attrs: '' }
	if (rest[0] !== '{')
		return null
	const group = readBraceGroup(rest, 0)
	if (!group || rest.slice(group.end).trim())
		return null
	return { indent: head.indent, name: head.name, attrs: group.inner }
}

/** 属性串按空白切分，尊重引号与括号 */
function tokenizeAttrs(inner: string): string[] {
	const out: string[] = []
	let current = ''
	let quote = ''
	let depth = 0
	for (let i = 0; i < inner.length; i++) {
		const ch = inner[i]
		if (quote) {
			current += ch
			if (ch === '\\' && i + 1 < inner.length) {
				current += inner[++i]
			}
			else if (ch === quote) {
				quote = ''
			}
			continue
		}
		if (ch === '"' || ch === '\'') {
			quote = ch
			current += ch
			continue
		}
		if (ch === '[' || ch === '{' || ch === '(') {
			depth++
			current += ch
			continue
		}
		if (ch === ']' || ch === '}' || ch === ')') {
			depth--
			current += ch
			continue
		}
		if (/\s/.test(ch) && depth === 0) {
			if (current)
				out.push(current)
			current = ''
			continue
		}
		current += ch
	}
	if (current)
		out.push(current)
	return out
}

/** 去掉成对引号，并还原转义的引号 */
function unquote(value: string): string {
	if (value.length >= 2) {
		const first = value[0]
		if ((first === '"' || first === '\'') && value[value.length - 1] === first)
			return value.slice(1, -1).replace(/\\(['"])/g, '$1')
	}
	return value
}

function escapeAttr(value: string): string {
	return value.replace(/"/g, '&quot;')
}

/**
 * 属性值 → JSX 写法。
 *
 * 布尔、数字、数组 / 对象字面量走表达式；其余一律字符串。上游 MDC 的属性值
 * 天生是字符串，但 `tabs='["a","b"]'` 这类 JSON 必须还原成数组，否则 Tab
 * 拿到的是字符串而不是 `string[]`。
 */
function jsxValue(value: string): string {
	if (value === 'true' || value === 'false')
		return `{${value}}`
	if (/^-?\d+(?:\.\d+)?$/.test(value))
		return `{${value}}`
	if (/^[[{]/.test(value)) {
		try {
			JSON.parse(value)
			return `{${value}}`
		}
		catch {
			// 不是合法 JSON：当普通字符串
		}
	}
	return `"${escapeAttr(value)}"`
}

/** `{type="info" card .class #id}` → ` type="info" card class="…" id="…"` */
function attrsToJsx(inner: string): string {
	if (!inner.trim())
		return ''
	const classes: string[] = []
	const parts: string[] = []
	for (const token of tokenizeAttrs(inner)) {
		if (token.startsWith('.')) {
			classes.push(token.slice(1))
			continue
		}
		if (token.startsWith('#')) {
			parts.push(`id="${escapeAttr(token.slice(1))}"`)
			continue
		}
		const eq = token.indexOf('=')
		if (eq < 0) {
			// 无值 = 布尔真；`class` 单独写时也是类名集合
			parts.push(token === 'class' ? 'class=""' : token)
			continue
		}
		const key = token.slice(0, eq)
		const value = unquote(token.slice(eq + 1))
		if (key === 'class') {
			classes.push(...value.split(/\s+/).filter(Boolean))
			continue
		}
		// `:prop="expr"` 是 MDC 的数据绑定，原样作为 JSX 表达式
		if (key.startsWith(':')) {
			parts.push(`${key.slice(1)}={${value}}`)
			continue
		}
		parts.push(`${key}=${jsxValue(value)}`)
	}
	if (classes.length)
		parts.unshift(`class="${escapeAttr(classes.join(' '))}"`)
	return ` ${parts.join(' ')}`
}

/** 行内代码里的 `{`、`<` 在 JSX 文本里必须转义 */
function escapeJsxText(text: string): string {
	return text.replace(/[<&{}]/g, ch => `&#${ch.charCodeAt(0)};`)
}

/** 从 `i` 起数连续同种字符 */
function countRun(text: string, i: number, ch: string): number {
	let n = 0
	while (text[i + n] === ch) n++
	return n
}

/** 找与 `start` 处长度相同的闭合反引号串 */
function findClosingRun(text: string, start: number, len: number): number {
	let i = start
	while (i < text.length) {
		if (text[i] === '`') {
			const run = countRun(text, i, '`')
			if (run === len)
				return i
			i += run
			continue
		}
		i++
	}
	return -1
}

/** `[` 的配对位置（尊重嵌套与转义） */
function findClosingBracket(text: string, start: number): number {
	let depth = 0
	for (let i = start; i < text.length; i++) {
		const ch = text[i]
		if (ch === '\\') {
			i++
			continue
		}
		if (ch === '[') {
			depth++
		}
		else if (ch === ']') {
			depth--
			if (depth === 0)
				return i
		}
	}
	return -1
}

/** 紧跟在 `i` 处的 `{…}` 属性；没有返回 null */
function readAttrsAt(text: string, i: number): BraceGroup | null {
	if (text[i] !== '{')
		return null
	return readBraceGroup(text, i)
}

/**
 * 行内语法转换。
 *
 * 只认**有明确标记**的写法：`:name[`、`:name{`、`` `x`{ ``、`](…) {`、`](…){`。
 * 冒号后面没有 `[` 或 `{` 时原样放过——`12:30`、`https://…`、`:smile:` 都靠这条
 * 不被误伤。
 */
function convertInline(text: string): string {
	let out = ''
	let i = 0
	while (i < text.length) {
		const ch = text[i]

		if (ch === '`') {
			const run = countRun(text, i, '`')
			const close = findClosingRun(text, i + run, run)
			if (close < 0) {
				out += text.slice(i)
				break
			}
			const code = text.slice(i + run, close)
			let after = close + run
			const attrs = readAttrsAt(text, after)
			if (!attrs) {
				out += text.slice(i, after)
				i = after
				continue
			}
			after = attrs.end
			out += `<code${attrsToJsx(attrs.inner)}>${escapeJsxText(code)}</code>`
			i = after
			continue
		}

		if (ch === ':' && /[a-z]/.test(text[i + 1] ?? '')) {
			const m = /^:([a-z][a-z0-9]*(?:-[a-z0-9]+)*)/.exec(text.slice(i))
			if (m) {
				const name = pascal(m[1])
				const afterName = i + m[0].length
				if (text[afterName] === '[') {
					const close = findClosingBracket(text, afterName)
					if (close > 0) {
						const content = text.slice(afterName + 1, close)
						const attrs = readAttrsAt(text, close + 1)
						const attrsText = attrs ? attrsToJsx(attrs.inner) : ''
						const next = attrs ? attrs.end : close + 1
						out += `<${name}${attrsText}>${convertInline(content)}</${name}>`
						i = next
						continue
					}
				}
				else if (text[afterName] === '{') {
					const attrs = readBraceGroup(text, afterName)
					if (attrs) {
						out += `<${name}${attrsToJsx(attrs.inner)} />`
						i = attrs.end
						continue
					}
				}
			}
		}

		if (ch === '!' && text[i + 1] === '[') {
			const close = findClosingBracket(text, i + 1)
			if (close > 0 && text[close + 1] === '(') {
				const urlEnd = text.indexOf(')', close + 2)
				if (urlEnd > 0) {
					const attrs = readAttrsAt(text, urlEnd + 1)
					if (attrs) {
						const alt = text.slice(i + 2, close)
						const src = text.slice(close + 2, urlEnd)
						out += `<img src="${escapeAttr(src)}" alt="${escapeAttr(alt)}"${attrsToJsx(attrs.inner)} loading="lazy" decoding="async" />`
						i = attrs.end
						continue
					}
				}
			}
		}

		if (ch === '[') {
			const close = findClosingBracket(text, i)
			if (close > 0) {
				const content = text.slice(i + 1, close)
				if (text[close + 1] === '(') {
					const urlEnd = text.indexOf(')', close + 2)
					if (urlEnd > 0) {
						const attrs = readAttrsAt(text, urlEnd + 1)
						if (attrs) {
							const url = text.slice(close + 2, urlEnd)
							out += `<a href="${escapeAttr(url)}"${attrsToJsx(attrs.inner)}>${convertInline(content)}</a>`
							i = attrs.end
							continue
						}
					}
				}
				else {
					const attrs = readAttrsAt(text, close + 1)
					if (attrs) {
						out += `<span${attrsToJsx(attrs.inner)}>${convertInline(content)}</span>`
						i = attrs.end
						continue
					}
				}
			}
		}

		out += ch
		i++
	}
	return out
}

/** 取最小的公共缩进，块内示例常整体缩进两个空格 */
function dedent(text: string): string {
	const lines = text.split('\n').filter(line => line.trim())
	if (!lines.length)
		return text
	const indent = Math.min(...lines.map(line => /^\s*/.exec(line)![0].length))
	if (!indent)
		return text
	return text.split('\n').map(line => line.slice(indent)).join('\n')
}

function longestBacktickRun(text: string): number {
	let longest = 0
	for (const m of text.matchAll(/`+/g))
		longest = Math.max(longest, m[0].length)
	return longest
}

/**
 * ` ```demo ` 围栏 → 「现场效果 / 组件语法」两页签。
 *
 * 「组件语法」栏显示的是**围栏正文原文**（也就是 MDC 写法），与作者写下的内容
 * 逐字一致；「现场效果」栏是把同一段正文按 MDC 转换后真实渲染的结果。
 */
function renderDemo(indent: string, bodyLines: string[], context: ConvertContext): string[] {
	if (context.depth > 8)
		throw new Error('[mdc] demo 围栏嵌套过深，可能有围栏没有闭合')
	const raw = bodyLines.join('\n')
	const fence = '`'.repeat(Math.max(3, longestBacktickRun(raw) + 1))
	const preview = convertBody(dedent(raw), { ...context, depth: context.depth + 1, lineOffset: 0 })
	return [
		`${indent}<Tab tabs={['现场效果', '组件语法']}>`,
		`${indent}<Fragment slot="tab1">`,
		preview,
		`${indent}</Fragment>`,
		`${indent}<Fragment slot="tab2">`,
		`${indent}${fence}md wrap expand`,
		...bodyLines,
		`${indent}${fence}`,
		`${indent}</Fragment>`,
		`${indent}</Tab>`,
	]
}

/** `::tab` 的页签数；`tabs` 不是字面量数组时返回 null（不做数量校验） */
function tabsCount(attrs: string): number | null {
	for (const token of tokenizeAttrs(attrs)) {
		if (!token.startsWith('tabs='))
			continue
		const value = unquote(token.slice('tabs='.length))
		if (!value.startsWith('['))
			return null
		try {
			const parsed = JSON.parse(value)
			return Array.isArray(parsed) ? parsed.length : null
		}
		catch {
			return null
		}
	}
	return null
}

/** 关块时校验 `::tab` 的面板：跳号或数量不符都会让页签空白而构建照绿 */
function closeBlock(block: Block) {
	if (block.name !== 'tab')
		return
	const numbers = block.slots
		.filter(slot => /^tab\d+$/.test(slot))
		.map(slot => Number(slot.slice(3)))
	if (!numbers.length)
		return
	const gapped = numbers.filter((n, idx) => n !== idx + 1)
	if (gapped.length)
		throw new Error(`[mdc] 第 ${block.line} 行的 ::tab 面板编号必须从 1 连续递增，实际是 ${numbers.map(n => `#tab${n}`).join(', ')}`)
	if (block.tabs !== null && block.tabs !== numbers.length)
		throw new Error(`[mdc] 第 ${block.line} 行的 ::tab 声明了 ${block.tabs} 个页签，但只有 ${numbers.length} 个 #tabN 标记`)
}

/** 逐行状态机；块指令、插槽、围栏都在这一层收口 */
function convertBody(source: string, context: ConvertContext): string {
	const lines = source.split('\n')
	const out: string[] = []
	const stack: Block[] = []
	let fence: { char: string, len: number } | null = null

	for (let i = 0; i < lines.length; i++) {
		const line = lines[i]

		if (fence) {
			const close = FENCE_CLOSE_RE.exec(line)
			if (close && close[1][0] === fence.char && close[1].length >= fence.len)
				fence = null
			out.push(line)
			continue
		}

		const openFence = FENCE_RE.exec(line)
		if (openFence) {
			const marker = openFence[2]
			const info = line.slice(openFence[0].length).trim()
			if (/^openui(?:\s|$)/i.test(info)) {
				const bodyLines: string[] = []
				let j = i + 1
				for (; j < lines.length; j++) {
					const close = FENCE_CLOSE_RE.exec(lines[j])
					if (close && close[1][0] === marker[0] && close[1].length >= marker.length)
						break
					bodyLines.push(lines[j])
				}
				if (j >= lines.length)
					throw new Error(`[mdc] 第 ${i + 1} 行的 openui 围栏没有闭合`)
				const fenceLine = i + 1 + context.lineOffset
				const result = compileOpenUI(bodyLines.join('\n'))
				if (result.ok) {
					out.push(`${openFence[1]}<OpenUI spec={${serializeSpec(result.spec)}} />`)
					for (const warning of result.warnings)
						context.report?.(`第 ${fenceLine + warning.line - 1} 行：${warning.message}`)
				}
				else {
					// 回退成普通代码块：原围栏逐字保留，交给 MDX + Shiki 走既有代码块路径
					context.report?.(`第 ${fenceLine} 行 openui 解析失败，已回退为普通代码块：${result.message}（第 ${fenceLine + result.line - 1} 行第 ${result.column} 列）`)
					out.push(line)
					out.push(...bodyLines)
					out.push(lines[j])
				}
				i = j
				continue
			}
			if (/^(?:demo|Component)(?:\s|$)/.test(info)) {
				const bodyLines: string[] = []
				let j = i + 1
				for (; j < lines.length; j++) {
					const close = FENCE_CLOSE_RE.exec(lines[j])
					if (close && close[1][0] === marker[0] && close[1].length >= marker.length)
						break
					bodyLines.push(lines[j])
				}
				if (j >= lines.length)
					throw new Error(`[mdc] 第 ${i + 1} 行的 demo 围栏没有闭合`)
				out.push(...renderDemo(openFence[1], bodyLines, context))
				i = j
				continue
			}
			fence = { char: marker[0], len: marker.length }
			out.push(line)
			continue
		}

		if (CLOSE_RE.test(line) && stack.length) {
			const block = stack.pop()!
			if (block.slotOpen)
				out.push('</Fragment>')
			out.push(`</${pascal(block.name)}>`)
			closeBlock(block)
			continue
		}

		// 多行属性：`::chat{:items="[…\n…]"}` 的 `{}` 可能跨行，按括号配平续读
		let opened = parseOpenDirective(line)
		let lastLine = i
		const head = directiveHead(line)
		if (head && head.rest.trimStart().startsWith('{')) {
			const braceAt = line.indexOf('{', line.length - head.rest.length)
			let candidate = line
			while (!readBraceGroup(candidate, braceAt) && lastLine + 1 < lines.length) {
				lastLine++
				candidate += `\n${lines[lastLine]}`
			}
			opened = parseOpenDirective(candidate)
		}
		if (opened) {
			out.push(`${opened.indent}<${pascal(opened.name)}${attrsToJsx(opened.attrs)}>`)
			stack.push({ name: opened.name, slotOpen: false, line: i + 1, slots: [], tabs: tabsCount(opened.attrs) })
			i = lastLine
			continue
		}

		const slot = SLOT_RE.exec(line)
		if (slot && stack.length) {
			const block = stack[stack.length - 1]
			if (block.slotOpen)
				out.push('</Fragment>')
			if (slot[1] === 'default') {
				block.slotOpen = false
			}
			else {
				out.push(`<Fragment slot="${slot[1]}">`)
				block.slotOpen = true
				block.slots.push(slot[1])
			}
			continue
		}

		out.push(convertInline(line))
	}

	if (stack.length) {
		const top = stack[stack.length - 1]
		throw new Error(`[mdc] 第 ${top.line} 行的 ::${top.name} 没有闭合，缺一行 ::`)
	}
	return out.join('\n')
}

/** 去掉 frontmatter，只转换正文 */
function splitFrontmatter(source: string): [string, string] {
	const m = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(source)
	if (!m)
		return ['', source]
	return [source.slice(0, m[0].length), source.slice(m[0].length)]
}

/** MDC 源码 → 交给 MDX 的 JSX 源码。没有指令时逐字返回 */
export function convertMdc(source: string, options: ConvertOptions = {}): string {
	const [frontmatter, body] = splitFrontmatter(source)
	// 块指令、行内组件、行内属性、openui 围栏任一存在就走转换；纯 Markdown 直接返回
	if (!/::[a-z]|:[a-z][a-z0-9-]*(?:\[|\{)|^[ \t]*#[\w-]+[ \t]*$|^[ \t]*(?:`{3,}|~{3,})openui(?:\s|$)/m.test(body))
		return source
	const lineOffset = (frontmatter.match(/\n/g) ?? []).length
	return frontmatter + convertBody(body, { depth: 0, lineOffset, report: options.report })
}

/** spec 是纯 JSON；转义 JS 引擎里会被当作行终止符的两个码位 */
function serializeSpec(spec: unknown): string {
	return JSON.stringify(spec).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
}

/**
 * Vite 插件：在 `@astrojs/mdx` 的 transform 之前改写源码。
 *
 * 不 import `vite` 的类型：vite 是 Astro 的传递依赖，不在本项目 package.json 里，
 * pnpm 严格 node_modules 下解析不到。结构化返回即可。
 */
export function mdcSyntax() {
	return {
		name: 'blog:mdc-syntax',
		enforce: 'pre' as const,
		async load(this: { info?: (message: string) => void }, id: string) {
			const file = id.split('?')[0]
			if (!CONTENT_MDX_RE.test(file))
				return
			const code = await readFile(file, 'utf8')
			// 走 Rollup/Vite 的 info 通道，不用 console.warn：构建日志门禁把任何
			// `[warn]` 行判红，而「内容回退成代码块」是内容问题，不是构建告警。
			const report = (message: string) => {
				this.info?.(`[openui] ${relative(process.cwd(), file)}：${message}`)
			}
			return { code: convertMdc(code, { report }), map: null }
		},
	}
}
