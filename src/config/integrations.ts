/**
 * 第三方集成配置：统计与评论服务的接入参数。
 * `scripts` 中的属性会原样透传为 head 里 `<script>` 的属性。
 */

import musicPlaylists from '../data/music-playlists.json'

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

/**
 * 侧栏迷你播放器。
 *
 * `endpoint` 是 Meting 兼容接口，浏览器会拼上
 * `?server=<server>&type=playlist&id=<id>`。歌单 ID 列表在
 * `src/data/music-playlists.json`，可填多个，播放器会合并去重；
 * 数组为空时组件不渲染。接口需允许跨域。
 * 返回字段兼容 `title/author` 与 `name/artist` 两种常见写法。
 *
 * 换接口后必须实测 `type=url` 能返回音频：有的实例只代理元数据，音频链
 * 会 404（`api.i-meto.com` 就是这样，歌单能解析但一首也放不出）。
 */
export const musicPlayer = {
	endpoint: 'https://api.qijieya.cn/meting/',
	/** Meting 的 server 参数：netease / tencent / kugou 等 */
	server: 'netease',
	/** 歌单 ID 列表，编辑 src/data/music-playlists.json */
	playlists: musicPlaylists,
}

/**
 * Steam 状态组件。
 *
 * `endpoint` 指向 Workers 的 `/api/steam/status` 完整地址；留空时组件不渲染。
 * 浏览器直接请求 Worker，Worker 的 `BLOG_ORIGINS` 需包含本站 origin。
 */
export const steamStatus = {
	endpoint: import.meta.env.PUBLIC_STEAM_STATUS_ENDPOINT?.trim() ?? '',
	// 初始链接与头像，需与 Worker 的 STEAM_USER_ID 对应；接口返回后会覆盖。
	profile: 'https://steamcommunity.com/profiles/76561199716827163/',
	avatar: 'https://avatars.akamai.steamstatic.com/65bb0b3b51bf57feb4e2ad4d7a25c52e3e5aa7ab_medium.jpg',
}
