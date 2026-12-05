/**
 * 摘要数据的读取与派生规则。`src/data/summaries.json` 是摘要的唯一真相源，
 * 内容源仍是 src/content 下的 mdx——两者职责分得很清楚：
 * mdx 管**写了什么**，JSON 管**怎么向读者描述它**。
 *
 * 本模块无 astro 依赖，`pnpm summary` 与 `scripts/check-summaries.mjs`
 * 与站点构建共用同一份摘要规则。
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

export interface SummaryEntry {
	/** 完整长摘要：Excerpt / JSON-LD / Atom / llms.txt / 列表卡片 */
	summary?: string
	/** ≤ SEO_DESCRIPTION_MAX 字：meta description 与 og:description */
	seo?: string
	/** 上次生成时正文的 sha256，用于增量跳过（见 hashSource） */
	sourceHash?: string
	/** 上次生成时进入提示词的标题、日期、分类和标签指纹 */
	promptHash?: string
	/** 生成本条摘要时使用的模型完整 ID */
	model?: string
	/** 本条摘要的模型展示名；缺省时从 model 推导 */
	modelLabel?: string
	/** 本条摘要最近一次成功生成的 ISO 8601 时间（UTC）；旧记录缺失表示历史时间未知 */
	generatedAt?: string
}

export interface SummaryFile {
	$meta?: {
		/** 旧条目的模型 ID 回退值；新生成的摘要在 entries[id] 单独记录 */
		model?: string
		/** 旧条目的模型短名回退值；缺省时由 deriveModelLabel 从 model 推导 */
		modelLabel?: string
	}
	entries?: Record<string, SummaryEntry>
}

/**
 * meta description 的截断上限与截断规则。
 *
 * 实现已移到 `shared/seo.ts`（纯函数，渲染期与生成期共用一份），
 * 这里只做转出，让既有调用方的写法不变。
 */
export { clampDescription, SEO_DESCRIPTION_MAX } from './seo'

/**
 * 正文的规范化指纹，用作增量判据。
 *
 * frontmatter 中实际进入提示词的字段由 `hashPromptMetadata` 单独追踪，
 * 因而这个指纹只表示正文，且升级元数据判据时不会让旧摘要全部过期。
 *
 * 换行统一为 `\n`，并剥掉 BOM：`src/content` 里 CRLF / LF 混用，而 git 配置、
 * Windows 与 CI 的 checkout 会给出不同的实际字节；不归一会让同一份内容
 * 在不同机器上算出不同哈希，增量判据随即失效（跨机器失效的判据等于没有判据）。
 */
export function normalizeSource(body: string): string {
	return body
		.replace(/^\uFEFF/, '')
		.replace(/^---\r?\n[\s\S]*?\r?\n---/, '')
		.replace(/\r\n/g, '\n')
		.trimEnd()
}

/** sha256 前 16 位十六进制，够短以便人眼比对，又足以避免日常碰撞 */
export function hashSource(body: string): string {
	return createHash('sha256').update(normalizeSource(body), 'utf8').digest('hex').slice(0, 16)
}

/** 提示词 frontmatter 字段指纹，与正文分开保存以兼容已有 sourceHash。 */
export function hashPromptMetadata(fields: {
	title?: string
	date?: string
	categories?: string[]
	tags?: string[]
}): string {
	const normalized = JSON.stringify({
		title: fields.title ?? '',
		date: fields.date ?? '',
		categories: fields.categories ?? [],
		tags: fields.tags ?? [],
	})
	return createHash('sha256').update(normalized, 'utf8').digest('hex').slice(0, 16)
}

/** 模型短名的长度上限；超出时保留原始模型 ID */
const LABEL_MAX = 40

/**
 * 这些是**路由 / 版本标记**，不是产品名的一部分。
 *
 * ⚠️ 别把 `flash` / `turbo` 放进来：DeepSeek Flash、GPT-4 Turbo 都是**正式产品名**，
 * 删掉会得到 `DeepSeek` 这种丢掉型号的标签 —— 那是另一种撒谎。判据是
 * 「这一段单独出现就没有意义」，而 `flash` 单独是能说的。
 */
