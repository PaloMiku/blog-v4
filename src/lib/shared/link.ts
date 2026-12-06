import { fromUrl, parseDomain, ParseResultType } from 'parse-domain'

/**
 * `isPathFile` 内联实现：判据是**扩展名白名单**，不是「看起来像文件路径」——
 * 末段带任意后缀不算文件，命中下面清单才返回 true（所以 `/foo.xyz` 是 false）。
 */
const FILE_EXT_RE = /\.[0-9a-z]+$/i

const fileExtensions = [
	// Images
	'jpg',
	'jpeg',
	'png',
	'gif',
	'bmp',
	'webp',
	'svg',
	'ico',
	// Documents
	'pdf',
	'doc',
	'docx',
	'xls',
	'xlsx',
	'ppt',
	'pptx',
	'txt',
	'md',
	'markdown',
	// Archives
	'zip',
	'rar',
	'7z',
	'tar',
	'gz',
	// Audio
	'mp3',
	'wav',
	'flac',
	'ogg',
	'opus',
	'm4a',
	'aac',
	'midi',
	'mid',
	// Video
	'mp4',
	'avi',
	'mkv',
	'mov',
	'wmv',
	'flv',
	'webm',
	// Web
	'html',
	'css',
	'js',
	'json',
	'xml',
	'tsx',
	'jsx',
	'ts',
	'vue',
	'svelte',
	'xsl',
	'rss',
	'atom',
	// Programming
	'php',
	'py',
	'rb',
	'java',
	'c',
	'cpp',
	'h',
	'go',
	// Data formats
	'csv',
	'tsv',
	'sql',
	'yaml',
	'yml',
	// Fonts
	'woff',
	'woff2',
	'ttf',
	'otf',
	'eot',
	// Executables/Binaries
	'exe',
	'msi',
	'apk',
	'ipa',
	'dmg',
	'iso',
	'bin',
	// Scripts/Config
	'bat',
	'cmd',
	'sh',
	'env',
	'htaccess',
	'conf',
	'toml',
	'ini',
	// Package formats
	'deb',
	'rpm',
	'jar',
	'war',
	// E-books
	'epub',
	'mobi',
	// Common temporary/backup files
	'log',
	'tmp',
	'bak',
	'old',
	'sav',
]

function isPathFile(path: string) {
	const lastSegment = path.split('/').pop()
	const ext = (lastSegment || path).match(FILE_EXT_RE)?.[0]
	return !!(ext && fileExtensions.includes(ext.replace('.', '')))
}

const domainTip: Record<string, string> = {
	'github.io': 'GitHub Pages 域名',
	'netlify.app': 'Netlify 域名',
	'pages.dev': 'Cloudflare 域名',
	'thisis.host': '纸鹿提供的域名',
	'vercel.app': 'Vercel 域名',
	'zeabur.app': 'Zeabur 域名',
}

export function getDomain(url: string) {
	const domain = fromUrl(url)
	return typeof domain === 'symbol' ? url : domain
}

export function getMainDomain(url: string, useIcann?: boolean) {
	const hostname = getDomain(url)
	const parseResult = parseDomain(hostname)
	if (parseResult.type !== ParseResultType.Listed)
		return hostname
	const { domain, topLevelDomains } = useIcann ? parseResult.icann : parseResult
	return `${domain}.${topLevelDomains.join('.')}`
}

export function getDomainType(mainDomain: string) {
	return domainTip[mainDomain]
}

const githubUsernameRegex = /github\.com\/([a-zA-Z0-9-]+)(?:\/[^/]+)?(\/?)$/

export function getGithubUsername(url?: string) {
	if (!url)
		return ''
	return url.match(githubUsernameRegex)?.[1] ?? ''
}

export function isExtLink(url?: string) {
	return url
		? url.includes(':') || url.startsWith('//') || !!isPathFile(url)
		: false
}

export function safelyDecodeUriComponent(str: string) {
	try {
		return decodeURIComponent(str)
	}
	catch {
		return str
	}
}

/** 静态托管添加的尾斜杠不应改变页面身份或 Content 缓存键。 */
export function normalizeContentPath(path: string) {
	return path.replace(/\/+$/, '') || '/'
}

/**
 * vue-router `aria-current="page"` 的静态等价物：NuxtLink 自动给指向当前页的链接
 * 加该属性，Astro 侧原只有 BlogSidebar 自己算的 currentMark，漏掉其余链接。
 * 属性不影响外观但读屏会念，属功能差异。静态构建里 `Astro.url.pathname` 可用，
 * 所以完全能做到。
 *
 * 边界：`to` 带 query/hash 一律不标（静态构建拿不到访问者的 location.search/hash，
 * 比不了就不猜）；外链、页内锚点、to 未定义也不标。
 */
export function currentPageHref(to: string | undefined, pathname: string): 'page' | undefined {
	if (!to || !to.startsWith('/') || to.startsWith('//') || isExtLink(to))
		return undefined
	// 带 query / hash 的交给上面的说明：无法判定，直接不标
	if (to.includes('?') || to.includes('#'))
		return undefined
	return normalizeContentPath(to) === normalizeContentPath(pathname) ? 'page' : undefined
}
