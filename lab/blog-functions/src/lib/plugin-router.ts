import type { Env } from './cors'
import { jsonResponse } from './response'

export interface PluginRoute {
	method: string
	path: string
	handler: (request: Request, env: Env) => Response | Promise<Response>
}

export interface WorkerPlugin {
	name: string
	routes: PluginRoute[]
}

export function createPluginRouter(plugins: WorkerPlugin[]) {
	const routes = new Map<string, Map<string, { plugin: string, handler: PluginRoute['handler'] }>>()

	for (const plugin of plugins) {
		for (const route of plugin.routes) {
			const method = route.method.toUpperCase()
			const pathRoutes = routes.get(route.path) ?? new Map()
			if (pathRoutes.has(method)) {
				const registeredBy = pathRoutes.get(method)?.plugin
				throw new Error(`Duplicate route ${method} ${route.path} in plugins ${registeredBy} and ${plugin.name}`)
			}

			pathRoutes.set(method, { plugin: plugin.name, handler: route.handler })
			routes.set(route.path, pathRoutes)
		}
	}

	function methodsFor(path: string) {
		return [...(routes.get(path)?.keys() ?? [])].sort()
	}

	async function fetch(request: Request, env: Env) {
		const { pathname } = new URL(request.url)
		const pathRoutes = routes.get(pathname)
		if (!pathRoutes)
			return jsonResponse({ error: 'not_found' }, { status: 404 })

		const method = request.method.toUpperCase()
		const route = pathRoutes.get(method)
		if (!route) {
			return jsonResponse({ error: 'method_not_allowed' }, {
				status: 405,
				headers: { allow: [...methodsFor(pathname), 'OPTIONS'].join(', ') },
			})
		}

		return route.handler(request, env)
	}

	return { fetch, methodsFor }
}
