# Blog Functions

独立部署到 Cloudflare Workers 的博客 API 服务。功能以 `src/plugins/` 下的插件模块组织，并在 `src/index.ts` 组合注册。当前提供 `GET /healthz` 和 `GET /api/steam/status`。

## 组合功能

每个插件声明自己的路由和处理函数。新增功能时，在 `src/plugins/` 创建插件模块，并把它加入 `src/index.ts` 的插件列表；从列表移除插件即可停用该功能。重复注册相同路径和方法会在 Worker 初始化时失败，避免插件静默覆盖彼此。

插件共享 Worker 的部署、环境变量和 CORS 配置。跨功能通用逻辑放在 `src/lib/`，具体业务实现留在对应插件目录。

## Steam 状态

`GET /api/steam/status` 返回博客主页展示的 Steam 在线状态。SteamID 固定在 `wrangler.jsonc` 的 `STEAM_USER_ID`；API Key 只从 Secret 读取：

```sh
pnpm --filter @clarity/blog-functions exec wrangler secret put STEAM_API_KEY
```

本地开发把同一个键写进 `lab/blog-functions/.dev.vars`：

```sh
STEAM_API_KEY=你的密钥
```

接口成功后缓存 60 秒；缺少配置返回 503，Steam 请求失败返回 502，两者都不缓存。响应中的 `status` 取 `offline` / `online` / `busy` / `away` / `snooze` / `looking_to_trade` / `looking_to_play` / `playing` / `unknown`，`private` 表示资料不可见。博客前端在根目录 `.env` 设置 `PUBLIC_STEAM_STATUS_ENDPOINT` 指向完整接口地址；未设置时不渲染 Steam 组件。

## 本地开发

在仓库根安装依赖，然后启动 Worker：

```sh
pnpm install
pnpm --filter @clarity/blog-functions dev
```

默认 CORS 来源在 `wrangler.jsonc` 的 `BLOG_ORIGINS` 中配置，使用逗号分隔的 origin，不带路径或尾部斜杠。默认允许 `https://blog.sotkg.com` 和 `http://localhost:4321`。浏览器来源不在列表中时，响应不会包含 `Access-Control-Allow-Origin`。

## 部署

先通过 Wrangler 登录 Cloudflare，再单独部署此 Worker：

```sh
pnpm --filter @clarity/blog-functions deploy
```

部署前可用 `pnpm --filter @clarity/blog-functions deploy:dry-run` 检查打包。Worker 默认发布到 `workers.dev`，没有绑定自定义域名；后续接入博客时，把 Worker URL 配置为相应功能的 API 地址。需要密钥时使用 `wrangler secret put <NAME>`，不要把秘密值写进 `wrangler.jsonc` 或仓库文件。
