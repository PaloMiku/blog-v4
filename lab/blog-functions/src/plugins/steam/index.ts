import type { Env } from '../../lib/cors'
import type { WorkerPlugin } from '../../lib/plugin-router'
import { jsonResponse } from '../../lib/response'

const STEAM_API_URL = 'https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/'
const CACHE_TTL_SECONDS = 60
const REQUEST_TIMEOUT_MS = 8000

const PERSONA_STATES = [
	'offline',
	'online',
	'busy',
	'away',
	'snooze',
	'looking_to_trade',
	'looking_to_play',
] as const

type SteamStatus = typeof PERSONA_STATES[number] | 'playing' | 'unknown'

interface SteamPlayer {
	steamid: string
	personaname?: string
	profileurl?: string
	avatarfull?: string
	communityvisibilitystate?: number
	personastate?: number
	lastlogoff?: number
	gameextrainfo?: string
	gameid?: string
}

interface SteamStatusPayload {
	steamId: string
	personaName: string
	avatarUrl: string | null
	profileUrl: string
	status: SteamStatus
	game: { id: string | null, name: string } | null
	lastLogoffAt: string | null
	private: boolean
	updatedAt: string
}

interface CacheStorageWithDefault extends CacheStorage {
	default: Cache
}

function getConfig(env: Env) {
	const apiKey = env.STEAM_API_KEY?.trim()
	const steamId = env.STEAM_USER_ID?.trim()
	if (!apiKey || !steamId || !/^\d{17}$/.test(steamId))
		return null

	return { apiKey, steamId }
}

function normalizeStatus(player: SteamPlayer, steamId: string): SteamStatusPayload {
	const isPrivate = player.communityvisibilitystate !== undefined && player.communityvisibilitystate < 3
	const game = player.gameextrainfo
		? { id: player.gameid ?? null, name: player.gameextrainfo }
		: null

	let status: SteamStatus = 'unknown'
	if (isPrivate)
		status = 'unknown'
	else if (game)
		status = 'playing'
	else if (player.personastate !== undefined)
		status = PERSONA_STATES[player.personastate] ?? 'unknown'

	return {
		steamId: player.steamid || steamId,
		personaName: player.personaname || 'Steam',
		avatarUrl: player.avatarfull ?? null,
		profileUrl: player.profileurl || `https://steamcommunity.com/profiles/${steamId}/`,
		status,
		game,
		lastLogoffAt: player.lastlogoff ? new Date(player.lastlogoff * 1000).toISOString() : null,
		private: isPrivate,
		updatedAt: new Date().toISOString(),
	}
}

async function fetchPlayer(apiKey: string, steamId: string) {
	const url = new URL(STEAM_API_URL)
	url.searchParams.set('key', apiKey)
	url.searchParams.set('steamids', steamId)

	const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
	if (!response.ok)
		throw new Error(`Steam API returned ${response.status}`)

	const payload = await response.json() as { response?: { players?: SteamPlayer[] } }
	const player = payload.response?.players?.[0]
	if (!player)
		throw new Error('Steam API returned no player')

	return player
}

function getCache() {
	if (typeof caches === 'undefined')
		return null

	const storage = caches as CacheStorageWithDefault
	return storage.default ?? null
}

async function readCache(cacheKey: Request) {
	const cache = getCache()
	if (!cache)
		return null

	try {
		return await cache.match(cacheKey) ?? null
	}
	catch {
		return null
	}
}

async function writeCache(cacheKey: Request, response: Response) {
	const cache = getCache()
	if (!cache)
		return

	try {
		await cache.put(cacheKey, response)
	}
	catch {
		// 缓存是优化项，写入失败不应让本次请求变成 502。
	}
}

async function getSteamStatus(env: Env) {
	const config = getConfig(env)
	if (!config) {
		return jsonResponse({ error: 'steam_not_configured' }, {
			status: 503,
			headers: { 'cache-control': 'no-store' },
		})
	}

	const cacheKey = new Request(`https://steam-status.internal/${config.steamId}`)
	const cached = await readCache(cacheKey)
	if (cached)
		return cached

	const player = await fetchPlayer(config.apiKey, config.steamId)
	const response = jsonResponse(normalizeStatus(player, config.steamId), {
		headers: {
			'cache-control': `public, max-age=30, s-maxage=${CACHE_TTL_SECONDS}, stale-while-revalidate=120`,
		},
	})

	await writeCache(cacheKey, response.clone())
	return response
}

export const steamPlugin: WorkerPlugin = {
	name: 'steam',
	routes: [
		{
			method: 'GET',
			path: '/api/steam/status',
			handler: async (_request, env) => {
				try {
					return await getSteamStatus(env)
				}
				catch {
					return jsonResponse({ error: 'steam_unavailable' }, {
						status: 502,
						headers: { 'cache-control': 'no-store' },
					})
				}
			},
		},
	],
}
