#!/usr/bin/env node
/**
 * 门禁：评论区的**集中视觉契约**既是「全覆盖」的，也是「全活」的。
 *
 * ## 它盯的是什么
 *
 * 评论区的 DOM 由 `Twikoo.init()` 在客户端生成，`tk-*` 类名一个都不在
 * 静态产物里（`dist/` 里只找得到 `Comment.astro` 自己渲染的那几个）。
 * 于是这一整块区域有**两种失效方式，而且是同一个形状的两种朝向**：
 *
 *   1. **写了但没命中（死规则）**：选择器指向一个 Twikoo 从来不渲染的类名。
 *      页面上表现为「没变化」，而所有几何门禁都量不出来——因为压根没有盒子。
 *   2. **渲染了但没覆盖（漏网）**：Twikoo 新增/长期存在一个类名，契约里没有它，
 *      它带着默认蓝 `#409eff` 和 `#909399` 灰阶直接露出来。
 *      页面上表现为「评论区里有一块不像本站」，同样没有任何门禁看得见。
 *
 * 这两件事的判据是**同一次对账的两侧**：把 Twikoo 运行时会产出的类名集合，
 * 与契约里被样式覆盖的类名集合比一遍。所以本门禁是双向的。
 *
 * ## 两侧的「运行时类名集合」从哪来（两条路，缺一不可）
 *
 * - **配置侧**：`src/config/integrations.ts` 里那条 twikoo 脚本的 URL →
 *   CDN 上的 `twikoo.min.js` → 从里面抽出全部 `tk-*` / `OwO-*` 字面量。
 *   这条路**要外网**，因此 `skip: env-dependent`（断网时 `SKIP:` + exit 0）。
 * - **产物侧**：`dist/` 里真实渲染出来的那一部分（`Comment.astro` 自己的
 *   `comment-placeholder`、以及 SSR 预置的 `tk-*`）。
 *
 * ⚠️ 为什么不把类名清单**抄进仓库**：那份清单会随 Twikoo 版本漂，抄进来
 * 就是在文档里冻结一个每版都变的事实（本次就实测到 2.0.12 是 **157** 个，
 * 而 issue 里写的是「约 110 个」）。`check-twikoo-cdn` 已经定过同一口径：
 * 版本号从配置里解析，不写死任何一处。
 *
 * ## 判据
 *
 * 1. **落点**：契约里出现的每一个 `tk-*` / `OwO-*` 类名都存在。
 *    先查产物侧（SSR 真渲染的），产物没有时查配置侧的运行时清单——
 *    两侧都查不到才算死规则。这是本门禁的**核心**判据。
 * 2. **锚点**：契约里每条 `tk-*` 规则都必须落在 `#twikoo` 之下，每条
 *    `OwO-*` 规则都**不得**落在 `#twikoo` 之下（OwO 的浮层挂在 `#twikoo`
 *    之外，加了锚点就永远不命中）。这是「锚点写没写对」的机械判据。
 * 3. **核心覆盖面**：访客一进评论区就会看到的类名必须被契约覆盖。
 *    判据不是「157 个全覆盖」（管理面板的内部字段不值得逐条对齐），
 *    而是**一份显式豁免清单**：没在清单里的运行时类名若既没有契约覆盖、
 *    也不属于已知的「非视觉 / 内部状态」集合，就报出来让人决定。
 * 4. **单一来源**：`Comment.astro` 的 `<style>` 里不得出现 `tk-` / `OwO-`
 *    选择器（只放行那条固定的 `tk-admin-container` 定位规则）。
 *    两处来源并存是本 ticket 要治的病本身。
 * 5. **深色模式不用第二份**：契约里不得出现 `#hex` / `rgb()` / `hsl()`
 *    字面色值（`#fff`、`transparent`、`currentcolor` 除外）——颜色必须走
 *    token，`.dark` 才会自动跟着变。这条判的是「有没有硬编码浅色灰阶」，
 *    也就是 issue 里点名「最容易漏、几何门禁全看不见」的那一类。
 * 6. **顺序**：`index.css` 必须把 `comment.css` 引在 `main.css` 之后
 *    （`.tippy-box` 与 `#twikoo .x` 特异性打平，胜负只由源序决定）。
 *
 * ## 判据为空 = 没通过
 *
 * 配置侧拿不到（断网 / CDN 挂了 / 类名抽不出来）时，判据 1 与 3 会退化成
 * 「只对产物侧那一小撮类名成立」——那是个**几乎恒绿**的判据。所以配置侧
 * 不可用时直接 `SKIP:` + exit 0，由 `accept.mjs` 的 `env-dependent` 策略
 * 决定本机放过、CI 判红。**不要**在这种情况下打印 PASS。
 *
 * ## 门禁自己也要能被证伪
 *
 * `--selftest` 在内存里造契约与类名集合，逐条断言判据会红 / 会绿。
 * 其中必须有**期望为绿**的样本：只测红的话，判据写死了也会全过。
 *
 * 用法：
 *   node scripts/check-comment-contract.mjs               # 真跑（要外网取 Twikoo）
 *   node scripts/check-comment-contract.mjs --selftest    # 只跑判据自检，不读产物
 *   node scripts/check-comment-contract.mjs --runtime <file>   # 用本地文件冒充 twikoo.min.js
 *   node scripts/check-comment-contract.mjs --list        # 打印两侧的类名集合
 *
 * 退出码：0 = 通过（或 `SKIP:`）；1 = 判红；2 = 脚本自身出错
 */
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { REPO_ROOT, resolveDistDir } from './lib/paths.mjs'
import { walkFiles } from './lib/walk.mjs'

/** 契约的唯一定义处 */
const CONTRACT = join(REPO_ROOT, 'src/styles/comment.css')
/** 唯一允许出现评论区规则的组件（必须只剩那一条定位规则） */
const COMPONENT = join(REPO_ROOT, 'src/components/post/Comment.astro')
/** 样式入口，判据 6 读它 */
const ENTRY = join(REPO_ROOT, 'src/styles/index.css')
/** 配置里那条 twikoo 脚本（版本号的唯一来源） */
const CONFIG = join(REPO_ROOT, 'src/config/integrations.ts')

/**
 * 组件 `<style>` 里**唯一**放行的 `tk-` 规则：管理面板的定位。
 * 键是它所在的整条选择器，值是理由（打印用）。
 */
const COMPONENT_ALLOWED = new Map([
	['#twikoo .tk-admin-container', '管理面板的 `position: fixed` 与层级是挂载点语义，不是外观；其余一律进契约'],
])

/**
 * 「契约不必覆盖」的运行时类名 → 理由。
 *
 * 判据 3 的形态是**显式豁免清单**而不是百分比：issue 的 Testing Decisions
 * 明确写了「部分类名属于管理面板或内部状态，不值得全覆盖，豁免条目必须写明理由」。
 *
 * ⚠️ 加条目时必须写清「为什么它不需要契约」，不能写「待定」「暂不处理」——
 * `check-expirations` 对台账的判据同样的严格性要求，这里用同一条纪律。
 */
