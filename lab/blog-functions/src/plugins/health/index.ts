import type { WorkerPlugin } from '../../lib/plugin-router'
import { jsonResponse } from '../../lib/response'

export const healthPlugin: WorkerPlugin = {
	name: 'health',
	routes: [
		{
			method: 'GET',
			path: '/healthz',
			handler: () => jsonResponse({ status: 'ok' }),
		},
	],
}
