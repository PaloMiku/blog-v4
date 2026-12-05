/**
 * 创作声明的枚举与展示映射。
 *
 * frontmatter 里只写**含义**（`handwritten` / `ai-polished` / …），
 * 展示文案与配色都收在这里，而不是散在组件的 `<style>` 里。
 * 这样做的理由与摘要的来源元数据一致：数据是唯一真相源，
 * 换文案或补一档不必翻组件。
 *
 * 本模块无 astro 依赖，保持为纯数据与展示规则。
 */

/** AI 参与程度，从「完全手写」到「全 AI 整理」递进 */
export const CREATION_AI_LEVELS = [
	'handwritten',
	'ai-polished',
	'ai-assisted',
	'ai-generated',
] as const

export type CreationAiLevel = typeof CREATION_AI_LEVELS[number]

/**
 * 展示文案。措辞刻意中性：
 * 「AI 协作」指人写主体、AI 补局部或反过来，读起来是分工而不是褒贬；
 * 「全 AI 整理」说明成文由 AI 完成、素材来自作者，避免被读成「作者什么都没做」。
 */
export const CREATION_AI_LABELS: Record<CreationAiLevel, string> = {
	'handwritten': '全部手写',
	'ai-polished': 'AI 润色',
	'ai-assisted': 'AI 协作',
	'ai-generated': '全 AI 整理',
}

/**
 * 档位 → 图标。图标只做辅助识别，真正的区分靠文案与配色，
 * 所以不需要每档一个独有图形：手写用笔、润色用魔杖、协作用羽毛、生成用机器人。
 */
export const CREATION_AI_ICONS: Record<CreationAiLevel, string> = {
	'handwritten': 'tabler:pencil',
	'ai-polished': 'tabler:wand',
	'ai-assisted': 'tabler:feather',
	'ai-generated': 'tabler:robot',
}

/**
 * 档位 → 配色令牌名（`src/styles/creation.css` 里定义）。
 *
 * 从「手写」的柔和绿走到「全 AI」的柔和紫，中间是蓝与琥珀：
 * 一条冷→暖→冷的连续色阶，读者扫一眼色相就能定位参与度，
 * 不必逐个读字。全部取低饱和档，与站点的卡片语言一致。
 */
export const CREATION_AI_TONES: Record<CreationAiLevel, string> = {
	'handwritten': 'handwritten',
	'ai-polished': 'polished',
	'ai-assisted': 'assisted',
	'ai-generated': 'generated',
}

/** 输入是不是合法的 AI 档位（用于 schema 之外的手工校验与测试） */
export function isCreationAiLevel(value: unknown): value is CreationAiLevel {
	return typeof value === 'string' && (CREATION_AI_LEVELS as readonly string[]).includes(value)
}

/**
 * 悬浮提示文案：每个档位「具体指什么」，而不是重复标签本身。
 *
 * 标签只说结论（`AI 润色`），读者真正想知道的是边界：
 * 「润色」改到什么程度算润色、「协作」与「整理」差在哪。
 * 这里用一句 AI 参与度的描述把这层说清楚，读者不必去翻站点说明。
 * `voice` 与档位并列，因为它也是一枚会被悬浮的胶囊。
 */
export const CREATION_AI_DESCRIPTIONS: Record<CreationAiLevel, string> & { voice: string } = {
	'handwritten': '全文由作者本人撰写，AI 未参与任何文章创作环节。',
	'ai-polished': '正文由作者撰写，AI 只做措辞、语法与连贯性上的润色，不改动内容与观点。',
	'ai-assisted': '作者与 AI 分工完成：AI 参与部分段落或结构，最终由作者审校定稿。',
	'ai-generated': '成文主要由 AI 依据作者提供的素材、笔记或口述整理，作者负责核对。',
	'voice': '正文通过语音输入口述成文，再经作者整理。',
}

/**
 * 模型 ID → 提供商色相（HSL 的色相角）。
 *
 * 与 `deriveModelIcon` 共用同一套「从哪里读厂商」的判据：模型 ID 里 `/`
 * 之前那段，裸 ID 则看型号首词。但两者**返回的东西不同**——那里给图标名，
 * 这里给一个色相角，因为颜色没有对应的图标集合，只能自己定。
 *
 * 色相取自各家品牌色的大致位置，但都压过饱和度与明度（在 CSS 里做），
 * 否则一排胶囊会变成商标墙，反过来干扰阅读。
 * 认不出时返回 null，由调用方走中性档。
 */
const VENDOR_HUES: Record<string, number> = {
	'alibaba': 210,
	'anthropic': 30,
	'baidu': 220,
	'bytedance': 200,
	'deepseek': 220,
	'google': 265,
	'meta': 215,
	'meta-llama': 215,
	'mistral': 25,
	'mistralai': 25,
	'moonshot': 210,
	'moonshotai': 210,
	'openai': 160,
	'qwen': 250,
	'x-ai': 0,
	'xai': 0,
}

/** 型号家族 → 色相，给没有厂商段的裸 ID 用（判据与 FAMILY_ICONS 同源） */
const FAMILY_HUES: Record<string, number> = {
	claude: 30,
	deepseek: 220,
	gemini: 265,
	gpt: 160,
	grok: 0,
	kimi: 210,
	llama: 215,
	mistral: 25,
	qwen: 250,
}

/** 模型 ID 的厂商段与型号段拆分，与 summaries.ts 的同名逻辑保持一致 */
function splitModelId(id: string): { vendor: string, tail: string } {
	const slash = id.indexOf('/')
	return slash > 0
		? { vendor: id.slice(0, slash), tail: id.slice(slash + 1) }
		: { vendor: '', tail: id }
}

/**
 * 从模型 ID 派生提供商色相角，认不出返回 null。
 *
 * 只认厂商段与型号首词，**不猜**：认不出就走中性档，
 * 那比给每个陌生模型编一个颜色可靠得多。
 */
export function deriveModelHue(model?: string): number | null {
	const id = typeof model === 'string' ? model.trim().toLowerCase() : ''
	if (!id)
		return null
	const { vendor, tail } = splitModelId(id)
	if (vendor && vendor in VENDOR_HUES)
		return VENDOR_HUES[vendor]
	const family = tail.split(/[-_:@.]/)[0] ?? ''
	return family in FAMILY_HUES ? FAMILY_HUES[family] : null
}
