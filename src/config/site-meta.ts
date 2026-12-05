/**
 * 站点/主题标识信息：描述上游 Clarity 主题，与本站包版本无关。
 * 这些值已冻结在页面产物里，跟随上游 bump 时改字面量，不要读本地 package.json。
 */

/** 主题包名，渲染时经 `pascalCase()` 得到 `Clarity` */
export const themeName = 'clarity'

/** 主题版本号，渲染为「主题: Clarity 3.8.1」等处 */
export const themeVersion = '3.8.1'

/** `<meta name="generator" data-github-repo>` 的值；指向站点自身，保持既有产物不变。 */
export const themeHomepage = 'https://blog.sotkg.com'

/** 备案信息，页脚与「关于」面板共用。 */
export const icp = {
	number: '鲁ICP备2024102866号-2',
	url: 'https://beian.miit.gov.cn/',
} as const
