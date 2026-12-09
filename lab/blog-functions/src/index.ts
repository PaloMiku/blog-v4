import type { Env } from './lib/cors'
import { applyCors, preflightResponse } from './lib/cors'
import { createPluginRouter } from './lib/plugin-router'
import { jsonResponse } from './lib/response'
import { healthPlugin } from './plugins/health'
import { steamPlugin } from './plugins/steam'

const router = createPluginRouter([
	healthPlugin,
	steamPlugin,
])

export default {
	async fetch(request: Request, env: Env) {
		const { pathname } = new URL(request.url)
		if (request.method === 'OPTIONS')
			return preflightResponse(request, env, router.methodsFor(pathname))

		let response: Response
		try {
			response = await router.fetch(request, env)
		}
		catch {
			response = jsonResponse({ error: 'internal_server_error' }, { status: 500 })
		}

		return applyCors(request, response, env)
	},
}
