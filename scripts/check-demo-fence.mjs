#!/usr/bin/env node
/**
 * 门禁：`demo` 围栏必须真的展开成「组件 / 用法」两页签。
 *
 * ## 抓的是什么
 *
 * `src/plugins/mdc.ts` 把
 *
 *     ```demo
 *     ::alert
 *     你好
 *     ::
 *     ```
 *
 * 展开成 `<Tab>` 的「现场效果 / 组件语法」两栏：正文按 MDC 渲染，原文逐字进
 * 语法栏。两处**坏了不会变红**：
 *
 * - **围栏被提前截断**：正文里含三反引号而外层也只写三反引号时，mdast 在第一个
 *   三反引号处闭合，正文缺一大截，剩下的以普通 markdown 身份漏进页面；
 * - **围栏根本没展开**（改坏了转换器、或围栏信息写错被跳过）。
 *
 * 所以判据落在**产物**上：「组件语法」代码块的正文必须与源文件里围栏正文
 * **逐字相同**，且页面里「组件语法」页签的个数必须等于本页 demo 围栏的个数。
 *
 * ## 源侧判据
 *
 * - 正文不能为空
 * - 围栏长度必须严格大于正文里最长的反引号串
 * - 围栏必须闭合
 *
 * ## 用法
 *
 *     node scripts/check-demo-fence.mjs
 *
 * 退出码：0 = 通过；1 = 有问题；2 = 脚本自身跑不起来（缺 dist 等）
 */
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { DIST, REPO_ROOT } from './lib/paths.mjs'
import { walkFiles } from './lib/walk.mjs'

const ROOT = REPO_ROOT
const SRC = join(ROOT, 'src')
const CONTENT = join(SRC, 'content')

/** 围栏语言，即转换器的标记 */
const LANG = 'demo'
/** 「组件语法」页签的文字。改了 src/plugins/mdc.ts 的 TABS 要同步改这里 */
const USAGE_TAB = '组件语法'
/** 语法栏围栏的语言，与 `renderDemo()` 里写死的 info 一致 */
const USAGE_LANG = 'md'

function fail(problems) {
	for (const p of problems)
		console.error(`  FAIL  ${p}`)
	console.error(`\nRESULT: FAIL - ${problems.length} 处问题`)
	process.exit(1)
}

function fatal(message) {
	console.error(`ERROR: ${message}`)
	console.error('RESULT: ERROR - 门禁自己跑不起来，不算数')
	process.exit(2)
}

/** 与 `plugins/mdc.ts` 的围栏扫描同口径：同字符、长度不小于开启围栏、info 为空 */
function scanFences(source) {
	const lines = source.split(/\r?\n/)
	const out = []
	let open = null
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i]
		const m = /^\s*(`{3,}|~{3,})/.exec(line)
		if (!m) {
			if (open)
				open.body.push(line)
			continue
		}
		const fence = m[1]
		const info = line.slice(m[0].length).trim()
		if (open) {
			if (fence[0] === open.char && fence.length >= open.len && !info) {
				out.push({ ...open, body: open.body.join('\n') })
				open = null
			}
			else {
				open.body.push(line)
			}
			continue
		}
		open = { char: fence[0], len: fence.length, info, lang: info.split(/\s+/)[0] ?? '', body: [], line: i + 1 }
	}
	return { fences: out, unclosed: open }
}

function longestBacktickRun(text) {
	let longest = 0
	for (const m of text.matchAll(/`+/g))
		longest = Math.max(longest, m[0].length)
	return longest
}

/** 与 `content.config.ts` 的 `generateId()` 同一套规则 */
function routeOf(file, source) {
	const permalink = /^permalink:\s*(\S+)\s*$/m.exec(source)?.[1]
	if (permalink)
		return permalink.replace(/^\/+|\/+$/g, '')
	let rel = file.replace(CONTENT, '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/\.[^./]+$/, '')
	rel = rel.replace(/(^|\/)index$/, '$1').replace(/\/+$/, '')
	const cfg = readFileSync(join(SRC, 'config/blog.ts'), 'utf8')
	const hide = /hidePostPrefix:\s*(true|false)/.exec(cfg)?.[1] === 'true'
	if (hide && rel.startsWith('posts/'))
		rel = rel.slice('posts/'.length)
	return rel
}

function normalizeText(s) {
	return s.replace(/\r\n/g, '\n').replace(/\s+$/, '')
}

const ENTITIES = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': '\'', '&apos;': '\'', '&amp;': '&' }

