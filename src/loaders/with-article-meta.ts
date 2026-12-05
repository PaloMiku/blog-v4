import type { DataStore, Loader, LoaderContext } from 'astro/loaders'
import type { LoadedSummaries } from '../lib/shared/summaries'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createProcessor } from '@mdx-js/mdx'
import readingTimeOf from 'reading-time'
import remarkGFM from 'remark-gfm'
import { deriveModelIcon, deriveModelLabel, readSummaries } from '../lib/shared/summaries'

/**
 * 取文本规则必须逐字对齐 `remark-reading-time@2.1.0`：
 *
 *   node_modules/remark-reading-time/index.js:16-18
 *     visit(info, ["text", "code"], (node) => { text += node.value })
 *   node_modules/remark-reading-time/index.js:20
 *     file.data[attribute] = getReadingTime(text)
 *
 * 即：**只**取 mdast 里 `type` 为 `text` 与 `code` 的节点，把它们的 `value`
 * **无分隔符**直接拼起来，交给 `reading-time`。
 *
 * 由此推出的「计 / 不计」清单：
 * - 计：`text`（段落、标题、强调、链接、引用、列表、表格单元里的文字，
 *   以及 MDC 组件 `children` 里的文字）、`code`（围栏与缩进代码块的**内容**）
 * - 不计：`inlineCode`（另一个节点类型）、`math` / `inlineMath`（`$…$`、`$$…$$`）
 * - 不计：`html` 节点（整块裸 HTML 的 `value` 是原始标签串，**其内部文字不可见**）
 * - 不计：`mdxJsxFlowElement` / `mdxJsxTextElement` 的属性值
 *   （属性落在 `attributes[].value`，是字符串或 ESTree，不是 `text` 节点）
 * - 不计：`mdxjsEsm`（import/export）、`mdxFlowExpression` / `mdxTextExpression`
 *   （`{…}` 表达式，内容是 ESTree）
 *
 * Nuxt 侧的处理器是 `remarkParse → remarkMDC → remarkGFM → remark-math`
 * （见 `@nuxtjs/mdc/dist/runtime/parser/options.js` 与 `nuxt.config.ts:171-180`），
 * 跑在**原始 `.md`** 上。Astro 侧喂进来的是 codemod 产物 `.mdx`，
 * 正文里的 MDC 指令已全部转为 JSX 组件（内容里 `:::` 指令为 0），
 * 所以这里用 `@mdx-js/mdx` 建解析器并补 GFM 扩展即可，无需 MDC 扩展。
 */
const mdxProcessor = createProcessor({ jsx: true })
	.use(remarkGFM)
	.freeze()

/**
 * 摘要真相源。**每次 load 都要重新读**，不能在模块顶层读一次。
 *
 * 这里踩过一次热更新：原先写成模块级 `const summaries = readSummaries(...)`，
 * 而 Vite 在 dev 下改 `summaries.json` 时只会让**数据存储**失效、重新调用
 * loader 的 `load()`，**不会重新执行本模块**（模块图没变）。
 * 后果是改了 JSON 后浏览器毫无反应，只有重启 `pnpm dev` 才看到——
 * 因为那是唯一会让本模块重新求值的动作。
 *
 * 构建期多读一次文件的成本可以忽略；读错了要重启开发服务器才发现，
 * 那个成本高得多。
 */
const SUMMARIES_PATH = fileURLToPath(new URL('../data/summaries.json', import.meta.url))

/** 摘要数据目录：dev 下要整体交给 watcher，见 `load()` 里的说明 */
const SUMMARIES_DIR = fileURLToPath(new URL('../data/', import.meta.url))

/** 每次 `load()` 重新赋值，见上面注释；不在模块顶层初始化 */
let summaries: LoadedSummaries
/**
 * 模型来源优先读取每篇文章的记录；旧记录回退到 `$meta` 中的全局来源。
 * 名称与图标在注入文章数据时按该条目的模型派生。
 */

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

