import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { ABUSE_POINTS, AbuseGuard, formatBlockMessage } from '../_shared/abuse-guard.ts'
import {
  DEFAULT_ALLOWED_PHOTOBOOTH_ORIGIN,
  extractClientIp,
  hmacSha256Hex,
  isAllowedOrigin,
  isLocalhostEnabled,
  parseAllowedOrigins,
} from '../_shared/r2.ts'
import { postgrestInsert, postgrestRpc, type SupabaseRestConfig } from '../_shared/supabase-rest.ts'
import {
  constantTimeStringEqual,
  parseAnalyticsRange,
  validateAnalyticsPayload,
} from './validation.ts'

const DEFAULT_GALLERY_ORIGIN = 'https://livegallery-itmo.vercel.app'
const MAX_INGEST_BYTES = 2048
const SUMMARY_CACHE_TTL_MS = 30_000
const INGEST_WINDOW_MS = 60_000
const MAX_INGEST_PER_MINUTE = 240

const textEncoder = new TextEncoder()

const analyticsAbuseGuard = new AbuseGuard({
  threshold: 60,
  blockDurationsMs: [60_000, 300_000, 3_600_000],
  strikeResetAfterCleanMs: 2 * 60 * 60 * 1000,
  maxTrackedClients: 2048,
})

const ingestBurstTracker = new Map<string, { windowStart: number; count: number }>()
const summaryCache = new Map<string, { expiresAt: number; payload: unknown }>()

function getAllowedOrigins(): string[] {
  const seen = new Set<string>()
  const combined: string[] = []
  const candidates = [
    ...parseAllowedOrigins(Deno.env.get('ALLOWED_GALLERY_ORIGINS'), DEFAULT_GALLERY_ORIGIN),
    ...parseAllowedOrigins(Deno.env.get('LIVE_GALLERY_URL'), DEFAULT_GALLERY_ORIGIN),
    ...parseAllowedOrigins(Deno.env.get('ALLOWED_PHOTOBOOTH_ORIGINS'), DEFAULT_ALLOWED_PHOTOBOOTH_ORIGIN),
  ]
  for (const origin of candidates) {
    if (!seen.has(origin)) {
      seen.add(origin)
      combined.push(origin)
    }
  }
  return combined
}

function corsHeadersFor(
  origin: string | null,
  allowedOrigins: readonly string[],
  allowLocalhost: boolean,
) {
  return {
    'Access-Control-Allow-Origin': isAllowedOrigin(origin, allowedOrigins, { allowLocalhost })
      ? origin!
      : allowedOrigins[0],
    'Access-Control-Allow-Headers': 'apikey, authorization, content-type, x-client-info, x-analytics-key',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    'Access-Control-Expose-Headers': 'Retry-After',
    'Vary': 'Origin',
    'X-Content-Type-Options': 'nosniff',
  }
}

function jsonResponse(
  body: unknown,
  status: number,
  corsHeaders: Record<string, string>,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...(extraHeaders ?? {}),
    },
  })
}

function checkIngestBurst(clientKey: string, now: number): boolean {
  if (ingestBurstTracker.size > 2048) {
    for (const [key, entry] of ingestBurstTracker) {
      if (now - entry.windowStart > INGEST_WINDOW_MS) {
        ingestBurstTracker.delete(key)
      }
    }
  }
  const existing = ingestBurstTracker.get(clientKey)
  if (!existing || now - existing.windowStart > INGEST_WINDOW_MS) {
    ingestBurstTracker.set(clientKey, { windowStart: now, count: 1 })
    return true
  }
  existing.count += 1
  return existing.count <= MAX_INGEST_PER_MINUTE
}