const ROUTE_NOISE = new Set([
	'free',
	'preview',
	'latest',
	'beta',
	'v1',
])

/**
 * 这些词天生全大写，是它们**自己**的品牌写法，与厂商无关。
 *
 * 型号段一旦被搬到首位，它就成了标签的主词：`gpt-5` → `GPT 5`。而
 * `deepseek` 不在表里 —— 厂商 slug 与型号首词相同时会被去重，那个词**根本不会
 * 出现**在结果里。留在这里的只有「型号自带的品牌词」。
 */
const ALWAYS_UPPER = new Set(['gpt', 'llm'])

/** 版本戳：`20250901`（八位）、`0925`（四位月日，如 kimi-k2-0905-preview） */
const VERSION_STAMP = /^(?:\d{8}|\d{4})$/

/** 切词：小数点版本（4.5）必须保持为一段，`:` / `@` 路由后缀（xxx:free）先切掉 */
function splitWords(text: string): string[] {
	return text
		.replace(/[:@].*$/, '')
		.split(/-/)
		.flatMap((part) => {
			// `4.5` / `v3.1` 里的点不是分隔符；仅当点两侧都是纯数字才保留
			if (/^\d+\.\d+$/.test(part))
				return [part]
			return part.split('_').filter(Boolean)
		})
		.filter(Boolean)
}

/**
 * 从模型 ID 派生可读短名。
 *
 * ## 只用型号段，不拼厂商名
 *
 * 厂商 slug 是**路由命名空间**，读者不认识：`moonshotai/kimi-k2-instruct` 拼出来
 * 是 `Moonshotai Kimi K2 Instruct`，前一个词纯属噪音。所以标签只由型号段构成。
 *
 * 唯一的去重判据是**厂商首词 == 型号首词**：`deepseek/deepseek-flash` 两边都是
 * `deepseek`，剥掉首词即可（否则是 `DeepSeek DeepSeek Flash`）；而 `moonshotai/kimi`
 * 两边不同，一个都不动。
 *
 * ⚠️ 判据必须限定在**首词**。早先按「厂商各词与型号任意词求交集」判断，
 * `meta-llama` 的 `llama` 命中了 `llama-4-70b` 的首词，于是整个型号被剥成 `4 70b`
 * ——只剩版本号碎片，读者完全不知道是什么模型。这比显示长名字糟得多。
 *
 * 裸 ID（`gpt-5`，自建端点常见）没有厂商段，判据自然不成立，直接用尾段。
 */
function labelWords(vendor: string, tail: string): string[] {
	const tailWords = splitWords(tail).filter(w => !ROUTE_NOISE.has(w.toLowerCase()))
	const vendorHead = vendor ? splitWords(vendor)[0] : ''
	if (vendorHead && tailWords[0]?.toLowerCase() === vendorHead.toLowerCase())
		return tailWords.slice(1)
	return tailWords
}

function titleize(word: string): string {
	if (ALWAYS_UPPER.has(word.toLowerCase()))
		return word.toUpperCase()
	// 版本号原样：`4o`、`70b`、`3.1`、`5` 都不能被首字母大写规则改写
	if (/^\d/.test(word))
		return word
	return word[0].toUpperCase() + word.slice(1)
}

/**
 * 从模型 ID 派生可读短名，用作摘要来源元数据。
 *
 * 模型 ID 是**路由标识**不是产品名：`deepseek/deepseek-v3.1-terminus:free`
 * 有 35 个字符，`moonshotai/kimi-k2-0905-preview` 有 31 个。JSON 保留完整 ID
 * 供复现调用，`modelLabel` 保存短名，方便阅读和后续展示。
 *
 * 推导不出可读短名时，或结果只剩 `4 70B` 这类碎片时，退回完整 ID。
 *
 */