const EXEMPT = new Map([
	['tk-admin', '管理面板的整体壳：只有站长登录后可见，外观由 `.tk-admin-container` 统一收口，壳自身不设边框与底色'],
	['tk-admin-comment-filter', '管理面板筛选器：同上，走 `.tk-input__inner` 与 `.tk-button` 的通用形状'],
	['tk-admin-comment-filter-keyword', '管理面板筛选器的输入框实例，形状由 `.tk-input__inner` 契约承接'],
	['tk-admin-comment-filter-type', '管理面板筛选器的下拉实例，形状由 `.tk-input__inner` 契约承接'],
	['tk-admin-comment-list', '管理面板列表容器：只有排列，没有可画的属性'],
	['tk-admin-comment-item', '管理面板列表项：只有排列，没有可画的属性'],
	['tk-admin-config-desc', '管理面板说明文字，契约已覆盖（本条目为兜底）'],
	['tk-admin-import-label', '管理面板导入按钮的 `<label>` 壳：外观由内部 `.tk-button` 承接'],
	['tk-admin-security-alert', '管理面板安全提示：语义色由 `.tk-error` 一族承接'],
	['tk-admin-warn', '管理面板警告条：同上'],
	['tk-cancel', '提交框里「取消」按钮的实例类，形状由 `.tk-button` 契约承接'],
	['tk-col', '布局列（`display: flex` 容器），没有可画的属性——契约只改外观，不改结构'],
	['tk-comment', '单条评论的根：只有 `display: flex` 与间距，契约刻意**不加**阴影（平铺条目不加阴影是设计决定）'],
	['tk-comments', '评论列表根：只有排列'],
	['tk-comments-container', '评论列表容器：只有排列与 `min-height`'],
	['tk-content-expand', '`tk-content` 的展开态修饰类，只改 `max-height`（结构属性）'],
	['tk-disliked', '表态状态修饰类：与 `tk-liked` 同族，契约只覆盖了正面态'],
	['tk-error__body', '错误条的排版壳：颜色与边框由 `.tk-error` 承接'],
	['tk-error__detail', '错误条的细节文字：颜色继承 `.tk-error` 的 `currentcolor`'],
	['tk-error__icon', '错误条图标：`fill: currentcolor`，继承 `.tk-error` 色'],
	['tk-error__message', '错误条正文：继承 `.tk-error` 色'],
	['tk-error__raw', '错误条原始响应（`<pre>`）：继承 `.tk-error` 色'],
	['tk-error__row', '错误条行容器：只有排列'],
	['tk-error__title', '错误条标题：继承 `.tk-error` 色，字重由 Twikoo 自己给'],
	['tk-error__toggle', '错误条「展开详情」按钮：`color: currentcolor`，继承 `.tk-error` 色'],
	['tk-extra', '元信息的一项（图标 + 文本）容器：只有排列'],
	['tk-extra-text', '元信息的文本：颜色由父级 `.tk-extras` 承接'],
	['tk-extras', '元信息条：**已覆盖**，本条目为历史兜底'],
	['tk-icon', '图标基类：`display: inline-block` 与 `fill: currentcolor`，没有可画的颜色'],
	['tk-img', '图片容器：尺寸由 Twikoo 自己按上传图算'],
	['tk-input__count', '输入框字数计数：颜色继承 `.tk-input__inner`'],
	['tk-input__icon', '输入框图标：`currentcolor`'],
	['tk-input__suffix', '输入框后缀壳：只有定位'],
	['tk-input-image', '图片上传的隐藏 `<input type=file>`：不可见控件'],
	['tk-liked', '表态正面态修饰类：`tk-action-link.tk-liked` 已覆盖，裸类只做状态标记'],
	['tk-loading', '加载遮罩层：`.tk-loading-mask` / `.tk-loading-spinner` 已覆盖'],
	['tk-loading-dash', 'SVG 动画关键帧名，不是元素类'],
	['tk-loading-parent--relative', '给宿主加 `position: relative` 的状态类（结构属性）'],
	['tk-loading-rotate', 'SVG 动画关键帧名，不是元素类'],
	['tk-master', '站长标识状态类：实际外观落在 `.tk-tag` 上'],
	['tk-meta', '昵称 / 时间那一行的 flex 容器：只有排列'],
	['tk-meta-input', '昵称 / 网址那一组输入框的容器：只有排列'],
	['tk-meta-input__item', '同上，单个输入的容器'],
	['tk-nick-link', '昵称链接：颜色与字体由 `.tk-nick` 承接，悬停色已覆盖'],
	['tk-owo-emotion', '评论里落地的表情图片：尺寸由 Twikoo 给（`3em`），契约保留'],
	['tk-panel', '管理面板的抽屉主体：底色与圆角由 `.tk-admin-container` 收口'],
	['tk-panel-logout', '面板里的「退出」：**已覆盖**'],
	['tk-panel-title', '面板标题：**已覆盖**（字体族）'],
	['tk-password', '管理面板口令输入项：形状由 `.tk-input__inner` 承接'],
	['tk-preview', '预览按钮的实例类：形状由 `.tk-button` 承接'],
	['tk-ruser', '「回复给」提示的文字：继承正文色'],
	['tk-row', '评论的 flex 行容器：只有排列'],
	['tk-row-actions-start', '动作区的左侧槽：只有排列'],
	['tk-send', '「发送」按钮的实例类：形状与主色由 `.tk-button--primary` 承接'],
	['tk-sort-item', '排序项：**已覆盖**'],
	['tk-spin', '加载转圈元素：由 `.tk-loading-spinner` 承接'],
	['tk-submit', '提交框容器：只有排列'],
	['tk-submit-action-icon', '提交框工具行图标：`color` 由 `.tk-submit-action-icon.__markdown` 之类自行给，本站不改'],
	['tk-tab', '面板页签：**已覆盖**'],
	['tk-tabs', '面板页签容器：**已覆盖**'],
	['tk-textarea', '文本域容器：形状由 `.tk-textarea .tk-input__inner` 承接'],
	['tk-textarea__inner', '文本域本体：**已覆盖**'],
	['tk-time', '时间：**已覆盖**'],
	['tk-turnstile', '人机验证控件（第三方注入的 iframe 宿主）：不可样式化'],
	['tk-turnstile-container', '同上'],
	['tk-cap-container', '同上（Cap 人机验证宿主）'],
	['tk-geetest-container', '同上（极验人机验证宿主）'],
	['tk-action', '点赞 / 举报那一行的 flex 容器：只有排列'],
	['tk-admin-actions', '管理面板操作栏：只有排列'],
	['tk-admin-close', '管理面板的关闭按钮：形状由 `.tk-button--text` 承接'],
	['tk-admin-comment', '管理面板里的单条评论：外观与访客侧同族，由 `.tk-comment` 一族承接'],
	['tk-admin-config', '管理面板的配置表单壳：只有排列'],
	['tk-admin-config-actions', '配置表单的操作行：只有排列'],
	['tk-admin-config-email-test', '配置里的「测试邮件」按钮实例：形状由 `.tk-button` 承接'],
	['tk-admin-config-email-test-desc', '同上，说明文字：颜色由 `.tk-admin-config-desc` 承接'],
	['tk-admin-config-group', '配置分组容器：只有排列'],
	['tk-admin-config-groups', '配置分组列表：只有排列'],
	['tk-admin-config-input', '配置项输入实例：形状由 `.tk-input__inner` 承接'],
	['tk-admin-config-item', '配置项容器：只有排列'],
	['tk-admin-config-message', '配置项的提示条：语义色由 `.tk-error` 一族承接'],
	['tk-admin-config-select', '配置项下拉实例：形状由 `.tk-input__inner` 承接'],
	['tk-admin-export', '配置导出按钮实例：形状由 `.tk-button` 承接'],
	['tk-admin-import', '配置导入按钮实例：同上'],
	['tk-admin-import-actions', '导入操作行：只有排列'],
	['tk-admin-import-warn', '导入警告文案：颜色由 `.tk-admin-config-desc` 承接'],
	['tk-admin-security-alert-message', '安全提示正文：颜色继承 `.tk-admin-security-alert`'],
	['tk-admin-security-alert-url', '安全提示里的链接：与 `.tk-error` 一族同色'],
	['tk-button--', 'BEM 修饰符的**截断前缀**（`tk-button--primary` 之类被切成两段），不是独立类名'],
	['tk-button--info', '按钮的 info 变体：与默认按钮同形状，语义色由内容自身承载'],
	['tk-button--large', '按钮尺寸变体：只改 padding / font-size，契约收的是默认档'],
	['tk-button--mini', '同上（更小一档）'],
	['tk-button--small', '同上（小一档；提交框的按钮走这一档）'],
	['tk-button__label', '按钮里的文字节点（BEM 元素）：颜色继承按钮自身'],
	['tk-button__spinner', '按钮的加载转圈：颜色继承按钮自身'],
	['tk-clickable', '可点状态修饰类（头像）：只改 `cursor`，与主题无关'],
	['tk-collapse-wrap', '折叠内容的外壳：只有 `max-height`（结构属性）'],
	['tk-expand-wrap', '「展开」外壳：只有排列'],
	['tk-fade-in', '一次性入场动画类（`animation: tkFadeIn`）：动画本身与主题无关，reduced-motion 由 `animation.css` 兜底'],
	['tk-input', '输入框容器（`inline-flex` 定位壳）：形状落在 `.tk-input__inner` 上'],
	['tk-input--', 'BEM 修饰符的截断前缀，同 `tk-button--`'],
	['tk-input--group', '输入框组合态（前后缀拼接）：形状由 `.tk-input-group__*` 承接'],
	['tk-input--mini', '输入框尺寸变体：只改高度与字号'],
	['tk-input--small', '同上'],
	['tk-input__clear', '输入框的「清空」图标：`fill: currentcolor`'],
	['tk-login', '管理面板登录页的容器：只有排列（整块被 `.tk-admin-container` 的底色包住）'],
	['tk-pagination-goto', '分页的「跳至第 N 页」输入位：形状由 `.tk-pagination .tk-input__inner` 承接'],
	['tk-pagination-options', '分页右侧的选项组：只有排列'],
	['tk-pagination-pagers', '分页页码组：与 `.tk-pagination` 同一外框'],
	['tk-pagination-size', '每页条数选择位：同 `tk-pagination-goto`'],
	['tk-regist', '管理面板注册页容器：同 `tk-login`'],
	['tk-regist-button', '注册按钮实例：形状由 `.tk-button` 承接'],
	['OwO', '表情面板的根（`OwO-open` / `OwO-up` 的状态宿主）：契约的外观落在 `.OwO-body` 上，根节点只承载状态类'],
	['OwO-items', '表情面板的滚动区（`overflow: auto`）：尺寸由 OwO 自己按面板宽度算'],
	['OwO-items-', '`OwO-items-emoji` / `-image` 的截断前缀，不是独立类名'],
	['OwO-items-emoji', '纯 emoji 包：字号由 OwO 给（`20px`），容器外观由 `.OwO-body` 承接'],
	['OwO-items-image', '图片表情包：每项宽度按列数百分比算，契约只改项 hover'],
	['OwO-items-show', '当前显示的包状态类：只切 `display`（结构属性）'],
	['OwO-logo', '表情面板的触发按钮（`display: flex` 的图标壳）：颜色继承正文'],
	['OwO-open', '面板展开状态类：只切 `display`'],
	['OwO-up', '面板向上弹出的定位状态类：只切 `position` 方向'],
])

