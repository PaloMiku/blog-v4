/**
 * 红控：MDC 语法转换的每一类缺陷都必须让**构建**失败。
 *
 * 判据是构建退出码，不是脚本输出——「打了分不算红」那一族。
 * 每一例都真的跑一次 astro build（~4s），跑完把探针页删掉。
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import process from 'node:process'

const PROBE = 'src/content/posts/2026/10/_mdc-red.mdx'
const FM = '---\ntitle: 红控（临时）\ndate: 2026-10-04 00:00:00\ndraft: true\n---\n\n'
mkdirSync(dirname(PROBE), { recursive: true })

const CASES = [
	{
		name: '页签 3 个但只写了 2 个标记',
		expect: /声明了 3 个页签，但只有 2 个/,
		body: '::tab{tabs=\'["一", "二", "三"]\'}\n#tab1\n甲\n#tab2\n乙\n::\n',
	},
	{
		name: '标记不连续（tab1 后直接 tab3）',
		expect: /面板编号必须从 1 连续递增/,
		body: '::tab{tabs=\'["一", "二"]\'}\n#tab1\n甲\n#tab3\n丙\n::\n',
	},
	{
		name: '块指令没有闭合',
		expect: /没有闭合/,
		body: '::alert{type="info"}\n你好\n',
	},
	{
		name: '面板正文含围栏与嵌套组件（应当构建成功）',
		expect: /页面没构建|dist/,
		shouldBuild: true,
		body: '::tab{tabs=\'["一", "二"]\'}\n#tab1\n```js\nconsole.log(1)\n```\n#tab2\n::alert{type="info"}\n乙\n::\n::\n',
	},
]

function build() {
	const r = spawnSync('pnpm', ['build'], { encoding: 'utf8', shell: process.platform === 'win32' })
	return { code: r.status, log: `${r.stdout || ''}${r.stderr || ''}` }
}

let bad = 0
for (const [i, c] of CASES.entries()) {
	writeFileSync(PROBE, FM + c.body, 'utf8')
	const { code, log } = build()
	// `shouldBuild` 的用例反过来判：必须**构建成功**，且产出的页面存在
	if (c.shouldBuild) {
		const file = 'dist/2026/10/_mdc-red/index.html'
		const built = code === 0 && existsSync(file)
		if (!built)
			bad++
		console.log(`[${i + 1}] ${built ? '绿 ✓' : '炸了 ✗'}  exit=${code}  ${c.name}`)
		continue
	}
	const matched = c.expect.test(log)
	const ok = code !== 0 && matched
	if (!ok)
		bad++
	console.log(`[${i + 1}] ${ok ? '红 ✓' : '未拦住 ✗'}  exit=${code}  ${c.name}`)
	if (!ok) {
		const err = log.split('\n').filter(l => l.includes('[ERROR]') || l.includes('[mdc]')).slice(0, 3)
		for (const l of err) console.log(`      ${l.slice(0, 150)}`)
	}
}

if (existsSync(PROBE))
	rmSync(PROBE)
console.log('')
console.log(bad ? `RESULT: FAIL - ${bad} 个红控没拦住` : 'RESULT: PASS - 每类缺陷都让构建失败')
process.exit(bad ? 1 : 0)
