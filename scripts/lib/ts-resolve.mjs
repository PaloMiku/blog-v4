import { register } from 'node:module'

// `node --import ./scripts/lib/ts-resolve.mjs <script.ts>` 的入口：
// 注册同目录的 resolve hook，让 plain Node 能解析无扩展名的相对 TS import。
register(new URL('./ts-hooks.mjs', import.meta.url))