export function deriveModelLabel(model?: string, label?: string): string {
	const explicit = typeof label === 'string' ? label.trim() : ''
	if (explicit)
		return explicit
	const id = typeof model === 'string' ? model.trim() : ''
	if (!id)
		return ''

	const slash = id.indexOf('/')
	const vendor = slash > 0 ? id.slice(0, slash) : ''
	const tail = slash > 0 ? id.slice(slash + 1) : id

	// 尾段剥空说明整个型号都是路由标记（`vendor/preview`、`vendor/free`）：
	// 那时只剩厂商展示名，读起来像断言「摘要由 DeepSeek 生成」却没说清哪个型号。
	// 退回原 ID —— 长着也比误导好。
	const raw = splitWords(tail).filter(w => !ROUTE_NOISE.has(w.toLowerCase()))
	if (!raw.some(w => !VERSION_STAMP.test(w)))
		return id

	// 版本戳（0905 / 20250901）是发布批次，对读者没有信息量
	const words = labelWords(vendor, tail).filter(w => !VERSION_STAMP.test(w))
	const titled = words.map(titleize).join(' ')
	return titled.length > LABEL_MAX ? id : titled
}

/**
 * 厂商 slug → 品牌写法。只用于**创作声明**里补回被剥掉的厂商词。
 *
 * `titleize` 只会把首字母大写，于是 `deepseek` 变成 `Deepseek`、
 * `moonshotai` 变成 `Moonshotai`——都不是官方写法。
 * `deriveModelLabel` 不碰厂商段，所以那边从来没暴露出这个问题。
 * 认不出的厂商退回 `titleize`，长着也比丢信息好。
 */
const VENDOR_DISPLAY_NAMES: Record<string, string> = {
	'alibaba': 'Alibaba',
	'anthropic': 'Anthropic',
	'baidu': 'Baidu',
	'bytedance': 'ByteDance',
	'deepseek': 'DeepSeek',
	'google': 'Google',
	'meta': 'Meta',
	'meta-llama': 'Meta',
	'mistral': 'Mistral',
	'mistralai': 'Mistral',
	'moonshot': 'Moonshot',
	'moonshotai': 'Moonshot',
	'openai': 'OpenAI',
	'qwen': 'Qwen',
	'x-ai': 'xAI',
	'xai': 'xAI',
}

/**
 * 带厂商前缀的可读短名，用于**创作声明**这类需要区分厂商的位置。
 *
 * `deriveModelLabel` 刻意剥掉与型号首词同形的厂商词，因为它服务的是摘要卡：
 * 那里一行只有一个模型、且 JSON 通常已带显式 `modelLabel`。但创作声明里
 * 同一个模型可能与别家并列，`Chat` / `Flash` 这类尾巴单看根本认不出是哪家。
 *
 * 所以这里**只补回被剥掉的那一段**，不动其它情况：
 * - `deepseek/deepseek-chat` → `DeepSeek Chat`（补回 `DeepSeek`）
 * - `anthropic/claude-sonnet-4.5` → `Claude Sonnet 4.5`（原样，厂商本来就在型号里）
 * - `moonshotai/kimi-k2` → `Kimi K2`（原样，不硬拼成 `Moonshotai Kimi K2`）
 *
 * 判据与 `labelWords` 的去重条件完全一致（厂商首词 == 型号首词），
 * 因此两函数在任何输入下的差异**只有**「是否补回那个同形词」。
 */
export function deriveModelNameWithVendor(model?: string): string {
	const id = typeof model === 'string' ? model.trim() : ''
	if (!id)
		return ''
	const slash = id.indexOf('/')
	if (slash <= 0)
		return deriveModelLabel(id)

	const vendor = id.slice(0, slash)
	const tail = id.slice(slash + 1)
	const vendorHead = splitWords(vendor)[0] ?? ''
	const tailHead = splitWords(tail)[0] ?? ''
	const label = deriveModelLabel(id)
	// 只在「厂商首词被当作型号首词剥掉」时补回；其余情况沿用短名，
	// 免得把 `moonshotai` 这类路由 slug 硬拼进读者可见的标签
	if (!vendorHead || vendorHead.toLowerCase() !== tailHead.toLowerCase())
		return label
	const display = VENDOR_DISPLAY_NAMES[vendor.toLowerCase()]
		?? splitWords(vendor).map(titleize).join(' ')
	return `${display} ${label}`.trim()
}