Deno.serve(async (request) => {
  const origin = request.headers.get('origin')
  const allowedOrigins = getAllowedOrigins()
  const allowLocalhost = isLocalhostEnabled(Deno.env.get('ALLOW_LOCALHOST_ORIGINS'))
  const corsHeaders = corsHeadersFor(origin, allowedOrigins, allowLocalhost)

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders })
  }

  if (request.method !== 'GET' && request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405, corsHeaders)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'Analytics server is not configured.' }, 500, corsHeaders)
  }

  const dbConfig: SupabaseRestConfig = { url: supabaseUrl, serviceRoleKey }
  const clientIp = extractClientIp(request.headers)
  const ipSalt = Deno.env.get('UPLOAD_IP_SALT') ?? serviceRoleKey
  const clientKey = await hmacSha256Hex(textEncoder.encode(ipSalt), `analytics:${clientIp}`)

  const guardStatus = analyticsAbuseGuard.check(clientKey)
  if (guardStatus.blocked) {
    return jsonResponse(
      { error: formatBlockMessage(guardStatus.retryAfterSeconds), retryAfter: guardStatus.retryAfterSeconds },
      429,
      corsHeaders,
      { 'Retry-After': String(guardStatus.retryAfterSeconds) },
    )
  }

  if (request.method === 'POST') {
    if (!origin || !isAllowedOrigin(origin, allowedOrigins, { allowLocalhost })) {
      const penalty = analyticsAbuseGuard.recordViolation(clientKey, ABUSE_POINTS.INVALID_PUBLISH_REQUEST)
      if (penalty.blocked) {
        return jsonResponse(
          { error: formatBlockMessage(penalty.retryAfterSeconds) },
          429,
          corsHeaders,
          { 'Retry-After': String(penalty.retryAfterSeconds) },
        )
      }
      return jsonResponse({ error: 'Origin not allowed.' }, 403, corsHeaders)
    }

    if (!checkIngestBurst(clientKey, Date.now())) {
      return jsonResponse({ error: 'Too many analytics events.' }, 429, corsHeaders, { 'Retry-After': '60' })
    }

    let rawText = ''
    try {
      rawText = await request.text()
    } catch {
      return jsonResponse({ error: 'Invalid request body.' }, 400, corsHeaders)
    }

    if (textEncoder.encode(rawText).byteLength > MAX_INGEST_BYTES) {
      analyticsAbuseGuard.recordViolation(clientKey, ABUSE_POINTS.INVALID_PUBLISH_REQUEST)
      return jsonResponse({ error: 'Payload too large.' }, 413, corsHeaders)
    }

    let parsedJson: unknown
    try {
      parsedJson = JSON.parse(rawText)
    } catch {
      analyticsAbuseGuard.recordViolation(clientKey, ABUSE_POINTS.INVALID_PUBLISH_REQUEST)
      return jsonResponse({ error: 'Invalid JSON.' }, 400, corsHeaders)
    }

    const validated = validateAnalyticsPayload(parsedJson)
    if (!validated.ok) {
      analyticsAbuseGuard.recordViolation(clientKey, ABUSE_POINTS.INVALID_PUBLISH_REQUEST)
      return jsonResponse({ error: validated.error }, 400, corsHeaders)
    }

    const insertResult = await postgrestInsert(dbConfig, 'photobooth_analytics_events', {
      ...validated.row,
    })
    if (insertResult.error) {
      console.error('Failed to insert analytics event:', insertResult.error.status, insertResult.error.message)
      return jsonResponse({ error: 'Could not record event.' }, 500, corsHeaders)
    }

    return jsonResponse({ ok: true }, 202, corsHeaders)
  }

  // GET: Dashboard summary
  const adminKey = Deno.env.get('ANALYTICS_ADMIN_KEY')?.trim() ?? ''
  if (adminKey) {
    const providedKey = request.headers.get('x-analytics-key')?.trim() ?? ''
    if (!providedKey || !constantTimeStringEqual(providedKey, adminKey)) {
      const penalty = analyticsAbuseGuard.recordViolation(clientKey, ABUSE_POINTS.INVALID_PUBLISH_REQUEST)
      if (penalty.blocked) {
        return jsonResponse(
          { error: formatBlockMessage(penalty.retryAfterSeconds), authRequired: true },
          429,
          corsHeaders,
          { 'Retry-After': String(penalty.retryAfterSeconds) },
        )
      }
      return jsonResponse(
        { error: 'Cần mã truy cập để xem bảng thống kê.', authRequired: true },
        401,
        corsHeaders,
      )
    }
  }

  const url = new URL(request.url)
  const { range, days } = parseAnalyticsRange(url.searchParams.get('range'))
  const bypassCache = url.searchParams.get('fresh') === '1'
  const now = Date.now()

  if (!bypassCache) {
    const cached = summaryCache.get(range)
    if (cached && cached.expiresAt > now) {
      return jsonResponse(cached.payload, 200, corsHeaders, {
        'Cache-Control': 'private, max-age=15',
      })
    }
  }

  const rpcResult = await postgrestRpc<Record<string, unknown>>(
    dbConfig,
    'get_event_analytics_summary',
    { p_days: days },
  )

  if (rpcResult.error || !rpcResult.data) {
    console.error('Failed to load analytics summary:', rpcResult.error?.status, rpcResult.error?.message)
    return jsonResponse({ error: 'Không thể tải số liệu thống kê lúc này.' }, 500, corsHeaders)
  }

  const payload = {
    range,
    authProtected: Boolean(adminKey),
    ...rpcResult.data,
  }
  summaryCache.set(range, { expiresAt: now + SUMMARY_CACHE_TTL_MS, payload })

  return jsonResponse(payload, 200, corsHeaders, {
    'Cache-Control': 'private, max-age=15',
  })
})