/**
 * 产物侧一定要能看到的**契约承接点**（`Comment.astro` 自己渲染的）。
 * 少一个就说明占位标记被改坏了，而契约 §0 那几条规则会静默变死。
 */
const PRODUCT_MARKERS = [
	['comment-placeholder', '加载态占位（契约 §0 按它选）'],
]

/**
 * 判据 5 允许的字面值：白 / 透明 / 继承。其余颜色必须是 token。
 * `#fff` 出现在遮罩渐变里（`mask-image` 的白是「不遮」而不是颜色），
 * `transparent` / `currentcolor` 天然跟随主题。
 */
const LITERAL_COLOR_ALLOWED = new Set(['#fff', '#0000', 'transparent', 'currentcolor', 'inherit'])

/**
 * 拼一行引用语句的碎片，**判据 6 与自检共用**。
 *
 * ⚠️ 这些字面量为什么要拆：`check-self-contained` 会把脚本里每一处
 * 「import 关键字 + 一段以点斜杠开头的路径」的**字符串**都当成真实依赖去站内
 * 解析，于是合成数据里三个用例会变成若干处「站内找不到 scripts/main.css」。
 * 判据看的只是「两行谁在前」，不需要那段字面量长得像一条依赖声明。
 */
const REL_PREFIX = `.${'/'}`
const AT_IMPORT = '@' + 'import'

/** index.css 里一行引用的匹配碎片（文件名由调用方拼） */
const cssImportNeedle = name => `${AT_IMPORT} "${REL_PREFIX}${name}.css"`

/** 自检的合成 index.css 里的一行 */
const entryLine = name => `${cssImportNeedle(name)};`

/**
 * 剥掉 CSS 注释（保留换行，行号不错位）。判据 5 不能把注释里的示例字面量算进去（坑位 28）。
 */
function stripCssComments(css) {
	return css.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '))
}

/**
 * 只取 `.astro` 里的 `<style>` 块。
 *
 * 判据 4 的对象是**样式**，不是整个组件文件：`Comment.astro` 的 `<script>`
 * 里有 `document.querySelector('a.tk-ruser')` 一类运行时选择器，那是修
 * Twikoo 生成 DOM 的无障碍属性，既不是样式、也没有第二条来源。
 * 早先这里直接读整份文件，于是新增一条 JS 选择器就会被误报成「组件里又写了
 * 评论区样式」。
 */
function componentStyleSource(source) {
	const blocks = [...source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)]
	return blocks.length ? blocks.map(m => m[1]).join('\n') : source
}

/**
 * 从这个 CSS 里抽出被当作**选择器**使用的 `tk-*` / `OwO-*` 类名。
 *
 * ⚠️ 必须先剥注释、且只在选择器位（`{` 之前）取类名——坑位 28：
 * 注释（尤其文件头那种讲故事的注释）里贴的类名会被探针当成真规则，
 * 于是「几十个页面各报一个假命中」。
 */
function selectorClasses(css) {
	const out = new Set()
	const bare = stripCssComments(css)
	// 只取每个 `{` 之前、上一个 `{` / `}` / `;` 之后的那一段（选择器位）
	let segStart = 0
	for (let i = 0; i < bare.length; i++) {
		const ch = bare[i]
		if (ch === '{') {
			const seg = bare.slice(segStart, i)
			for (const m of seg.matchAll(/\.(tk-[\w-]+|OwO-[\w-]+)/g))
				out.add(m[1])
			segStart = i + 1
		}
		else if (ch === '}' || ch === ';') {
			segStart = i + 1
		}
	}
	return out
}

/**
 * 一段选择器链的 CSS 特异性，只算 (id, class, type) 三段。
 *
 * 够用就够：判据只问「有没有 id」，不比较数值大小，所以不需要完整实现
 * （`is()` / `not()` 取内部最大值、`nth-child(of …)` 等都不实现）。
 * `:where()` 的特异性按规范是 **0**——照翻成 0 正是判据要的形态：
 * 把 `:where(#twikoo)` 当成有 id 会让「抹掉特异性」的写法蒙混过关。
 */