/**
 * frontmatter `---` 围栏切分，与 `src/lib/frontmatter.ts` 的同名函数逐字同口径：
 * 只认文件开头的围栏、要求闭合行前后无其它内容。原先直接用 remark-mdc 导出的
 * `parseFrontMatter`，随该依赖摘除而内联（A/B 实测 63 篇正文 62 篇逐字节一致，
 * 唯一差异是示例页脚注定义的 text 节点归属，对阅读时长影响可忽略）。
 */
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
 * 包装一个 loader，在其 load 之后补齐 Nuxt 侧由插件/钩子注入的派生字段。
 *
 * 背景：Astro 7.3 的 glob loader 没有 transform 钩子，collection 上的 `transform`
 * 会被静默忽略，因此只能在 loader 外层包一层。
 *
 * 补齐两类字段：
 * 1. `readingTime` —— 对应 Nuxt 的 `remark-reading-time` 插件
 * 2. `isPost`     —— 对应 Nuxt 的 `stem LIKE 'posts/%'` 查询条件
 * 3. `summary` / `seo` / `summaryModel` —— 来自 `src/data/summaries.json`
 *
 * 关于摘要：它**不在 frontmatter 里**（真相源唯一，见 summaries.json 顶部语义），
 * 所以与其他派生字段不同，它与正文解析无关、在跳过分支之前就挂上。
 * 仍要过 digest 比对，是为了让「只改了 JSON 没改正文」时产物也能跟着变——
 * 否则增量存储会判定条目未变更，摘要改动永远传不到产物（与本函数末尾
 * 「同步刷新 digest」同源的理由）。
 *
 * 关于 `isPost`：条目的 `id` 已被 `generateId` 剥掉 `/posts` 前缀
 * （`hidePostPrefix` 生效），因此**无法从 id 判断是否文章**。
 * 磁盘上的 data store 把 `filePath` 存成去重后的字符串索引编号，
 * 运行时也拿不到可读路径，所以只能在 loader 内部（此处 filePath 仍是真实字符串）计算。
 *
 * 关于 `readingTime`：`text` / `minutes` / `time` / `words` 四个字段都由
 * `reading-time` 从同一个 `words` 推出（`lib/reading-time.js:125-136`），
 * 所以只要喂对的文本，四个字段会同时与线上一致。
 *
 * ⚠️ 这里**不能**做标题 id 归一。MDX 条目在 glob loader 里走的是
 * `deferredRender` 分支：`@astrojs/mdx` 注册的 entry type 带
 * `contentModuleTypes` 且**不提供** `getRenderFunction`，于是
 * `store.set()` 写入的条目里**根本没有 `rendered` 字段**
 * （`astro/dist/content/loaders/glob.js:155-163`），
 * 正文 HTML 是运行时由 MDX 编译出的组件产出的。
 * 实测（构建期 `console.error` 打印）：68 个条目 `entry.rendered` 全是 undefined。
 * 归一的正确位置是 rehype 插件，见 `src/plugins/heading-ids.ts`。
 */
export function withArticleMeta(inner: Loader): Loader {
	const wrapped: Loader = {
		name: `${inner.name}-with-article-meta`,
		load: async (context) => {
			/*
			 * 每轮 load 重新读一遍摘要 JSON（理由见 `SUMMARIES_PATH` 的注释）。
			 * 放在 `await inner.load(context)` 之前：下面那个循环要读它，
			 * 而 inner.load 本来就不依赖它。
			 */
			summaries = readSummaries(SUMMARIES_PATH)

			await inner.load(context)

			applySummaries(context.store, summaries, context.generateDigest)

			/*
			 * dev 下把 `src/data/` 交给 watcher，并自己处理事件。
			 *
			 * ## 为什么必须自己处理
			 *
			 * Astro 的内容管线只监听 `src/content/`：`getEntryType()` 用
			 * `contentFileExts`（md/mdx）与 `dataEntryExts`（仅 content 目录内的 json/yaml）
			 * 判定，`src/data/summaries.json` 两者都不匹配，事件被判成 `ignored`
			 * 直接 return。于是改摘要后浏览器毫无反应，只有重启 `pnpm dev` 才看得到。
			 *
			 * 光 `watcher.add()` 只解决「有没有事件」，解决不了「谁来重跑」——
			 * Astro 的失效逻辑不认这个路径。glob loader 自己也是在 watcher 事件里
			 * **直接写 store**（见 `content/loaders/glob.js` 的 `onChange`），
			 * 这里照同样方式做：重读 JSON，把新摘要字段写回已加载的条目。
			 *
			 * 只重写摘要相关字段、不重跑 inner.load：正文没变，
			 * 重跑一次完整解析没有任何收益。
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
 * 给已加载的条目挂上摘要字段。
 *
 * 抽成独立函数是因为它有**两个调用点**：一次完整的 `load()`，
 * 以及 dev 下摘要 JSON 变更后的局部刷新。两处必须用同一套派生规则，
 * 否则「改完 JSON 刷新一次」得到的字段会与「重启后重新加载」的不一致。
 *
 * `generateDigest` 由调用方注入：`load()` 传 context 的那个，watcher 传捕获的那个。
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
		const { text } = entry.body
			? analyzeBody(entry.body)
			: { text: '' }

		const data: Record<string, unknown> = { ...withSummary, isPost }
		if (text && !entry.data.readingTime)
			data.readingTime = readingTimeOf(text)

		// 同步刷新 digest，否则增量存储会判定为「未变更」而丢弃本次写入
		store.set({ ...entry, data, digest: generateDigest(data) })
	}
}

/**
 * dev 下监听 `src/data/`：摘要 JSON 一变就局部刷新条目，不必重启开发服务器。
 *
 * 事件处理照搬 glob loader 的做法（`content/loaders/glob.js` 的 `onChange`）：
 * **直接写 store**，不经过 Astro 的模块失效机制。那条机制不认 `src/data`——
 * `getEntryType()` 只认 `src/content/` 下的文件与 content 目录内的 json/yaml，
 * 这个路径会被判成 `ignored` 直接 return，所以改完毫无反应。
 */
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
