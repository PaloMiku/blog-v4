#!/usr/bin/env node
/**
 * 门禁：主题令牌的核心对比度不达标。
 *
 * ## 这条门禁在防什么
 *
 * 对比度是**改动令牌时最容易顺带弄坏、且没有任何几何门禁看得见**的东西。
 * 把 `--c-text-3` 从 46% 调到 70% 看着只是「淡一点」，构建全绿、页面也正常，
 * 但 23 处元信息文字就跌到 2.11:1——低于 WCAG AA 的 4.5:1，而**没有任何
 * 现有门禁会报红**。`check-layout` 断言令牌「存在」，`check-prose-layer`
 * 断言正文完整，两者都量不出对比度。
 *
 * ## 为什么读源文件而不是读产物
 *
 * 令牌是 `hsl(var(--hue-theme) H S% L%)`，`--hue-theme` 又在别处定义，
 * 产物 CSS 里是编译后的字面量。但**产物才是浏览器看到的东西**——如果某个
 * 组件在自己的 `<style>` 里覆盖了同名令牌，源码里的值就不作数了。
 *
 * 折中：判据读 `src/styles/color.css`（令牌的唯一定义处），因为
 * `check-self-contained` 与既有约定都保证组件不得重定义全局令牌
 * （实测 0 处）。真出现覆盖时，这条门禁会与产物不一致，届时应改读产物。
 *
 * ## 判据
 *
 * 每个前景令牌与该主题的**实际底色**（`--c-bg`）之间：
 *   - 文字类令牌（text / primary 作为文字色）≥ 4.5:1（WCAG AA 正文）
 *   - 边界类令牌（border-strong）≥ 3:1（WCAG 1.4.11 非文本对比度）
 *
 * 另有三组**成对**判据（`bg` 字段显式指定对手，不跟 `--c-bg` 比）：
 *   - `--ld-border-card` vs `--ld-bg-card` ≥ 1.3:1
 *   - `--c-text-3` vs `--ld-bg-card` ≥ 4.5:1
 *   - 选中态四件套 `--c-primary-tint-text` vs `--c-primary-tint` /
 *     `--c-primary-tint-hover` ≥ 4.5:1，`--c-primary-tint-border` vs
 *     `--c-primary-tint` ≥ 1.3:1
 *   - 软底文字 `--c-*-soft-text` vs 各自的 `--c-*-soft`（alpha 底，先按
 *     `under: '--ld-bg-card'` 合成）≥ 4.5:1
 *   - 实心主按钮文字 `--c-bg` vs `--c-primary` / `--c-primary-hover` /
 *     `--c-primary-active` ≥ 4.5:1 * 卡片是全站最常见的文字载体，而卡片底（`--c-bg-3` 18%）与页面底
 * （`--c-bg-1` 10%）都是深色，对着页面底色算达标**不代表**对着卡片底也达标。
 * 深色档实测过 20% 边界压在 18% 卡片底上只有 1.07:1——
 * 边框在数学上存在、在屏幕上不存在，所有几何门禁都看不见。
 *
 * 选中态那三对同理：它是**唯一一处**拿彩色当背景的地方，
 * 而「彩色底上放什么字」在同一枚 hue 的两套主题里答案正好相反。
 *
 * 软底与按钮那两族是同一类问题的延伸：`--c-primary-soft` / `--c-success-soft`
 * 是 13~20% 的 alpha 底，直接拿它的 RGB 去比，算出来的是**屏幕上不存在**的
 * 颜色，必须先合成到卡片底再算；而主按钮的悬停档曾用
 * `filter: brightness(1.08)`，把白字比值从 4.79 压到 4.44——亮度滤镜改变的是
 * 底，永远不会改变文字色，所以那条路径上的错误只能靠「把交互色写成令牌」消掉。 *
 * 只覆盖**已在本仓库实测过、且被大量消费**的核心令牌，不做全站扫描：
 * 全量扫描要解析所有继承与叠色，判据会复杂到没法证伪。
 *
 * ## 阈值为什么按「用途」而不是统一 4.5
 *
 * WCAG 1.4.11 管的是「识别控件所必需的视觉信息」，对边界这类非文字元素
 * 要求 3:1；1.4.3 对正文文字要求 4.5:1。把边框也按 4.5 卡，会逼出一堆
 * 没人需要的重边框——那正是本站「无边框 + 背景分层」视觉语言要避免的。
 *
 * ## 如何自证（改本脚本后必须做）
 *
 * 把 `color.css` 里的 `--c-text-3` 调回 70%，本脚本应变红并报出实测比值；
 * 还原后应变绿。**没被看过变红的门禁等于没有门禁。**
 *
 * 卡片那一对同理：把深色档的 `--ld-border-card` 从 `28%` 改回 `20%`，
 * 应对 `--ld-border-card` 报 `1.07:1 < 门槛 1.3:1`；还原后回绿。
 * 这条自证必须做——它正是本次引入它的理由，而 1.07:1 是**真实踩过的值**，
 * 不是构造出来的。
 *
 * 选中态那三对同理：把浅色档的 `--c-primary-tint-text` 从 `36%` 提到 `70%`
 * （那是主色 `--c-primary` 的明度，即「又回到原来那块亮色」的起点），
 * 应报浅色档两条 `2.31:1` / `2.03:1 < 门槛 4.5:1`；还原后回绿。
 *
 * 软底那四对：把浅色档的 `--c-success-soft-text` 改回 `--c-success`
 * （即「又拿基色当文字」），应报 `2.71:1 < 门槛 4.5:1`；还原后回绿。
 * 主按钮那三对：把浅色档 `--c-primary-hover` 改回 `--c-primary`
 * 不会变红（同色），所以红测要用**真实踩过的值**：把 `--c-primary-hover`
 * 换成 `hsl(var(--hue-theme) 100% 60%)`（旧 `brightness(1.08)` 的效果），
 * 应报 `4.02:1`；还原后回绿。
 *
 * 用法：node scripts/check-contrast.mjs
 * 退出码：0 = 通过；1 = 有令牌不达标；2 = 脚本自身出错
 */
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { REPO_ROOT } from './lib/paths.mjs'