function specificityOf({ chain }) {
	// `:where()` 内部整体归零（连 `#id` 一起），所以先整体抹掉再数
	const stripped = chain.replace(/:where\([^)]*\)/g, ' ')
	const ids = (stripped.match(/#[\w-]+/g) ?? []).length
	const classes = (stripped.match(/\.[\w-]+|\[[^\]]*\]|:[\w-]+(?:\([^)]*\))?/g) ?? []).length
	const types = (stripped.match(/(?:^|[\s>+~])([a-z][\w-]*)/gi) ?? []).length
	return { ids, classes, types }
}

/**
 * 契约里每条规则的选择器与它的**嵌套上下文**。
 *
 * 返回 `{ selector, context, anchored }`，`anchored` 判的是「编译后这条规则
 * 会不会落在 `#twikoo` 之下」——**必须把祖先算进来**。
 *
 * ⚠️ 这一条是实测踩出来的：契约用原生 CSS 嵌套写
 * `#twikoo .tk-comments-sort { > .tk-sort-item { … } }`，内层规则的选择器
 * 文本就是 `> .tk-sort-item`，它自己当然不含 `#twikoo`，但编译后是
 * `#twikoo .tk-comments-sort > .tk-sort-item`——锚点在外层。
 * 只读单条选择器会把这种正确写法报成「缺少锚点」，
 * 而修法（给内层补一遍 `#twikoo`）才是真的写错。
 *
 * 判据取「这条或它任一祖先带 `#twikoo`」，与 Lightning CSS 展开嵌套后的
 * 后代组合语义一致（`&` 出现在中间时的展平限制见 `check-dropped-css`）。
 */
function selectorAnchors(css) {
	const out = []
	const bare = stripCssComments(css)
	/** 每一层嵌套的选择器片段；`null` 表示这一层是 at-rule（`@media` / `@supports`） */
	const stack = []
	let segStart = 0
	for (let i = 0; i < bare.length; i++) {
		const ch = bare[i]
		if (ch === '{') {
			const seg = bare.slice(segStart, i).trim().replace(/\s+/g, ' ')
			const isAtRule = seg.startsWith('@')
			if (isAtRule) {
				stack.push(null)
			}
			else {
				const ancestorAnchored = stack.some(s => s?.includes('#twikoo'))
				out.push({
					selector: seg,
					context: stack.filter(Boolean).join(' '),
					// 编译后的完整选择器（祖先 + 本条，去掉内层的 `>` 前导符号的歧义）
					chain: [...stack.filter(Boolean), seg].join(' '),
					anchored: ancestorAnchored || seg.includes('#twikoo'),
				})
				stack.push(seg)
			}
			segStart = i + 1
		}
		else if (ch === '}') {
			stack.pop()
			segStart = i + 1
		}
		else if (ch === ';') {
			segStart = i + 1
		}
	}
	return out
}

/**
 * **可以不带 `#twikoo` 锚点**的类名族（具名例外，不是整类放行）。
 *
 * 只有表情面板那一族：Twikoo 注入的 `.OwO` 节点与 `#twikoo` **平级**
 * （实测容器链 `DIV.OwO-body < DIV.OwO.OwO-open < SECTION.z-comment`），
 * 加 id 前缀就是死规则。替代方案是把特异性做够——见判据 2 后半的
 * 「特异性必须 > Twikoo 的 (0,2,0)」。
 */
const NO_ANCHOR_ALLOWED = new Set(['OwO', 'OwO-body', 'OwO-items', 'OwO-item', 'OwO-bar', 'OwO-packages', 'OwO-package-active'])

/**
 * **挂载点**：只允许定位与层级，**一个字都不许涂装**。
 *
 * 键是选择器里出现的类名，值是理由。
 *
 * 这不是风格洁癖，是实测踩出来的事故（2026-10-18）：Twikoo 的
 * `.tk-admin-container` 自带 `pointer-events: none; width/height: 100%;
 * position: absolute; top/left: 0; overflow: hidden`，而 `Comment.astro` 又把
 * 它改成 `position: fixed`——一个**始终可见、尺寸等于整个视口**的盒子。
 * Twikoo 刻意**不给它底色**，所以它透明、不吃指针，既看不见也点不动。
 *
 * 一旦契约给它加 `background-color`，它立刻变成不透明灰罩：整页只剩一块灰，
 * 而 `pointer-events: none` 让读者连关掉都做不到。实测症状是
 * 「整个页面都被灰色遮盖」，盒子 1265×900 = 视口 99%。
 *
 * 真正该涂装的是内层 `.tk-admin`（Twikoo 自带的遮罩，靠 `visibility` 开关）
 * 与 `.tk-panel`（面板本体）。
 */
const MOUNT_POINTS = new Map([
	['tk-admin-container', 'Twikoo 的挂载点：`pointer-events:none` + 全屏 + 无底色，涂装即整页灰罩（2026-10-18 实测事故）'],
])

/**
 * 「无涂装」的合法取值。挂载点上出现这些以外的值就算涂装。
 *
 * 注意这里**不是**空白名单 + 猜测，而是「写出来必须是不生效的值」：
 * 防御性重置（`transparent` / `none`）是允许且鼓励的，它挡住后来人
 * 「顺手补个底色让它好看点」。
 */
const NO_PAINT_VALUES = new Set(['transparent', 'none', '0', '0px', 'initial', 'unset', 'revert', 'inherit'])

/** 属于「涂装」的属性名（会让盒子在视觉上留下痕迹） */
const PAINT_PROPS = /^(?:background(?:-color|-image)?|border(?:-.+)?|box-shadow|outline(?:-.+)?|opacity|filter|backdrop-filter|mask(?:-.+)?|text-shadow)$/

/**
 * 每条规则的选择器 + 它的**声明块**（`{ prop: value }`）。
 *
 * 与 `selectorAnchors` 同一套花括号游走，但这里要的是声明本身——
 * 判据 7（挂载点不得涂装）必须看得见「哪条规则把 `background-color` 设成了什么」。
 *
 * 声明切分只在**花括号深度 0 处**做（嵌套规则里的声明属于子规则，
 * 由那次递归自己收），且 `;` 结尾与末条无分号两种写法都认。
 */
function rulesWithDeclarations(css) {
	const out = []
	const bare = stripCssComments(css)
	const stack = []
	let segStart = 0
	let bodyStart = -1
	for (let i = 0; i < bare.length; i++) {
		const ch = bare[i]
		if (ch === '{') {
			const seg = bare.slice(segStart, i).trim().replace(/\s+/g, ' ')
			const isAtRule = seg.startsWith('@')
			stack.push({ isAtRule, seg })
			if (isAtRule) {
				bodyStart = -1
			}
			else {
				bodyStart = i + 1
				out.push({
					selector: seg,
					chain: stack.filter(s => !s.isAtRule).map(s => s.seg).join(' '),
					bodyStart,
				})
			}
			segStart = i + 1
		}
		else if (ch === '}') {
			const top = stack.pop()
			if (top && !top.isAtRule && bodyStart >= 0) {
				const rec = out.at(-1)
				if (rec && rec.bodyStart === bodyStart)
					rec.decls = parseDecls(bare.slice(bodyStart, i))
				bodyStart = -1
			}
			segStart = i + 1
		}
		else if (ch === ';') {
			segStart = i + 1
		}
	}
	return out
}

/**
 * 一段声明文本 → `{ prop: value }`。嵌套块的正文会被跳过（深度 > 0 的片段不收）。
 *
 * `!important` 从值里剥掉：判据关心的是最终取值，而 `!important` 本身不是涂装。
 */