/**
 * 厂商 slug → `simple-icons` 图标名。
 *
 * 键取模型 ID 里 `/` 之前的那一段（小写）。别名（`mistral` / `moonshot` /
 * `alibaba`）不是笔误：OpenRouter 的 slug 与厂商自己的写法并不总一致，
 * 而这段代码只负责「能认出是哪家」，认不出时返回空串即可，不必穷举。
 */
const VENDOR_ICONS: Record<string, string> = {
	'alibaba': 'simple-icons:qwen',
	'anthropic': 'simple-icons:anthropic',
	'baidu': 'simple-icons:baidu',
	'bytedance': 'simple-icons:bytedance',
	'deepseek': 'simple-icons:deepseek',
	'google': 'simple-icons:googlegemini',
	'meta': 'simple-icons:meta',
	'meta-llama': 'simple-icons:meta',
	'mistral': 'simple-icons:mistralai',
	'mistralai': 'simple-icons:mistralai',
	'moonshot': 'simple-icons:moonshotai',
	'moonshotai': 'simple-icons:moonshotai',
	'openai': 'simple-icons:openai',
	'qwen': 'simple-icons:qwen',
	'x-ai': 'simple-icons:x',
	'xai': 'simple-icons:x',
}

/**
 * 型号家族 → 图标。给**没有厂商段的裸 ID** 用（自建端点常见 `kimi-k2`、`gpt-4o`）。
 * 判据只看型号首词，与 `labelWords` 的去重判据同源。
 */
const FAMILY_ICONS: Record<string, string> = {
	claude: 'simple-icons:anthropic',
	deepseek: 'simple-icons:deepseek',
	gemini: 'simple-icons:googlegemini',
	gpt: 'simple-icons:openai',
	grok: 'simple-icons:x',
	kimi: 'simple-icons:moonshotai',
	llama: 'simple-icons:meta',
	mistral: 'simple-icons:mistralai',
	qwen: 'simple-icons:qwen',
}

/**
 * 从模型 ID 派生厂商图标（`simple-icons:*`），认不出时返回空串。
 *
 * 只认厂商段与型号首词，**不猜**：模型 ID 是路由标识，`vendor/preview`
 * 这类没有信息量的尾部照样会走到这里，此时返回空串，由调用方决定只显示名字。
 */
export function deriveModelIcon(model?: string): string {
	const id = typeof model === 'string' ? model.trim().toLowerCase() : ''
	if (!id)
		return ''
	const slash = id.indexOf('/')
	const vendor = slash > 0 ? id.slice(0, slash) : ''
	if (vendor && VENDOR_ICONS[vendor])
		return VENDOR_ICONS[vendor]
	const tail = slash > 0 ? id.slice(slash + 1) : id
	const family = splitWords(tail)[0]?.toLowerCase() ?? ''
	return FAMILY_ICONS[family] ?? ''
}

/** 读出后 `$meta` / `entries` 一定存在（缺字段时补空对象），调用方不必再判空 */export interface LoadedSummaries {
	$meta: { model?: string, modelLabel?: string }
	entries: Record<string, SummaryEntry>
}

export function readSummaries(filePath: string): LoadedSummaries {
	const raw = readFileSync(filePath, 'utf8')
	const parsed = JSON.parse(raw) as SummaryFile
	return {
		$meta: parsed.$meta ?? {},
		entries: parsed.entries ?? {},
	}
}

export function getSummary(file: LoadedSummaries, id: string): SummaryEntry | undefined {
	return file.entries[id]
}

/** 条目缺失时的占位，保证「每个条目都有 description」这个不变量有单一出口 */
export function fallbackDescription(title: string, siteName: string): string {
	return `「${title}」——${siteName}`
}
