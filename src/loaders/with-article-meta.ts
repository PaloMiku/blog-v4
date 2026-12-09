import type { DataStore, Loader, LoaderContext } from 'astro/loaders'
import type { LoadedSummaries } from '../lib/shared/summaries'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createProcessor } from '@mdx-js/mdx'
import readingTimeOf from 'reading-time'
import remarkGFM from 'remark-gfm'
import { deriveModelIcon, deriveModelLabel, readSummaries } from '../lib/shared/summaries'
import { convertMdc } from '../plugins/mdc'

/**
 * 取文本口径对齐 remark-reading-time：只取 mdast 中 text / code 节点的 value，
 * 无分隔符拼接后交给 reading-time。inlineCode、math、裸 HTML、JSX 属性值、ESM 与
 * `{…}` 表达式都不计入（与基线计数字段一致）。
 *
 * 基线跑在原始 .md 上且带 MDC / math 扩展；这里喂的是 codemod 后的 .mdx，
 * MDC 指令已转为 JSX，所以用 @mdx-js/mdx + GFM 即可。
 */
const mdxProcessor = createProcessor({ jsx: true })
	.use(remarkGFM)
	.freeze()

/**
 * 摘要真相源。每次 load 都要重新读，不能在模块顶层读一次：
 * dev 下改 summaries.json 只会让数据存储失效并重调 `load()`，不会重新执行本模块。
 */
const SUMMARIES_PATH = fileURLToPath(new URL('../data/summaries.json', import.meta.url))

/** 摘要数据目录：dev 下整体交给 watcher */
const SUMMARIES_DIR = fileURLToPath(new URL('../data/', import.meta.url))

/** 每次 `load()` 重新赋值，不在模块顶层初始化 */
let summaries: LoadedSummaries

interface MdastNode {
	type?: string
	value?: unknown
	children?: MdastNode[]
}

/** 复刻 `visit(info, ["text", "code"])`：深度优先、按文档顺序拼接 value */
function collectCountableText(node: MdastNode, sink: string[]): void {
	if (node.type === 'text' || node.type === 'code') {
		if (typeof node.value === 'string')
			sink.push(node.value)
		return
	}
	for (const child of node.children ?? []) collectCountableText(child, sink)
}

/** frontmatter `---` 围栏切分，与 `src/lib/frontmatter.ts` 同口径：只认文件开头的围栏 */
function splitFrontMatter(body: string): { raw: string, content: string } {
	const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(body)
	if (!match)
		return { raw: '', content: body }
	return { raw: match[1], content: body.slice(match[0].length) }
}

/** 取文本，一次解析；解析失败时按正则兜底（与 reading-time 同口径兜底） */
function analyzeBody(body: string): { text: string } {
	try {
		const { content } = splitFrontMatter(body)
		const tree = mdxProcessor.parse(content) as MdastNode
		const sink: string[] = []
		collectCountableText(tree, sink)
		return { text: sink.join('') }
	}
	catch {
		return { text: toPlainTextByRegex(body) }
	}
}

/**
 * MDX 解析万一失败（未预见的语法组合）时的兜底：宁可偏差也别让构建挂掉。
 * 正常路径不会走到这里。
 */
