export interface Env {
	BLOG_ORIGINS?: string
	STEAM_API_KEY?: string
	STEAM_USER_ID?: string
}

function isHttpOrigin(value: string) {
	try {
		const url = new URL(value)
		return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === value
	}
	catch {
		return false
	}
}

function allowedOrigin(request: Request, env: Env) {
	const origin = request.headers.get('origin')
	if (!origin)
		return null

	const allowedOrigins = env.BLOG_ORIGINS?.split(',').map(value => value.trim()).filter(isHttpOrigin)
	return allowedOrigins?.includes(origin) ? origin : null
}

export function applyCors(request: Request, response: Response, env: Env) {
	const headers = new Headers(response.headers)
	const origin = allowedOrigin(request, env)

	headers.set('vary', 'Origin')
	if (origin)
		headers.set('access-control-allow-origin', origin)

	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	})
}

export function preflightResponse(request: Request, env: Env, methods: string[]) {
	const headers = new Headers({
		vary: 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers',
	})
	const origin = allowedOrigin(request, env)
	const requestedMethod = request.headers.get('access-control-request-method')?.toUpperCase()

	if (origin && requestedMethod && methods.includes(requestedMethod)) {
		headers.set('access-control-allow-origin', origin)
		headers.set('access-control-allow-methods', [...methods, 'OPTIONS'].join(', '))
		headers.set('access-control-allow-headers', 'Content-Type')
		headers.set('access-control-max-age', '600')
	}

	return new Response(null, { status: 204, headers })
}
