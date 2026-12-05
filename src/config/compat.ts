/** 迁移兼容开关的集中管理点；页面主流程只引用本模块。 */
export const compat = {
	/**
	 * 暂时隐藏文章内容页的合集区块。
	 * 恢复时须同时改为 false 并回填文章 frontmatter 的 `collection:` 字段；
	 * 组件按 collectionKey 取数据，缺字段时不会渲染。
	 */
	hideCollectionBlock: true,
} as const