function decode(s) {
	return s.replace(/&(?:lt|gt|quot|apos|#39|amp);/g, m => ENTITIES[m] ?? m)
}

/** 产物里每个代码块 figure：文件名、语言、正文 */
function figuresOf(html) {
	const out = []
	for (const m of html.matchAll(/<figure class="z-codeblock"[^>]*>([\s\S]*?)<\/figure>/g)) {
		const block = m[1]
		const caption = /<figcaption>([\s\S]*?)<\/figcaption>/.exec(block)?.[1] ?? ''
		const fileM = /<span class="filename">([\s\S]*?)<\/span>/.exec(caption)
		const langM = /<span class="language">([\s\S]*?)<\/span>/.exec(caption)
		const body = block.slice(block.indexOf('</figcaption>') + '</figcaption>'.length)
		out.push({
			filename: fileM ? decode(fileM[1].replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim() : undefined,
			lang: langM ? langM[1].trim() : undefined,
			text: decode(body.replace(/<[^>]*>/g, '')),
		})
	}
	return out
}

// ── 源侧 ───────────────────────────────────────────────────────────────────
const problems = []
const perFile = new Map()

for (const file of walkFiles(CONTENT, { ext: '.mdx' })) {
	const source = readFileSync(file, 'utf8')
	const { fences, unclosed } = scanFences(source)
	if (unclosed)
		problems.push(`${file}:${unclosed.line} 围栏没有闭合（起始于第 ${unclosed.line} 行）`)

	const demos = []
	for (const fence of fences) {
		if (fence.lang !== LANG)
			continue
		const body = normalizeText(fence.body)
		if (!body)
			problems.push(`${file}:${fence.line} demo 围栏正文是空的`)
		const run = longestBacktickRun(body)
		if (fence.len <= run)
			problems.push(`${file}:${fence.line} demo 围栏只有 ${fence.len} 个反引号，正文里有 ${run} 连的，正文会被截断`)
		demos.push({ line: fence.line, body })
	}
	if (demos.length)
		perFile.set(file, demos)
}

if (!perFile.size) {
	console.log('OK: src/content 下没有 demo 围栏')
	process.exit(0)
}
if (problems.length)
	fail(problems)

// ── 产物侧 ─────────────────────────────────────────────────────────────────
if (!statSync(DIST).isDirectory())
	fatal('dist/ 不存在，先 pnpm build')

for (const [file, demos] of perFile) {
	const source = readFileSync(file, 'utf8')
	const route = routeOf(file, source)
	const htmlPath = join(DIST, route, 'index.html')
	let html
	try {
		html = readFileSync(htmlPath, 'utf8')
	}
	catch {
		fail([`${file} 推导出路由 /${route}，但产物 ${htmlPath.slice(ROOT.length + 1)} 不存在`])
	}

	const figures = figuresOf(html)
	for (const demo of demos) {
		const label = `${file}:${demo.line}`
		const usage = figures.filter(f => f.lang === USAGE_LANG && !f.filename && normalizeText(f.text) === demo.body)
		if (usage.length === 0)
			fail([`${label} 产物里找不到与围栏正文逐字相同的「${USAGE_TAB}」代码块`])
	}

	const usageTabs = (html.match(new RegExp(`data-tab-select="\\d+"[^>]*>${USAGE_TAB}<`, 'g')) || []).length
	const want = demos.length
	if (usageTabs !== want) {
		fail([`${file} 产物里有 ${usageTabs} 个「${USAGE_TAB}」页签，而本页有 ${want} 个 demo 围栏——${
			usageTabs < want ? '有围栏没展开成页签' : '多出来的用法页签来源不明'}`])
	}
}

const total = [...perFile.values()].reduce((n, d) => n + d.length, 0)
console.log(`OK: ${total} 个 demo 围栏（${perFile.size} 个文件）——都展开成「现场效果 / 组件语法」两页签，语法栏与围栏正文逐字一致。`)
process.exit(0)