const COLOR_CSS = path.join(REPO_ROOT, 'src/styles/color.css')

if (!fs.existsSync(COLOR_CSS)) {
	console.error(`找不到 ${COLOR_CSS}，脚本自身出错`)
	process.exit(2)
}

const src = fs.readFileSync(COLOR_CSS, 'utf8')

/**
 * 色相取自 `--hue-theme` 的字面值。不硬编码 220 —— 万一有人改了主色相，
 * 这道门禁必须跟着变，否则会在错误的色相上算出一堆假的对拍数。
 */
const hueMatch = src.match(/--hue-theme:\s*(\d+(?:\.\d+)?)deg/)
if (!hueMatch) {
	console.error('--hue-theme 解析失败，脚本自身出错')
	process.exit(2)
}
const HUE = Number(hueMatch[1])

/**
 * 取出一个规则块的内容（不含花括号）。
 *
 * 用花括号深度计数而不是找第一个 `\n}`：`color.css` 里内嵌过带花括号的
 * 注释（--c-border-strong 上方那段），按行尾匹配会截在中途。
 * 同时剥掉注释，避免注释里的字面量被当成声明。
 */
function block(selectorRe) {
	const m = src.match(selectorRe)
	if (!m)
		return null
	const open = m.index + m[0].length - 1
	let depth = 0
	for (let i = open; i < src.length; i++) {
		const ch = src[i]
		if (ch === '{') {
			depth++
		}
		else if (ch === '}') {
			depth--
			if (depth === 0) {
				const body = src.slice(open + 1, i)
				return body.replace(/\/\*[\s\S]*?\*\//g, '')
			}
		}
	}
	return null
}

const light = block(/^\s*:root,[\t\v\f\r \xA0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]*\n\s*\.light\s*\{/m)
const dark = block(/^\s*\.dark\s*\{/m)
if (!light || !dark) {
	console.error('color.css 结构与预期不符，脚本自身出错')
	process.exit(2)
}

/**
 * 取一条声明字面值（注释已由 block() 剥掉）。
 *
 * 前面必须落在行首或分隔符上：不能用 `\b`，`--c-bg` 的 `-` 两侧都是非单词
 * 字符，而 `\b` 只在单词/非单词之间成立。也不能直接锚定名字，否则
 * `--c-bg` 会先命中 `--c-bg-1`。
 */
function declaration(blockSrc, name) {
	const m = blockSrc.match(new RegExp(`(?:^|[\\s;])${name}:\\s*([^;]+);`))
	return m ? m[1].trim() : null
}

/**
 * 解析颜色字面量 → `{ rgb: [0..1 三元组], alpha }`。
 *
 * 令牌表里实际出现三种形态，缺一种就会静默 SKIP：
 *   - `hsl(var(--hue-theme) S% L%)`：色相跟随主题；
 *   - `hsl(120deg 45% 28%)`：语义色与创作档的固定色相；
 *   - `#5A5` / `#3F32`：简写 hex（4 位是 RGBA，不是 RGB 加半个 alpha）。
 * `hsl(… / 15%)` 的 alpha 必须保留——软底就是靠它叠在卡片底上的，
 * 丢掉 alpha 会拿一个屏幕上不存在的颜色去算对比度。
 */
function parseColor(raw) {
	if (raw.startsWith('hsl(') && raw.endsWith(')')) {
		// 按 `/` 拆 alpha，再按空白拆三个分量：`var(--hue-theme)` 内部没有空白。
		const [huePart, ...alphaParts] = raw.slice(4, -1).trim().split('/')
		const parts = huePart.trim().split(/\s+/)
		if (parts.length !== 3)
			return null
		const h = parts[0] === 'var(--hue-theme)' ? HUE : Number(parts[0].replace('deg', ''))
		const s = Number(parts[1].replace('%', ''))
		const l = Number(parts[2].replace('%', ''))
		const alphaRaw = alphaParts.join('/').trim()
		const alpha = alphaRaw
			? (alphaRaw.endsWith('%') ? Number(alphaRaw.slice(0, -1)) / 100 : Number(alphaRaw))
			: 1
		if ([h, s, l, alpha].some(Number.isNaN))
			return null
		return { rgb: hslToRgb([h, s, l]), alpha }
	}
	const hex = raw.match(/^#([\da-f]{3,8})$/i)
	if (hex) {
		let h = hex[1]
		if (h.length === 3 || h.length === 4)
			h = [...h].map(c => c + c).join('')
		if (h.length === 6 || h.length === 8) {
			const part = i => (i < h.length ? Number.parseInt(h.slice(i, i + 2), 16) / 255 : 1)
			return { rgb: [part(0), part(2), part(4)], alpha: part(6) }
		}
	}
	return null
}

function resolve(theme, name) {
	let cur = name
	for (let hop = 0; hop < 4; hop++) {
		let raw = null
		// `.dark` 只重定义需要换档的令牌，语义色等仍从浅色档继承；
		// 同一层里浅色档在后、但被 `.dark` 声明过的已在前面命中。
		for (const blockSrc of theme.sources) {
			raw = declaration(blockSrc, cur)
			if (raw)
				break
		}
		if (!raw)
			return null
		const color = parseColor(raw)
		if (color)
			return color
		const next = raw.match(/^var\((--[\w-]+)\)$/)
		if (!next)
			return null
		cur = next[1]
	}
	return null
}

function hslToRgb([h, s, l]) {
	s /= 100
	l /= 100
	const c = (1 - Math.abs(2 * l - 1)) * s
	const x = c * (1 - Math.abs((h / 60) % 2 - 1))
	const m = l - c / 2
	const hh = ((h % 360) + 360) % 360
	let r
	let g
	let b
	if (hh < 60)
		[r, g, b] = [c, x, 0]
	else if (hh < 120)
		[r, g, b] = [x, c, 0]
	else if (hh < 180)
		[r, g, b] = [0, c, x]
	else if (hh < 240)
		[r, g, b] = [0, x, c]
	else if (hh < 300)
		[r, g, b] = [x, 0, c]
	else [r, g, b] = [c, 0, x]
	return [r + m, g + m, b + m]
}

function relativeLuminance(rgb) {
	const [r, g, b] = rgb.map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
	return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/**
 * 把带 alpha 的颜色合成到不透明底上。软底（15~20%）只有在合成之后
 * 才是浏览器真正画出来的颜色。
 */
function composite(color, under) {
	return {
		rgb: color.rgb.map((c, i) => c * color.alpha + under.rgb[i] * (1 - color.alpha)),
		alpha: 1,
	}
}

function contrast(fgColor, bgColor, under) {
	const fg = fgColor.alpha < 1 ? composite(fgColor, under) : fgColor
	const bg = bgColor.alpha < 1 ? composite(bgColor, under) : bgColor
	const a = relativeLuminance(fg.rgb)
	const b = relativeLuminance(bg.rgb)
	const hi = Math.max(a, b)
	const lo = Math.min(a, b)
	return (hi + 0.05) / (lo + 0.05)
}

/**
 * 要查的组合。`need` 按用途取：正文 4.5:1（WCAG 1.4.3），边界 3:1（1.4.11）。
 * 只列被大量消费、且实测过会出问题的令牌。
 */
const CHECKS = [
	{ fg: '--c-text-1', need: 4.5, why: '正文主色' },
	{ fg: '--c-text-2', need: 4.5, why: '次级文字' },
	{ fg: '--c-text-3', need: 4.5, why: '元信息（23 处消费）' },
	{ fg: '--c-primary', need: 4.5, why: '主色，作为文字/链接使用' },
	{ fg: '--c-border-strong', need: 3.0, why: '控件边界（26 处消费）' },
	/*
	 * 选中态四件套：底色 / 文字 / 描边 / 悬停档，**成组**校验。
	 *
	 * 同一枚 hue 在浅色档是「浅底 + 深字」，深色档是「暗底 + 浅字」，
	 * 各自对着 `--c-bg` 算都说明不了问题，必须对着彼此算。
	 * 文字对悬停档也要查——悬停只换底色，文字色不变，那一档要是掉了
	 * 对比度，用户鼠标一上去就看不见字。
	 */
	{ fg: '--c-primary-tint-text', bg: '--c-primary-tint', need: 4.5, why: '选中项文字 vs 选中底' },
	{ fg: '--c-primary-tint-text', bg: '--c-primary-tint-hover', need: 4.5, why: '选中项文字 vs 悬停底' },
	/*
	 * 描边只要求「肉眼可分辨」，与卡片边界同理取 1.3：它是装饰性分隔，
	 * 不是控件识别边界——选中态本身还有底色与字重两重信号。
	 */
	{ fg: '--c-primary-tint-border', bg: '--c-primary-tint', need: 1.3, why: '选中项描边 vs 选中底' },
	/*
	 * 卡片面与卡片边界。这一对**只对着彼此**算，与页面底色无关：
	 * 卡片浮起靠的是「自己的边界能从自己的底色里分离出来」。
	 * 深色档实测过 20% 边界压在 18% 卡片底上（1.07:1）——
	 * 边框在数学上存在、在屏幕上不存在，而所有几何门禁都看不见。
	 * 门槛取 1.3 而非 3:1：`--ld-border-card` 是卡片形状的**装饰性**分隔，
	 * WCAG 1.4.11 管的是「识别控件所必需」的边界，卡片内容本身可读，
	 * 卡不卡 3:1 都有争议；1.3 是「肉眼可分辨」的下限，也是这次修的起点。
	 */
	{ fg: '--ld-border-card', bg: '--ld-bg-card', need: 1.3, why: '卡片边界 vs 卡片底' },
	{ fg: '--c-text-3', bg: '--ld-bg-card', need: 4.5, why: '元信息压在卡片底上' },
	/*
	 * 软底强调色：底是 13~20% 的 alpha，**必须先合成**到卡片底上再算。
	 * 直接拿 alpha 颜色比，算出来的是屏幕上不存在的色；而基色
	 * （`--c-primary` / `--c-success` …）的亮度是为「线与图标」挑的，
	 * 压在软底上只有 2.4~3.9:1。这一族是它们各自的文字档。
	 */
	{ fg: '--c-primary-soft-text', bg: '--c-primary-soft', under: '--ld-bg-card', need: 4.5, why: '软底主色文字' },
	{ fg: '--c-primary-soft-text', need: 4.5, why: '软底主色文字兼作悬停文字（页面底）' },
	{ fg: '--c-success-soft-text', bg: '--c-success-soft', under: '--ld-bg-card', need: 4.5, why: '软底成功色文字' },
	{ fg: '--c-warning-soft-text', bg: '--c-warning-soft', under: '--ld-bg-card', need: 4.5, why: '软底警告色文字' },
	{ fg: '--c-error-soft-text', bg: '--c-error-soft', under: '--ld-bg-card', need: 4.5, why: '软底错误色文字' },
	/*
	 * 实心主按钮：文字是 `--c-bg`（反色），底是主色。悬停与按下各查一档——
	 * 原实现用 `filter: brightness()` 改底，白字比值从 4.79 跌到 4.44，
	 * 而亮度滤镜不会动文字色，所以只有把交互色写成令牌才能被量出来。
	 */
	{ fg: '--c-bg', bg: '--c-primary', need: 4.5, why: '主按钮文字' },
	{ fg: '--c-bg', bg: '--c-primary-hover', need: 4.5, why: '主按钮悬停文字' },
	{ fg: '--c-bg', bg: '--c-primary-active', need: 4.5, why: '主按钮按下文字' },
]

const THEMES = [
	{ name: 'light', sources: [light] },
	// 深色档不是独立令牌表：没声明的键（语义色、创作档）沿用浅色档的值。
	{ name: 'dark', sources: [dark, light] },
]

const failures = []

for (const theme of THEMES) {
	const pageBg = resolve(theme, '--c-bg')
	if (!pageBg) {
		console.error(`${theme.name} 的 --c-bg 解析失败，脚本自身出错`)
		process.exit(2)
	}

	console.log(`--- ${theme.name}（底色 --c-bg）---`)
	for (const { fg, bg: bgToken, under: underToken, need, why } of CHECKS) {
		const fgColor = resolve(theme, fg)
		if (!fgColor) {
			console.log(`  SKIP  ${fg} 解析失败（未定义或不是可解析的颜色），本脚本算不了`)
			continue
		}
		// 给了 bg 就对着那枚令牌算；没给才用主题底色
		const bgColor = bgToken ? resolve(theme, bgToken) : pageBg
		if (!bgColor) {
			console.error(`${theme.name} 的 ${bgToken} 解析失败，脚本自身出错`)
			process.exit(2)
		}
		// alpha 底要压到某个不透明底上才有意义，默认是页面底色
		const under = resolve(theme, underToken ?? '--c-bg')
		if (!under) {
			console.error(`${theme.name} 的 ${underToken} 解析失败，脚本自身出错`)
			process.exit(2)
		}
		const r = contrast(fgColor, bgColor, under)
		const pass = r >= need
		if (!pass)
			failures.push(`${theme.name} 的 ${fg}：实测 ${r.toFixed(2)}:1 < 门槛 ${need}:1（${why}）`)
		console.log(`  ${pass ? 'OK  ' : 'FAIL'}  ${fg.padEnd(18)} ${r.toFixed(2).padStart(6)}:1  (需 ≥${need})  ${why}`)
	}
	console.log('')
}

if (failures.length) {
	console.log(`RESULT: FAIL - ${failures.length} 个组合不达标`)
	for (const f of failures)
		console.log(`  - ${f}`)
	process.exit(1)
}

console.log('RESULT: PASS - 核心令牌在两个主题下均达标')