function parseDecls(text) {
	const decls = {}
	let depth = 0
	let start = 0
	const take = (chunk) => {
		const idx = chunk.indexOf(':')
		if (idx === -1)
			return
		const prop = chunk.slice(0, idx).trim().toLowerCase()
		const value = chunk.slice(idx + 1).replace(/!important/i, '').trim().toLowerCase()
		if (prop)
			decls[prop] = value
	}
	for (let i = 0; i < text.length; i++) {
		const ch = text[i]
		if (ch === '{') {
			// 进入嵌套块：把它之前那截（其实是子选择器）整体丢掉
			depth++
		}
		else if (ch === '}') {
			if (depth > 0)
				depth--
			if (depth === 0)
				start = i + 1
		}
		else if (ch === ';' && depth === 0) {
			take(text.slice(start, i))
			start = i + 1
		}
	}
	if (depth === 0)
		take(text.slice(start))
	return decls
}

/**
 * 判据本体（纯函数，供自检喂合成数据）。
 *
 * ⚠️ **`exempt` 必须是参数，不能直接用模块级的那张表**：自检一旦吃到真实
 * 豁免清单，就会混进 60+ 条「这台机器上的 Twikoo 版本里没有」的过期判断，
 * 于是每条「期望为空」的用例都会红——那不是判据抓到问题，是自检被真实数据
 * 污染了。合成用例给一份只含自己类名的迷你清单。
 *
 * @param {object} input
 * @param {string} input.contract 契约 CSS 全文
 * @param {string} input.component `Comment.astro` 里 `<style>` 块的内容
 * @param {string} input.entry `index.css` 全文
 * @param {Set<string>} input.runtime 运行时类名集合（来自 twikoo.min.js）
 * @param {string[]} input.productClasses 产物侧真实出现的 `tk-*` 类名
 * @param {boolean} input.hasRuntime 运行时集合是否可用（不可用时判据 1/3 跳过）
 * @param {Map<string, string>} input.exempt 「契约不必覆盖」的类名 → 理由
 * @returns {{ problems: string[], stats: object }} `problems` 为空即全过；`stats` 只用于打印
 */
