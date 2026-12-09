#!/usr/bin/env node
/**
 * 门禁：`::tab` 的 `#tabN` 面板必须与 `tabs` 声明对得上。
 *
 * ## 抓的是什么
 *
 * `src/plugins/mdc.ts` 在源码转换阶段把 `::tab{tabs='[…]'}` 里的 `#tabN`
 * 展开成 `<Fragment slot="tabN">`。数量对不上或编号跳号时，那个页签会**空白**，
 * 而构建仍然绿（Tab 组件按 `tabs.length` 静态取槽位，取不到就是空）。
 * 转换器本身会抛错拦住这两类，但那是构建期；本门禁只读源文件，毫秒级，
 * 在改内容的那一刻就能红。
 *
 * ## 判据
 *
 * 1. 每个 `#tabN` 标记都必须落在某个 `::tab` 块里；落在外面会被当普通段落渲染
 * 2. 编号必须从 1 连续递增
 * 3. 标记数必须等于 `tabs` 数组长度（`tabs='["a","b"]'` 只认 JSON 数组）
 *
 * ## 用法
 *
 *     node scripts/check-tab-slots.mjs
 *
 * 退出码：0 = 通过；1 = 有问题
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { REPO_ROOT } from './lib/paths.mjs'
import { walkFiles } from './lib/walk.mjs'

const CONTENT = join(REPO_ROOT, 'src', 'content')

/** 面板标记：独占一行的 `#tab1` */
const MARK_RE = /^#tab(\d+)[ \t]*$/
/** 块级指令收尾 */
const CLOSE_RE = /^\s*:{2,}\s*$/
const FENCE_RE = /^\s*(`{3,}|~{3,})/
const FENCE_CLOSE_RE = /^\s*(`{3,}|~{3,})\s*$/

/** 块级指令头：缩进后的 `::name`，返回名字与剩余部分 */
function directiveHead(line) {
	const m = /^\s*:{2,}/.exec(line)
	if (!m)
		return null
	const start = m[0].length
	let end = start
	while (end < line.length && /[a-z0-9-]/.test(line[end])) end++
	const name = line.slice(start, end)
	if (!/^[a-z][a-z0-9-]*$/.test(name))
		return null
	return { name, rest: line.slice(end) }
}

/** 从指令属性里取 `tabs='[…]'` 的长度；取不到返回 null */
function declaredTabs(attrs) {
	const m = /(?:^|\s)tabs=("[^"]*"|'[^']*')/.exec(attrs)
	if (!m)
		return null
	const raw = m[1].slice(1, -1)
	if (!raw.startsWith('['))
		return null
	try {
		const value = JSON.parse(raw)
		return Array.isArray(value) ? value.length : null
	}
	catch {
		return null
	}
}

const problems = []
let tabs = 0

for (const file of walkFiles(CONTENT, { ext: '.mdx' })) {
	const source = readFileSync(file, 'utf8').replace(/\r\n/g, '\n')
	if (!/^#tab\d+[ \t]*$/m.test(source))
		continue
	const rel = file.slice(REPO_ROOT.length + 1).replace(/\\/g, '/')
	const lines = source.split('\n')

	const stack = []
	let fence = null
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i]
		const lineNo = i + 1

		if (fence) {
			const close = FENCE_CLOSE_RE.exec(line)
			if (close && close[1][0] === fence.char && close[1].length >= fence.len)
				fence = null
			continue
		}
		const open = FENCE_RE.exec(line)
		if (open) {
			fence = { char: open[1][0], len: open[1].length }
			continue
		}

		if (CLOSE_RE.test(line)) {
			const block = stack.pop()
			if (block?.name === 'tab')
				checkTab(block, rel)
			continue
		}

		const directive = directiveHead(line)
		if (directive && directive.rest.trim().startsWith('{')) {
			stack.push({ name: directive.name, tabs: declaredTabs(directive.rest), marks: [], line: lineNo })
			continue
		}
		if (directive && !directive.rest.trim()) {
			stack.push({ name: directive.name, tabs: null, marks: [], line: lineNo })
			continue
		}

		const mark = MARK_RE.exec(line.trim())
		if (mark) {
			const owner = [...stack].reverse().find(b => b.name === 'tab')
			if (!owner) {
				problems.push(`${rel}:${lineNo} #tab${mark[1]} 不在任何 ::tab 块里，会作为字面段落渲染在页面上`)
				continue
			}
			owner.marks.push({ n: Number(mark[1]), line: lineNo })
		}
	}
}

function checkTab(block, rel) {
	tabs++
	if (!block.marks.length)
		return
	const gapped = block.marks.filter((m, idx) => m.n !== idx + 1)
	if (gapped.length) {
		problems.push(`${rel}:${block.line} 面板编号不是从 1 连续递增：${block.marks.map(m => `#tab${m.n}`).join(', ')}。跳号会生成 Tab 不认识的 slot，那个页签空白而构建照样绿`)
		return
	}
	if (block.tabs !== null && block.tabs !== block.marks.length) {
		problems.push(`${rel}:${block.line} 声明了 ${block.tabs} 个页签，却有 ${block.marks.length} 个 #tabN 标记`)
	}
}

if (problems.length) {
	console.error(`\n✗ #tabN 面板语法有 ${problems.length} 处问题：\n`)
	for (const p of problems)
		console.error(`  - ${p}`)
	process.exit(1)
}
console.log(`OK: ${tabs} 个 ::tab 块的面板标记编号连续、数量与 tabs 声明一致、无游离标记。`)
process.exit(0)
