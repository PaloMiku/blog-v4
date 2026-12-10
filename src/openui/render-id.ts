/**
 * 渲染期唯一 id。
 *
 * 面积图的渐变要挂 `url(#id)`，而同一页可能有多张图；直接用
 * `oui-area-0` 这种常量会在第二个图表上产生重复 id（HTML 不合法，
 * 浏览器只认第一个，颜色碰巧一致但语义是坏的）。
 *
 * 计数器随模块实例走：一次构建内递增，因此**同一份文档里**唯一。
 * 跨页面重复无所谓——id 的作用域本来就是文档。
 */
let seq = 0

export function nextRenderId(prefix = 'oui'): string {
	seq += 1
	return `${prefix}-${seq}`
}
