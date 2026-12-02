// Node ESM resolve hook：让 plain Node 能直接 import 仓库里的 `.ts` 源文件。
//
// 源码沿用 Vite 风格的**无扩展名**相对 import（`'../config/blog'`），而 Node
// 原生 type stripping 要求扩展名可解析。只在默认解析失败时补 `.ts` / `.js` /
// `.mjs` 与目录 index，不改变任何正常解析路径。
//
// 与 `tests/harness-hooks.mjs` 的区别：这里不映射 `astro:content`，也不改时区——
// 友链检测 CLI 只读纯数据模块，不需要内容集合。
export async function resolve(specifier, context, nextResolve) {
	try {
		return await nextResolve(specifier, context)
	}
	catch (err) {
		const recoverable = err?.code === 'ERR_MODULE_NOT_FOUND' || err?.code === 'ERR_UNSUPPORTED_DIR_IMPORT'
		if (!(specifier.startsWith('.') || specifier.startsWith('/')) || !recoverable)
			throw err
		for (const candidate of [`${specifier}.ts`, `${specifier}.mjs`, `${specifier}.js`, `${specifier}/index.ts`]) {
			try {
				return await nextResolve(candidate, context)
			}
			catch {
				// 继续尝试下一个候选
			}
		}
		throw err
	}
}
