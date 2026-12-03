import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { ABUSE_POINTS, formatBlockMessage } from '../_shared/abuse-guard.ts'
import { isAllowedOrigin } from '../_shared/r2.ts'
import { handleJsonPublish, handleMultipartPublish } from './handlers.ts'
import {
  corsHeadersFor,
  ctxBlockedResponse,
  ctxRejectAndPenalize,
  getAllowLocalhost,
  getAllowedOrigins,
  hashClient,
  jsonResponse,
  publishAbuseGuard,
  resolveGalleryBaseUrl,
  type PublishContext,
} from './http.ts'
import { normalizeMimeType } from './validation.ts'

let warnedMissingSigningSecret = false

Deno.serve(async (request: Request) => {
  const startedAt = performance.now()
  const origin = request.headers.get('origin')
  const allowedOrigins = getAllowedOrigins()
  const allowLocalhost = getAllowLocalhost()

  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeadersFor(origin, allowedOrigins, allowLocalhost) })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'Máy chủ album chưa được cấu hình.' }, 500, origin, allowedOrigins, undefined, allowLocalhost)
  }

  const dedicatedSigningSecret = Deno.env.get('ALBUM_SIGNING_SECRET')?.trim()
  if (!dedicatedSigningSecret && !warnedMissingSigningSecret) {
    warnedMissingSigningSecret = true
    console.warn('ALBUM_SIGNING_SECRET is not set; falling back to SUPABASE_SERVICE_ROLE_KEY for HMAC signing.')
  }

  const signingSecret = dedicatedSigningSecret || serviceRoleKey
  const clientHash = await hashClient(request, signingSecret)

  const blockState = publishAbuseGuard.check(clientHash)
  if (blockState.blocked) {
    return jsonResponse(
      { error: formatBlockMessage(blockState.retryAfterSeconds) },
      429,
      origin,
      allowedOrigins,
      {
        'Retry-After': String(blockState.retryAfterSeconds),
        'Server-Timing': `abuse;desc="blocked", db;dur=0.0, total;dur=${(performance.now() - startedAt).toFixed(1)}`,
      },
      allowLocalhost,
    )
  }

  const ctx: PublishContext = {
    startedAt,
    origin,
    allowedOrigins,
    allowLocalhost,
    galleryBaseUrl: resolveGalleryBaseUrl(),
    dbConfig: { url: supabaseUrl, serviceRoleKey },
    signingSecret,
    clientHash,
  }

  if (request.method !== 'POST') {
    return ctxRejectAndPenalize(ctx, 'Phương thức không được hỗ trợ.', 405, ABUSE_POINTS.INVALID_PUBLISH_REQUEST)
  }
  if (
    !isAllowedOrigin(origin, allowedOrigins, { allowLocalhost })
    || request.headers.get('x-photobooth-client') !== 'web-v1'
  ) {
    return ctxRejectAndPenalize(ctx, 'Nguồn tải lên không được phép.', 403, ABUSE_POINTS.INVALID_PUBLISH_REQUEST)
  }

  const baseContentType = normalizeMimeType(request.headers.get('content-type') || '')
  if (baseContentType === 'application/json') {
    return handleJsonPublish(request, ctx)
  }
  if (baseContentType === 'multipart/form-data') {
    return handleMultipartPublish(request, ctx)
  }

  const penalty = publishAbuseGuard.recordViolation(clientHash, ABUSE_POINTS.INVALID_PUBLISH_REQUEST)
  if (penalty.blocked) {
    return ctxBlockedResponse(ctx, penalty.retryAfterSeconds)
  }
  return jsonResponse({ error: 'Định dạng dữ liệu tải lên không được hỗ trợ.' }, 415, origin, allowedOrigins, undefined, allowLocalhost)
})