function toPlainTextByRegex(body: string): string {
	return body
		.replace(/^---\r?\n[\s\S]*?\r?\n---/, ' ')
		.replace(/^\s*(?:```|~~~)[^\n]*$/gm, ' ')
		.replace(/`[^`\n]*`/g, ' ')
		.replace(/^\s*(?:import|export)\s[^\n]*$/gm, ' ')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\{[^{}]*\}/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
}

/**
 * 包装 loader，在 load 后补齐 Nuxt 侧由插件/钩子注入的派生字段。
 * glob loader 没有 transform 钩子（collection 上的 transform 会被静默忽略），只能包一层。
 *
 * 补齐三类字段：readingTime、isPost，以及来自 summaries.json 的摘要相关字段。
 *
 * 摘要不在 frontmatter 里（真相源唯一），与正文解析无关，故在 continue 分支之前就挂上；
 * 仍过 digest 比对，否则「只改了 JSON 没改正文」时增量存储会判未变更，摘要改动传不到产物。
 *
 * isPost 只能用 filePath 判断：id 已被 generateId 剥掉 /posts 前缀，而 data store
 * 会把 filePath 存成索引编号，运行时拿不到可读路径。
 *
 * ⚠️ 这里不能做标题 id 归一：MDX 条目走 deferredRender，写入的条目没有 `rendered` 字段，
 * 正文 HTML 是运行时由 MDX 组件产出的。归一的正确位置是 rehype 插件
 * `src/plugins/heading-ids.ts`。
 */
export function withArticleMeta(inner: Loader): Loader {
	const wrapped: Loader = {
		name: `${inner.name}-with-article-meta`,
		load: async (context) => {
			// 每轮 load 重读摘要（理由见 SUMMARIES_PATH）；inner.load 不依赖它
			summaries = readSummaries(SUMMARIES_PATH)

			await inner.load(context)

			applySummaries(context.store, summaries, context.generateDigest)

			/*
			 * dev 下把 src/data/ 交给 watcher 并自己处理事件：Astro 的内容管线只认
			 * src/content/，这个路径的事件会被判 ignored。watcher.add 只解决有没有事件，
			 * 不解决谁来重跑，所以照 glob loader 的做法直接写 store。
			 * 只重写摘要字段、不重跑 inner.load——正文没变，重跑解析无收益。
			 */
			if (context.watcher) {
				context.watcher.add(SUMMARIES_DIR)
				bindSummaryWatcher(context)
			}
		},
	}

	// 透传 schema / createSchema，保留 glob 对内容类型的默认处理
	if ('schema' in inner && inner.schema)
		Object.assign(wrapped, { schema: inner.schema })
	if ('createSchema' in inner && inner.createSchema)
		Object.assign(wrapped, { createSchema: inner.createSchema })

	return wrapped
}

/**
 * 给已加载条目挂摘要字段。两个调用点（完整 load、dev 下 JSON 变更刷新）必须走同一套
 * 派生规则，否则刷新结果与重启重载会不一致。generateDigest 由调用方注入。
 */
function applySummaries(
	store: DataStore,
	file: LoadedSummaries,
	generateDigest: (data: Record<string, unknown>) => string,
): void {
	for (const entry of store.values()) {
		const id = entry.id
		const rec = file.entries[id]
		const hasEntryModel = rec?.model !== undefined
		const legacyMeta = hasEntryModel ? undefined : file.$meta
		const summaryModel = hasEntryModel ? rec?.model ?? '' : legacyMeta?.model ?? ''
		const summaryModelLabel = deriveModelLabel(
			summaryModel,
			rec?.modelLabel ?? legacyMeta?.modelLabel ?? '',
		)
		const summaryModelIcon = deriveModelIcon(summaryModel)
		// summary / seo 与正文无关（来自 JSON），但仍要在 continue 之前注入：
		// 跳过分支会跳过整个循环体，摘要只在这里挂一次的话会漏。
		const withSummary: Record<string, unknown> = { ...entry.data }
		if (rec?.summary)
			withSummary.summary = rec.summary
		if (rec?.seo)
			withSummary.seo = rec.seo
		withSummary.summaryModel = summaryModelLabel
		withSummary.summaryModelIcon = summaryModelIcon
		// 完整 ID 也带上：Excerpt 要拿它算厂商色相（`deriveModelHue`）。
		// 展示名是被剥过厂商词的，单看它算不出是哪一家。
		withSummary.summaryModelId = summaryModel

		if (entry.data.isPost !== undefined && entry.data.readingTime) {
			// 派生字段齐了，但摘要仍要写盘——JSON 可能变了而正文没变。
			// 用 generateDigest(合并后的 data) 比对，摘要变了就落库，没变就跳过。
			const digest = generateDigest(withSummary)
			if (entry.digest !== digest)
				store.set({ ...entry, data: withSummary, digest })
			continue
		}

		const isPost = /[\\/]posts[\\/]/.test(entry.filePath ?? '')

		// `.md` / `.mdx` 统一走 mdast：Nuxt 侧数的是 mdast 文本节点，
		// 渲染后的 HTML（含标签实体）反而无法对齐。
		// 正文是 MDC：先转换成 JSX（多属性指令会让 MDX 解析失败），再数 text/code。
		const { text } = entry.body
			? analyzeBody(convertMdc(entry.body))
			: { text: '' }

		const data: Record<string, unknown> = { ...withSummary, isPost }
		if (text && !entry.data.readingTime)
			data.readingTime = readingTimeOf(text)

		// 同步刷新 digest，否则增量存储会判定为「未变更」而丢弃本次写入
		store.set({ ...entry, data, digest: generateDigest(data) })
	}
}

/** dev 下监听 src/data/，摘要 JSON 一变就按 glob loader 的做法直接写 store */
function bindSummaryWatcher(context: LoaderContext): void {
	const { watcher, store } = context
	if (!watcher)
		return

	/*
	 * 用文件路径判据，且只认 summaries.json 本身。
	 * `src/data/` 下将来可能放别的 JSON（图标清单之类），它们不该触发整站摘要刷新。
	 */
	const onSummariesChanged = debounce(() => {
		try {
			summaries = readSummaries(SUMMARIES_PATH)
			applySummaries(store, summaries, context.generateDigest)
			context.logger.info('Reloaded summaries from src/data/summaries.json')
		}
		catch (e) {
			// JSON 写到一半被读、或语法错误时保留旧摘要，下次改动会重试
			context.logger.error(`Failed to reload summaries: ${(e as Error).message}`)
		}
	}, 120)

	watcher.on('change', (changedPath) => {
		if (path.resolve(changedPath) === path.resolve(SUMMARIES_PATH))
			onSummariesChanged()
	})
	watcher.on('add', (addedPath) => {
		if (path.resolve(addedPath) === path.resolve(SUMMARIES_PATH))
			onSummariesChanged()
	})
}

/** 合并短时间内的连续事件，避免 `/write` 一次落盘多个字段时反复刷新 */
function debounce(fn: () => void, ms: number): () => void {
	let timer: ReturnType<typeof setTimeout> | undefined
	return () => {
		clearTimeout(timer)
		timer = setTimeout(fn, ms)
	}
}