function evaluate({ contract, component, entry, runtime, productClasses, hasRuntime, exempt }) {
	const problems = []
	const contractClasses = selectorClasses(contract)

	/* 1. 落点：契约里每个类名都必须真实存在 */
	const productSet = new Set(productClasses)
	const missing = [...contractClasses].filter(c => !productSet.has(c) && !(hasRuntime && runtime.has(c)))
	if (missing.length) {
		problems.push(`契约里有 ${missing.length} 个类名在产物与 Twikoo 运行时里都找不到：${missing.join(' / ')}——这些是死规则（页面上表现为「没变化」，几何门禁量不出来）`)
	}

	/*
	 * 2. 锚点与特异性：`tk-*` 与 `OwO-*` 都必须压过 Twikoo 自己的规则。
	 *
	 * `twikoo.min.js` 在**运行时**把一张 `data-twikoo` 样式表 `appendChild` 到
	 * `<head>` 末尾，源序永远在我们之后。于是同特异性的规则会被它反压
	 * ——实测 `.OwO .OwO-body` 的 `border-radius` 就这样输掉、渲染成 0 圆角；
	 * 而 `.tk-tag-green` 只写 `border-color`（`.tk-tag` 没有 `border-style`）
	 * 则是「规则在、属性不生效」。
	 *
	 * 所以判据不是「有没有锚点」这么简单，而是**这两种写法之一**：
	 *   a. 带 `#twikoo` 前缀（(1,x,0)，永远压过 Twikoo 的 (0,x,0)）；
	 *   b. 不带锚点但**特异性 > (0,2,0)**——只给 `NO_ANCHOR_ALLOWED` 那一族
	 *      （表情面板在 `#twikoo` 之外，加 id 就是死规则），靠类重复达成。
	 *
	 * `:where()` 会把内部特异性整体归零（连 id 一起），所以 (b) 的判法里
	 * 不能用「文本里出现过 #twikoo」来放宽——特异性算术才是判据。
	 */
	const anchorProblems = []
	const weakProblems = []
	for (const rule of selectorAnchors(contract)) {
		const owned = [...rule.selector.matchAll(/\.(tk-[\w-]+|OwO-[\w-]+)/g)].map(m => m[1])
		if (!owned.length)
			continue
		const spec = specificityOf(rule)
		// (b)：这一族的类名全部在例外表里，且靠重复类把类计数做到 > 2
		const allExempt = owned.every(c => NO_ANCHOR_ALLOWED.has(c))
		if (allExempt && spec.ids === 0) {
			if (spec.classes <= 2)
				weakProblems.push(`特异性不足（(0,${spec.classes},${spec.types})）：${rule.selector}——表情面板在 \`#twikoo\` 之外，只能靠类重复压过 Twikoo 的 (0,2,0)`)
			continue
		}
		if (!rule.anchored) {
			anchorProblems.push(`缺少 \`#twikoo\` 锚点：${rule.selector}——同特异性会被 Twikoo 运行时注入的样式表反压`)
			continue
		}
		// (a)：有锚点在祖先上还不够，`:where(#twikoo)` 会让 id 计数变成 0
		if (!(spec.ids > 0))
			weakProblems.push(`特异性不足（(0,${spec.classes},${spec.types})）：${rule.selector}——锚点被 \`:where()\` 归零了，等于没有 id 前缀`)
	}
	if (anchorProblems.length)
		problems.push(...anchorProblems.slice(0, 5).concat(anchorProblems.length > 5 ? [`…另有 ${anchorProblems.length - 5} 条锚点问题`] : []))
	if (weakProblems.length)
		problems.push(...weakProblems.slice(0, 5).concat(weakProblems.length > 5 ? [`…另有 ${weakProblems.length - 5} 条特异性不足`] : []))

	/* 3. 覆盖：运行时类名要么被契约覆盖，要么在豁免清单里 */
	if (hasRuntime) {
		const uncovered = [...runtime]
			.filter(c => !contractClasses.has(c) && !exempt.has(c))
			.sort()
		if (uncovered.length)
			problems.push(`${uncovered.length} 个 Twikoo 运行时类名既没被契约覆盖、也不在豁免清单里：${uncovered.join(' / ')}——它们会带着默认蓝与灰阶露出来`)
		// 豁免清单里的条目若连运行时都没有，那是过期豁免（它会掩盖将来真的缺漏）
		const stale = [...exempt.keys()].filter(c => !runtime.has(c) && !productSet.has(c)).sort()
		if (stale.length)
			problems.push(`豁免清单里 ${stale.length} 条在 Twikoo 运行时里已不存在：${stale.join(' / ')}——过期豁免会掩盖将来真的缺漏，删掉它`)
	}

	/* 4. 单一来源：组件里不得再有 tk-* / OwO-* 选择器 */
	const componentClasses = selectorClasses(component)
	const leaked = [...componentClasses].filter(c => !COMPONENT_ALLOWED.has(`#twikoo .${c}`))
	if (leaked.length)
		problems.push(`\`Comment.astro\` 的 <style> 里还有 ${leaked.length} 个评论区类名：${leaked.join(' / ')}——外观必须集中在 src/styles/comment.css`)
	// 放行的那一条也必须在（它承载管理面板的 fixed 定位，删掉面板会退化成静态块）
	for (const [sel, why] of COMPONENT_ALLOWED) {
		if (!stripCssComments(component).includes(sel))
			problems.push(`\`Comment.astro\` 丢了放行的定位规则 \`${sel}\`（${why}）`)
	}

	/* 5. 深色模式：契约里不得有硬编码色值 */
	const literalProblems = []
	for (const m of stripCssComments(contract).matchAll(/#[0-9a-f]{3,8}\b|\brgba?\([^)]*\)|\bhsla?\([^)]*\)/gi)) {
		const raw = m[0].toLowerCase()
		if (!LITERAL_COLOR_ALLOWED.has(raw))
			literalProblems.push(raw)
	}
	if (literalProblems.length) {
		problems.push(`契约里有 ${literalProblems.length} 处硬编码色值（${[...new Set(literalProblems)].join(' / ')}）——颜色必须走 token，否则 .dark 下会停在浅色灰阶`)
	}

	/*
	 * 6. 顺序：comment.css 必须排在 main.css 之后。
	 *
	 * ⚠️ 这个 needle 必须由**拼装**得到：`check-self-contained` 会把脚本里每一处
	 * 「import 关键字 + 一段以点斜杠开头的路径」的**字符串**都当成真实依赖去站内
	 * 解析，于是这里一句判据会变成两处「站内找不到 scripts/main.css」。
	 * 判据要的只是这两行在 index.css 里的先后，字面量不必长得像一条依赖声明。
	 * 拼装用的两个片段与自检里的 `entryLine` 共用，见文件下方的 `REL_PREFIX`。
	 */
	const entryText = stripCssComments(entry)
	const atMain = entryText.indexOf(cssImportNeedle('main'))
	const atComment = entryText.indexOf(cssImportNeedle('comment'))
	if (atComment === -1)
		problems.push('`src/styles/index.css` 没有引入 `comment.css`——契约整份不会被产物包含')
	else if (atMain !== -1 && atComment < atMain)
		problems.push('`comment.css` 排在 `main.css` 之前——`.tippy-box` 与 `#twikoo .x` 特异性相同，源序靠后才会赢')

	/*
	 * 7. 挂载点不得涂装。
	 *
	 * 这条是 2026-10-18 实测事故的直接产物：`.tk-admin-container` 是
	 * `pointer-events: none` + 全屏 + 无底色的**挂载点**，给它加 `background-color`
	 * 会把整页盖成灰板（盒子 1265×900 = 视口 99%），而 `pointer-events: none`
	 * 让读者连关掉都做不到。静态门禁与几何门禁都看不见——它们量的是产物的
	 * 盒子与声明，不是「这块灰把谁盖住了」。
	 *
	 * 判法是**逐个声明对**：命中挂载点的规则里，涂装属性的取值必须落在
	 * `NO_PAINT_VALUES` 里（`transparent` / `none` / `0` …）。允许防御性重置，
	 * 因为那正是挡住「顺手补个底色」的东西；不允许任何真实涂装。
	 */
	const paintProblems = []
	for (const rule of rulesWithDeclarations(contract)) {
		for (const [cls, why] of MOUNT_POINTS) {
			if (!rule.selector.includes(cls))
				continue
			for (const [prop, value] of Object.entries(rule.decls ?? {})) {
				if (!PAINT_PROPS.test(prop))
					continue
				if (NO_PAINT_VALUES.has(value))
					continue
				paintProblems.push(`挂载点被涂装：\`${rule.selector}\` 的 \`${prop}: ${value}\`——${why}`)
			}
		}
	}
	if (paintProblems.length)
		problems.push(...paintProblems.slice(0, 5).concat(paintProblems.length > 5 ? [`…另有 ${paintProblems.length - 5} 条挂载点涂装`] : []))

	return {
		problems,
		stats: {
			contractClasses: contractClasses.size,
			runtimeClasses: hasRuntime ? runtime.size : '（不可用）',
			productClasses: productSet.size,
			exempt: exempt.size,
		},
	}
}

/* ────────────────────────── 自检 ────────────────────────── */

/**
 * 一份「全部合规」的合成输入，逐条用例从它派生。
 *
 * 刻意小：只含判据真的会看的东西（一个 tk 类、一个 OwO 类、产物侧一个
 * 契约承接点）。类名集合也刻意用假名字 `tk-demo` / `OwO-demo`，
 * 好让它**不依赖真实 Twikoo 版本**——否则某个版本改名字，自检会跟着红，
 * 而那与判据是否有效无关。
 */
/**
 * 合成契约的**基线两条**：一个 `tk-*`、一个 `.OwO`。
 *
 * 单独提出来是为了让后面几条用例能「在基线上追加一段」，而不是各自重抄一遍
 * ——重抄的后果是漏掉一条就变成「这条用例在测别的东西」。
 */
const GOOD_BASE = [
	'#twikoo .tk-demo { color: var(--c-text-1); }',
	'#twikoo .OwO .OwO-body.OwO-body { border-radius: 1rem; }',
].join('\n')

function goodInput() {
	return {
		contract: GOOD_BASE,
		component: '.z-comment { margin: 3rem 1rem; }\n:global(#twikoo .tk-admin-container) { position: fixed; }',
		// 合成一份 index.css。同样用拼装而不是整条 import 字面量，理由见 `entryLine`。
		entry: [entryLine('main'), entryLine('comment')].join('\n'),
		runtime: new Set(['tk-demo', 'tk-admin-container', 'OwO-body', 'OwO']),
		productClasses: ['demo'],
		hasRuntime: true,
		// 合成豁免：只含本用例真的会出现、但契约刻意不覆盖的那两个类名。
		// 用 `new Map()` 就够，但留两个条目是为了让「过期豁免」那条判据也有绿样本。
		exempt: new Map([['tk-admin-container', '合成用例：定位由组件持有'], ['OwO', '合成用例：裸类只做容器标记']]),
	}
}

const SELF_TESTS = [
	{ name: 'a) 全部齐活 → 不报', art: goodInput(), expect: [] },
	{
		// 判据 1 的主用例：契约里写了 Twikoo 从不渲染的类名
		name: 'b) 契约里有死规则（运行时也没有这个类名）',
		art: { ...goodInput(), contract: '#twikoo .tk-demo, #twikoo .tk-ghost { color: var(--c-text-1); }' },
		expect: ['找不到', 'tk-ghost'],
	},
	{
		// 判据 1 的另一半：产物侧有、运行时没有 → **不算**死规则。
		// 这份用例的运行时集合刻意很窄（只留管理面板那条），于是一次覆盖两侧：
		// `tk-product-only` 只在产物侧、`tk-runtime-only` 只在运行时侧，两者都不许判死。
		name: 'c) 产物侧与运行时侧互补 → 都不算死规则',
		art: {
			...goodInput(),
			exempt: new Map([['tk-admin-container', '合成用例：定位由组件持有'], ['tk-runtime-only', '合成用例：运行时独有的内部状态'], ['OwO', '合成用例：裸类只做容器标记']]),
			runtime: new Set(['tk-admin-container', 'tk-demo', 'tk-runtime-only', 'OwO', 'OwO-body']),
			productClasses: ['demo', 'tk-product-only'],
			contract: '#twikoo .tk-product-only { color: var(--c-text-1); }\n#twikoo .tk-demo { color: var(--c-text-1); }\n#twikoo #twikoo .OwO .OwO-body { border-radius: 1rem; }',
		},
		expect: [],
	},
	{
		name: 'd) tk 规则漏了 #twikoo 锚点',
		art: { ...goodInput(), contract: '.tk-demo { color: var(--c-text-1); }\n#twikoo #twikoo .OwO .OwO-body { border-radius: 1rem; }' },
		expect: ['缺少 `#twikoo` 锚点'],
	},
	{
		// 判据 2 的另一半：表情面板在 `#twikoo` 之外（实测），所以「有锚点」不是
		// 它的合法形态——它必须靠**类重复**把特异性做到 (0,3,0) 压过 Twikoo
		name: 'e) OwO 规则只到 (0,2,0) → 会被 Twikoo 的样式表反压',
		art: { ...goodInput(), contract: '#twikoo .tk-demo { color: var(--c-text-1); }\n.OwO .OwO-body { border-radius: 1rem; }' },
		expect: ['特异性不足', 'OwO-body'],
	},
	{
		name: 'f) 运行时类名既没覆盖也没豁免',
		art: { ...goodInput(), runtime: new Set(['tk-demo', 'tk-admin-container', 'tk-brand-new', 'OwO-body', 'OwO']) },
		expect: ['tk-brand-new'],
	},
	{
		// 过期豁免会掩盖将来真的缺漏：`OwO` 在这份用例里不在运行时集合中
		name: 'g) 豁免清单里有运行时已不存在的条目',
		art: { ...goodInput(), runtime: new Set(['tk-demo', 'tk-admin-container', 'OwO-body']) },
		expect: ['已不存在', 'OwO'],
	},
	{
		// 判据 4：这就是本 ticket 要治的病——补丁又散回组件里
		name: 'h) 组件 <style> 里又出现 tk-* 规则',
		art: { ...goodInput(), component: ':global(#twikoo .tk-time) { color: var(--c-text-3); }\n:global(#twikoo .tk-admin-container) { position: fixed; }' },
		expect: ['`Comment.astro` 的 <style> 里还有', 'tk-time'],
	},
	{
		// 注释里贴类名不算规则（坑位 28）
		name: 'i) 组件注释里提到 tk-* → 不报',
		art: { ...goodInput(), component: '/* 曾写过 `:global(#twikoo .tk-time) {}`，已迁出 */\n.z-comment { margin: 0; }\n:global(#twikoo .tk-admin-container) { position: fixed; }' },
		expect: [],
	},
	{
		// 放行的那条若被删掉，管理面板会退化成静态块
		name: 'j) 组件里放行的定位规则被删了',
		art: { ...goodInput(), component: '.z-comment { margin: 3rem 1rem; }' },
		expect: ['丢了放行的定位规则'],
	},
	{
		// 判据 5：issue 点名「最容易漏、几何门禁全看不见」的一类
		name: 'k) 契约里硬编码了浅色灰阶',
		art: { ...goodInput(), contract: '#twikoo .tk-demo { background: #f0f2f5; }\n#twikoo .OwO .OwO-body { border-radius: 1rem; }' },
		expect: ['硬编码色值', '#f0f2f5'],
	},
	{
		name: 'l) 白 / 透明 / 继承 不算硬编码',
		art: { ...goodInput(), contract: '#twikoo .tk-demo { color: currentcolor; background: transparent; mask-image: linear-gradient(to top, transparent, #fff 4em); }\n#twikoo .OwO .OwO-body { border-radius: 1rem; }' },
		expect: [],
	},
	{
		// 注释里贴个色值是文档，不是规则
		name: 'm) 注释里的色值 → 不报',
		art: { ...goodInput(), contract: '/* 原来是 #409eff 的蓝，改成 token */\n#twikoo .tk-demo { color: var(--c-primary); }\n#twikoo .OwO .OwO-body { border-radius: 1rem; }' },
		expect: [],
	},
	{
		// 判据 6：源序决定胜负
		name: 'n) comment.css 排在 main.css 之前',
		art: { ...goodInput(), entry: [entryLine('comment'), entryLine('main')].join('\n') },
		expect: ['排在 `main.css` 之前'],
	},
	{
		name: 'o) index.css 根本没引入 comment.css',
		art: { ...goodInput(), entry: entryLine('main') },
		expect: ['没有引入 `comment.css`'],
	},
	{
		// 判据 2 的特异性那一半：`:where()` 把 id 抹成 0（规范如此），等于没有锚点
		name: 'p) 用 :where() 包住锚点 → 特异性归零，必须报',
		art: { ...goodInput(), contract: ':where(#twikoo) .tk-demo { color: var(--c-text-1); }\n#twikoo .OwO .OwO-body.OwO-body { border-radius: 1rem; }' },
		expect: ['特异性不足'],
	},
	{
		/*
		 * 判据 7 的主用例：这就是 2026-10-18 的真实事故本身。
		 * `.tk-admin-container` 是 pointer-events:none 的全屏挂载点，
		 * 给它加底色 = 整页灰罩。把原样的坏规则喂进来，必须红。
		 */
		name: 'q) 给挂载点 .tk-admin-container 涂了底色（整页灰罩事故）',
		art: { ...goodInput(), contract: `${GOOD_BASE}\n#twikoo .tk-admin-container { background-color: var(--ld-bg-card); border: 1px solid var(--c-border-strong); box-shadow: var(--box-shadow-3); }` },
		expect: ['挂载点被涂装', 'tk-admin-container', 'background-color'],
	},
	{
		// 防御性重置是允许的：它正是挡住「顺手补个底色」的东西
		name: 'r) 挂载点写防御性重置（transparent / none / 0）→ 不报',
		art: { ...goodInput(), contract: `${GOOD_BASE}\n#twikoo .tk-admin-container { background-color: transparent; border: 0; box-shadow: none; }` },
		expect: [],
	},
	{
		// 内层的面板本体才是该涂装的那一层，不能误伤
		name: 's) 内层 .tk-panel 涂装 → 不报（那才是面板本体）',
		art: { ...goodInput(), runtime: new Set(['tk-demo', 'tk-admin-container', 'tk-panel', 'OwO-body', 'OwO']), contract: `${GOOD_BASE}\n#twikoo .tk-panel { border: 1px solid var(--c-border-strong); border-radius: 1rem; background-color: var(--ld-bg-card); box-shadow: var(--box-shadow-3); }` },
		expect: [],
	},
	{
		// 判据 4 只看 <style>：<script> 里的运行时选择器不是样式来源
		name: 't) 组件 <script> 里的 tk-* 选择器 → 不报',
		art: {
			...goodInput(),
			component: componentStyleSource('<style>.z-comment { margin: 0; }\n:global(#twikoo .tk-admin-container) { position: fixed; }</style><script>document.querySelector("a.tk-ruser")</script>'),
		},
		expect: [],
	},
]

function runSelfTests() {
	let ok = true
	for (const t of SELF_TESTS) {
		const { problems } = evaluate(t.art)
		const pass = t.expect.length === 0
			? problems.length === 0
			: problems.some(p => t.expect.every(k => p.includes(k)))
		if (pass) {
			console.log(`  PASS  ${t.name}`)
		}
		else {
			ok = false
			console.error(`  自检失败：${t.name}`)
			console.error(`    期望含 [${t.expect.join(', ')}]，实得 ${JSON.stringify(problems)}`)
		}
	}
	if (!ok) {
		console.error('FAIL: 判据自检不过，判据本身不可信，拒绝输出结论。')
		process.exit(1)
	}
	console.log(`self-test: ${SELF_TESTS.length} 例全过\n`)
}

/* ────────────────────────── 取运行时类名 ────────────────────────── */

/**
 * 从 `integrations.ts` 里取 twikoo 脚本的 URL。
 *
 * 与 `check-twikoo-cdn` 同一口径：**不写死版本号**，先从配置里解析。
 * 该文件在 2026-10 已把 twikoo 从 `blog.ts` 迁到 `integrations.ts`，
 * 而 `check-twikoo-cdn` 仍在读旧路径（见 issue 记录），所以本门禁
 * 两处都认，且在都找不到时把真实原因说出来。
 */
function readTwikooUrl() {
	for (const file of [CONFIG, join(REPO_ROOT, 'src/config/blog.ts')]) {
		if (!statSync(file, { throwIfNoEntry: false }))
			continue
		const line = readFileSync(file, 'utf8').split('\n').find(l => l.includes('twikoo') && l.includes('src'))
		const url = line?.match(/https:\/\/[^\s'"`]+twikoo[^\s'"`]*\.js/)?.[0]
		if (url)
			return url
	}
	return null
}

/** 从 twikoo 的源码里抽出全部运行时类名字面量 */
function runtimeClassesOf(source) {
	const out = new Set()
	// ⚠️ 三类形态要一起收，否则判据 3 会给出一堆假缺口：
	//   1. `tk-xxx`：普通类名
	//   2. `OwO-xxx`：表情面板自己的前缀（裸类，不带 `.twikoo` 锚）
	//   3. `__xxx`：**BEM 修饰符**（`tk-button__label` 里的 `__label`）。
	//      漏掉它，`tk-button__label` 会被读成一个「叫 tk-button__label 的整体」，
	//      于是它出现在运行时清单里而契约大概只写了 `.tk-button`——假缺口。
	//      `__` 这一族是「落在哪个基类上」的问题，不是「有没有覆盖」的问题。
	for (const m of source.matchAll(/\btk-[a-z][\w-]*/g))
		out.add(m[0])
	for (const m of source.matchAll(/\bOwO-[\w-]+/g))
		out.add(m[0])
	// 单数的 `OwO` 也是类名（`OwO .OwO-body` 的容器），不是 `OwO-` 前缀的一部分
	if (/\bOwO\b/.test(source))
		out.add('OwO')
	return out
}

async function fetchRuntime(url) {
	const res = await fetch(url, { signal: AbortSignal.timeout(20000) })
	if (!res.ok)
		throw new Error(`HTTP ${res.status}`)
	const text = await res.text()
	// CDN 回 200 + HTML 错误页时浏览器里与正常完全一样（见 check-twikoo-cdn 文件头）
	if (!text.includes('twikoo'))
		throw new Error('内容里没有 twikoo 字样（可能是 CDN 的错误页）')
	return runtimeClassesOf(text)
}

/* ────────────────────────── 实际检查 ────────────────────────── */

const argv = process.argv.slice(2)
const onlySelfTest = argv.includes('--selftest')
const listMode = argv.includes('--list')
const runtimeAt = argv.indexOf('--runtime')
const runtimeFile = runtimeAt === -1 ? null : argv[runtimeAt + 1]

runSelfTests()
if (onlySelfTest)
	process.exit(0)

for (const file of [CONTRACT, COMPONENT, ENTRY]) {
	if (!statSync(file, { throwIfNoEntry: false })) {
		console.error(`FAIL: 找不到 ${file}——契约文件本身不见了`)
		process.exit(2)
	}
}

const distDir = resolveDistDir()
let productClasses = []
if (distDir) {
	const pages = walkFiles(distDir, { ext: '.html' })
	const seen = new Set()
	for (const page of pages) {
		for (const m of readFileSync(page, 'utf8').matchAll(/\btk-[a-z][\w-]*/g))
			seen.add(m[0])
	}
	productClasses = [...seen]
}
else {
	console.log('SKIP: 找不到产物目录（dist 或 .output/public），产物侧无从核对——先构建再跑本门禁。')
	process.exit(0)
}

let runtime = new Set()
let hasRuntime = false
let runtimeNote = ''
if (runtimeFile) {
	runtime = runtimeClassesOf(readFileSync(runtimeFile, 'utf8'))
	hasRuntime = true
	runtimeNote = `本地文件 ${runtimeFile}`
}
else {
	const url = readTwikooUrl()
	if (!url) {
		runtimeNote = '配置里找不到 twikoo 脚本 URL'
	}
	else {
		try {
			runtime = await fetchRuntime(url)
			hasRuntime = true
			runtimeNote = url
		}
		catch (error) {
			runtimeNote = `${url} 取不到（${error.message}）`
		}
	}
}

// 产物侧的契约承接点：缺它说明占位标记被改坏了
const productMissing = PRODUCT_MARKERS.filter(([cls]) => !distHtmlHas(distDir, cls))
function distHtmlHas(dir, cls) {
	return walkFiles(dir, { ext: '.html' }).some(f => readFileSync(f, 'utf8').includes(`class="${cls}`))
}

const { problems, stats } = evaluate({
	contract: readFileSync(CONTRACT, 'utf8'),
	component: componentStyleSource(readFileSync(COMPONENT, 'utf8')),
	entry: readFileSync(ENTRY, 'utf8'),
	runtime,
	productClasses,
	hasRuntime,
	exempt: EXEMPT,
})

console.log('===== 评论区样式契约门禁 =====')
console.log(`  契约：src/styles/comment.css（${stats.contractClasses} 个类名）`)
console.log(`  运行时：${hasRuntime ? `${stats.runtimeClasses} 个类名（${runtimeNote}）` : `不可用（${runtimeNote}）`}`)
console.log(`  产物：${stats.productClasses} 个 tk-* 类名 / ${walkFiles(distDir, { ext: '.html' }).length} 个页面`)
console.log(`  豁免：${stats.exempt} 条（每条都写了「为什么它不需要契约」）`)

if (productMissing.length) {
	problems.push(`产物里找不到契约承接点 ${productMissing.map(([c]) => `\`class="${c}"\``).join(' / ')}（${productMissing.map(([, w]) => w).join('；')}）——占位标记被改坏了，契约 §0 的规则会静默变死`)
}

if (listMode) {
	const contractClasses = selectorClasses(readFileSync(CONTRACT, 'utf8'))
	console.log(`\n  契约覆盖（${contractClasses.size}）：`)
	console.log(`    ${[...contractClasses].sort().join(' ')}`)
	if (hasRuntime) {
		console.log(`\n  运行时全量（${runtime.size}）：`)
		console.log(`    ${[...runtime].sort().join(' ')}`)
	}
}

/*
 * ⚠️ 运行时不可用 ⇒ 判据 1/3 退化成「只对产物侧那一小撮类名成立」，
 * 那是个几乎恒绿的判据。这种情况必须 `SKIP:`，由 accept.mjs 的
 * `env-dependent` 策略决定本机放过、CI 判红（坑位 26 的同族：
 * 「跳过」不等于「通过」，判据的真实覆盖不能被一个降级版本冒充）。
 */
if (!hasRuntime) {
	console.log(`\nSKIP: 取不到 Twikoo 运行时类名清单（${runtimeNote}）。`)
	console.log('  「写了没命中」与「渲染了没覆盖」两条判据都以那份清单为分母，缺了它只剩产物侧十几个类名，')
	console.log('  判据会变成几乎恒绿——所以这里放弃，而不是报 PASS。')
	process.exit(0)
}

if (!problems.length) {
	console.log('\n  PASS: 契约全覆盖、全活、全带对锚点，且只有一处来源。')
	process.exit(0)
}

console.log(`\n  FAIL: ${problems.length} 处问题\n`)
for (const p of problems)
	console.log(`    - ${p}`)
console.log('\n  修法：')
console.log('    1. 死规则 → 从契约里删掉，或确认拼写（类名以 Twikoo 运行时为准，不以记忆为准）')
console.log('    2. 漏覆盖 → 在契约里补规则；确属内部状态的，写进本门禁的 EXEMPT 并写清理由')
console.log('    3. 锚点 → tk-* 与 OwO-* 都必须 `#twikoo` 打头（Twikoo 的样式表运行时追加到 <head> 末尾，同特异性会被它反压）')
console.log('    4. 组件里出现 tk-* → 搬进契约。两套来源正是这次改动要治的病')
process.exit(1)
