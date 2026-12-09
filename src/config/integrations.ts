/**
 * 第三方集成配置：统计与评论服务的接入参数。
 * `scripts` 中的属性会原样透传为 head 里 `<script>` 的属性。
 */

/** 注入 `<head>` 的第三方脚本，src 之外的属性原样透传 */
export const integrationScripts = [
	// 自己部署的 Umami 统计服务
	{ 'src': 'https://umami.sotkg.com/script.js', 'data-website-id': '372ccc48-32bf-434d-a1a2-9879fe82ca32', 'defer': true },
	// Cloudflare Insights 统计服务
	{ 'src': 'https://static.cloudflareinsights.com/beacon.min.js', 'data-cf-beacon': '{"token": "b5c89be9025a4b1ba8750f8fd8850904"}', 'defer': true },
	// Twikoo 评论系统
	//
	// 更换版本或 CDN 后确认 URL 返回 JavaScript；404/HTML 错误页会表现为评论不出来。
	//
	// `data-astro-rerun` 不能摘：twikoo 的基础样式是它执行时才往 head 里注入的
	// `<style data-twikoo>`，ClientRouter 切页会丢掉旧 head 里运行时注入的节点，
	// 而相同脚本默认只执行一次——不重跑就没有基础样式，头像会撑满全屏、
	// 输入框堆成一坨（无刷新进文章必现，刷新即好）。
	{ 'src': 'https://s4.zstatic.net/ajax/libs/twikoo/2.0.12/twikoo.min.js', 'defer': true, 'data-astro-rerun': true },
] as const

/** 自己部署的 Twikoo 服务 */
export const twikoo = {
	// 必须指向云函数本体：站点根只响应浏览器导航，客户端 POST 到 `/` 会失败，
	// 且常被误报为 CORS 问题。换地址后用 POST GET_CONFIG 验证。
	envId: 'https://twikoo.sotkg.com/.netlify/functions/twikoo',
	// preconnect 用 origin 即可，不必写到函数路径。
	preload: 'https://twikoo.sotkg.com/',
}
