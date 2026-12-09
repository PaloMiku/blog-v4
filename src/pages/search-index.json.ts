import type { APIRoute } from 'astro'
import { getCollection } from 'astro:content'
import GithubSlugger from 'github-slugger'
import { nuxtHeadingId } from '../lib/slug'

/**
 * 搜索索引（构建期静态 JSON），对应 Nuxt 的
 * `queryCollectionSearchSections('content', { ignoredTags: ['pre'] })`。
 *
 * 做成端点而非内联 ModalHost：索引量级百 KB，内联会让每页 HTML 都背上它，
 * 而多数访客不打开搜索框；端点形式首次打开时才 fetch 一次。
 *
 * 返回结构与基线一致（SearchItem 依赖 id/title/titles/content/level）。
 * 锚点用 github-slugger，与 Astro 给 heading 生成 id 的库同源，避免锚点对不上。
 */

export const prerender = true

/** 一个搜索结果节 */
export interface SearchSection {
	id: string
	title: string
	titles: string[]
	content: string
	level: number
}

const HEADING_RE = /^(#{1,6})\s+(\S.*)$/
/**
 * 围栏代码块：开启行最多 3 个前导空格；闭合行须同种标记、长度不短于开启行。
 * 长度条件不能省——存在长围栏嵌套短围栏的文档，只做「遇 ``` 翻转」会搅乱状态。
 */
const FENCE_OPEN_RE = /^\s{0,3}(`{3,}|~{3,})/
const FENCE_CLOSE_RE = /^\s{0,3}(`{3,}|~{3,})\s*$/
/** MDX 的 ESM 语句（import / export 开头的那一类），可能跨行 */
const ESM_RE = /^\s*(?:import|export)\b/
/** 列表项与引用行前缀 */
const LIST_RE = /^\s*(?:[-*+]|\d+[.)])\s+/
const BLOCKQUOTE_RE = /^\s*>+\s?/
/** 表格分隔行 `| --- | --- |` */
const TABLE_DELIM_RE = /^[-\s:|][-\s:]*\|[-\s:|]*$/
/** 数学公式：`$$...$$` 与 `$...$` */
const MATH_BLOCK_RE = /\$\$[\s\S]*?\$\$/g
const MATH_INLINE_RE = /\$[^$\n]+\$/g
/** 图片 / 链接，保留可见文本 */
const IMAGE_RE = /!\[([^\]]*)\]\([^)]*\)/g
const LINK_RE = /\[([^\]]*)\]\([^)]*\)/g
/** 行内 HTML / JSX 标签，保留标签内文本 */
const TAG_RE = /<\/?[A-Z][^>]*>/gi
/** 自闭合组件（整行只有标签时清空该行） */
const SELF_CLOSING_RE = /<[A-Z][^>]*\/>/gi
/** MDX 表达式与注释 `{...}` */
const MDX_EXPR_RE = /\{[^{}]*\}/g
/** 行内代码定界符，保留内容 */
const INLINE_CODE_RE = /`([^`]*)`/g
/** MDC 行内组件：保留内容、丢掉属性 */
const INLINE_MDC_RE = /:[a-z][a-z0-9-]*\[([^\]]*)\](\{[^}]*\})?/gi
/** MDC 无内容行内组件：整段丢掉 */
const EMPTY_MDC_RE = /:[a-z][a-z0-9-]*\{[^}]*\}/gi
/** MDC 行内属性（链接、图片、代码后面那截） */
const MDC_ATTR_RE = /\{[.#][^{}]*\}|\{[a-z-]+=[^{}]*\}/gi
/** 强调标记 */
const EMPHASIS_RE = /[*_~]{1,3}/g

/** 把一行 Markdown/MDX 压成纯文本 */
function toPlainText(line: string): string {
	return line
		.replace(MATH_BLOCK_RE, ' ')
		.replace(MATH_INLINE_RE, ' ')
		// MDC 行内组件：`:tip[词条]{…}` 只保留词条，`:copy{…}` 整段丢掉
		.replace(INLINE_MDC_RE, '$1')
		.replace(EMPTY_MDC_RE, ' ')
		.replace(IMAGE_RE, '$1')
		.replace(LINK_RE, '$1')
		// 链接/图片/行内代码后面的 MDC 属性串不算正文
		.replace(MDC_ATTR_RE, ' ')
		.replace(SELF_CLOSING_RE, ' ')
		.replace(TAG_RE, ' ')
		.replace(MDX_EXPR_RE, ' ')
		.replace(BLOCKQUOTE_RE, '')
		.replace(LIST_RE, '')
		.replace(TABLE_DELIM_RE, ' ')
		.replace(INLINE_CODE_RE, '$1')
		.replace(EMPHASIS_RE, '')
		.replace(/\s+/g, ' ')
		.trim()
}

/** 去掉可能存在的 frontmatter（glob loader 通常已剥离，这里兜底） */
function stripFrontmatter(body: string): string {
	return body.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '')
}

/**
 * 逐行扫描切节：围栏代码块整体丢弃（对应 ignoredTags: ['pre']），
 * ATX 标题切节，其余行压成纯文本累加到当前节。
 */
function splitSections(body: string, path: string, docTitle: string): SearchSection[] {
	const lines = stripFrontmatter(body).split(/\r?\n/)
	const slugger = new GithubSlugger()

	const sections: SearchSection[] = []
	/** 标题栈：index = 深度 - 1 */
	const headingStack: string[] = []
	let current: SearchSection | null = null
	/** 当前围栏的标记与长度；null 表示不在围栏内 */
	let fence: { marker: string, length: number } | null = null
	let inEsm = false

	/** 开一节；`level` 为 0 表示文章自身（首个标题之前的正文） */
	function startSection(level: number, title: string, anchor: string) {
		// 标题多从 ## 起，headingStack[0] 是空洞；不过滤会序列化成 [null]，客户端 split 时炸
		const titles = level === 0 ? [] : headingStack.slice(0, level - 1).filter((t): t is string => Boolean(t))
		current = {
			id: anchor ? `${path}#${anchor}` : path,
			title: title || docTitle,
			titles,
			content: '',
			level: level === 0 ? 1 : level,
		}
		sections.push(current)
	}

	/** 首节对应文章自身：即使正文首个标题不是 `##` 也能被标题搜到 */
	function ensureFirstSection() {
		if (!sections.length)
			startSection(0, docTitle, '')
	}

	for (const line of lines) {
		// 围栏优先于一切：围栏里的 `# xxx` 是代码注释，不是标题
		if (fence) {
			const close = FENCE_CLOSE_RE.exec(line)
			if (close && close[1][0] === fence.marker && close[1].length >= fence.length)
				fence = null
			continue
		}
		const open = FENCE_OPEN_RE.exec(line)
		if (open) {
			// 反引号围栏的 info string 里不能再出现反引号（CommonMark）
			if (open[1][0] === '`' && line.slice(open[0].length).includes('`'))
				continue
			fence = { marker: open[1][0], length: open[1].length }
			continue
		}

		if (inEsm) {
			// 缩进的非空行是上一条 import/export 的续行
			if (line.trim() && /^\s/.test(line))
				continue
			// 收尾的这一行本身要照常处理，不能一起吃掉
			inEsm = false
		}

		if (ESM_RE.test(line)) {
			inEsm = true
			continue
		}

		const heading = HEADING_RE.exec(line)
		if (heading) {
			const depth = heading[1].length
			// 收尾井号（`## 标题 ##`）在这里剥，正则里不做以免歧义量词
			const text = toPlainText(heading[2].replace(/[ \t]*(?:#+[ \t]*)?$/, ''))
			// slugger 必须按文档顺序消费每一个标题，才能与 Astro 生成的 id 一致。
			// 再过一次 nuxtHeadingId 后处理：DOM 侧（plugins/heading-ids.ts）是
			// slug + 三步后处理，少这一步时 `#123-…`、`a--b` 这类标题的搜索结果
			// 锚点会指向不存在的片段（由 check-heading-ids 第五判据钉住）。
			const anchor = nuxtHeadingId(slugger.slug(text))

			ensureFirstSection()
			headingStack.length = depth - 1
			headingStack[depth - 1] = text
			startSection(depth, text, anchor)
			continue
		}

		// MDC 的块指令、闭合与面板标记都是结构不是正文
		if (/^\s*:{2,}/.test(line) || /^#[\w-]+$/.test(line.trim()))
			continue

		const text = toPlainText(line)
		if (!text)
			continue
		ensureFirstSection()
		// 用空格拼接而不是换行：正文里换行只是排版断句，
		// 拼成一段后高亮片段读起来更连贯
		current!.content = current!.content ? `${current!.content} ${text}` : text
	}

	ensureFirstSection()
	// 丢掉「只有标题没正文」的小节；但保留 level 1 文章节，否则按文章标题搜不到
	return sections.filter(s => s.content || s.level === 1)
}

export const GET: APIRoute = async () => {
	const entries = await getCollection('content')

	const sections = entries.flatMap((entry) => {
		const path = `/${entry.id}`
		const title = entry.data.title ?? entry.id
		return splitSections(entry.body ?? '', path, title)
	})

	return new Response(JSON.stringify(sections), {
		headers: { 'Content-Type': 'application/json' },
	})
}
