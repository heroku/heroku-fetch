import {inspect} from 'node:util'
import {
  describe, expect, it, vi,
} from 'vitest'

import {
  logScrubbed, logScrubbedFor, scrubForLog,
} from './redact.js'

function makeLogger(enabled: boolean) {
  const logger = vi.fn() as unknown as {
    (formatter: string, ...args: unknown[]): void
    enabled: boolean
    mock: {calls: unknown[][]}
  }
  logger.enabled = enabled
  return logger
}

describe('scrubForLog', () => {
  it('redacts sensitive keys in a plain object but keeps benign ones', async () => {
    const result = await scrubForLog({
      note: 'ok',
      statusCode: 404,
      token: 'super-secret',
    }) as Record<string, unknown>

    expect(result.token).toBe('[REDACTED]')
    // `code` is deliberately not a field, so `statusCode` survives.
    expect(result.statusCode).toBe(404)
    expect(result.note).toBe('ok')
  })

  it('converts a Headers instance so its entries are scrubbed (not flattened to {})', async () => {
    const headers = new Headers({
      Authorization: 'Bearer super-secret-token',
      'X-Safe': 'ok',
    })

    const result = await scrubForLog(headers) as Record<string, unknown>

    expect(result.authorization).toBe('[REDACTED]')
    expect(result['x-safe']).toBe('ok')
    expect(JSON.stringify(result)).not.toContain('super-secret-token')
  })

  it('preserves an Error\'s message/stack (non-enumerable) and masks inline Bearer tokens', async () => {
    const error = new Error('request failed with Authorization: Bearer abc.def-123')

    const result = await scrubForLog(error) as Record<string, unknown>

    expect(result.name).toBe('Error')
    expect(typeof result.stack).toBe('string')
    expect(result.message).toContain('[REDACTED]')
    expect(JSON.stringify(result)).not.toContain('abc.def-123')
  })

  it('redacts credentials in an Error message, keeping the surrounding text', async () => {
    const error = new Error([
      'token HRKU-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      'db postgres://user:p4ssw0rd@db.example.com:5432/d',
      'Authorization: Digest username="u", response="abc123"',
      'Authorization: Bearer abc.def-123',
    ].join('\n'))

    const {message} = await scrubForLog(error) as {message: string}

    expect(message).toBe([
      'token [REDACTED]',
      'db postgres://[REDACTED]@db.example.com:5432/d',
      'Authorization: Digest [REDACTED]',
      'Authorization: Bearer [REDACTED]',
    ].join('\n'))
  })

  it('redacts a JWT, a Cookie header and a ?password= value in an Error message', async () => {
    const jwt = ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiIxMjM0NTY3ODkwIn0', 'c2lnbmF0dXJlMTIzNDU2'].join('.')
    const error = new Error(`jwt ${jwt}\nCookie: sid=abc123; theme=dark\nGET /x?password=hunter2&ok=1`)

    const {message} = await scrubForLog(error) as {message: string}

    expect(message).not.toContain(jwt)
    expect(message).not.toContain('abc123')
    expect(message).not.toContain('hunter2')
    expect(message).toContain('Cookie: [REDACTED]')
    expect(message).toContain('?password=[REDACTED]&ok=1')
  })

  it('redacts a config_vars key', async () => {
    const result = await scrubForLog({config_vars: {DATABASE_URL: 'postgres://u:p@h/d'}, name: 'app'}) as Record<string, unknown>

    expect(result.config_vars).toBe('[REDACTED]')
    expect(result.name).toBe('app')
  })

  it.each([
    'assertion',
    'x-assertion',
    'samlResponse',
    'SAMLResponse',
    'saml_assertion',
    'credential',
    'x-credential',
    'git_credentials',
    'nonce',
    'x-nonce',
    'otp',
    'x-otp',
    'second_factor',
    'secondfactor',
    'Heroku-Two-Factor-Code',
    'session',
    'x-session-id',
    'sessionId',
    'signature',
    'x-api-signature',
    'sso',
    'x-addon-sso',
    'auth',
    'x-auth',
    'x-access-key',
  ])('still redacts the key shape %s', async key => {
    const result = await scrubForLog({[key]: 'sensitive-value'}) as Record<string, unknown>

    expect(result[key]).toBe('[REDACTED]')
  })

  // These keys have the sensitive word before another word, which still makes
  // the name sensitive.
  it.each([
    'nonce_value',
    'otpSeed',
    'saml_body',
    'second_factor_hint',
    'session_data',
    'sso_provider',
  ])('redacts the key %s, which has a sensitive word before another', async key => {
    const result = await scrubForLog({[key]: 'sensitive-value'}) as Record<string, unknown>

    expect(result[key]).toBe('[REDACTED]')
  })

  // Names are matched by word, so a sensitive word inside another word, or
  // followed by a word that makes it something else, doesn't redact the value.
  it.each([
    'assertionId',
    'author',
    'authenticated',
    'cache_key',
    'credential_store',
    'credentials_file',
    'key',
    'sessionCount',
    'signature_version',
    'statusCode',
  ])('keeps the key %s', async key => {
    const result = await scrubForLog({[key]: 'value'}) as Record<string, unknown>

    expect(result[key]).toBe('value')
  })

  it('leaves benign values alone', async () => {
    const value = {
      id: '0b9f5a43-3c3e-4a8c-9a3b-1c2d3e4f5a6b',
      process: 'web.1',
      sha: 'a94a8fe5ccb19ba61c4c0873d391e987982fbbd3',
      timestamp: 1_700_000_000,
    }
    const error = new Error('usage max_tokens=100 at 1700000000 on web.1 for 0b9f5a43-3c3e-4a8c-9a3b-1c2d3e4f5a6b (a94a8fe5ccb19ba61c4c0873d391e987982fbbd3)')

    expect(await scrubForLog(value)).toEqual(value)
    expect((await scrubForLog(error) as {message: string}).message).toBe(error.message)
  })

  it('applies credential patterns to a top-level string', async () => {
    expect(await scrubForLog('Authorization: Bearer abc.def-123 ok')).toBe('Authorization: Bearer [REDACTED] ok')
    expect(await scrubForLog('plain text')).toBe('plain text')
  })

  it('redacts a PEM private key body in a nested string value', async () => {
    const result = await scrubForLog({
      detail: '-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASC\n-----END PRIVATE KEY-----',
    }) as {detail: string}

    expect(result.detail).toBe('-----BEGIN PRIVATE KEY-----[REDACTED]')
  })

  it('leaves prose that mentions Basic or Bearer alone', async () => {
    const message = 'Basic size dynos cannot scale; see the bearer of this note'

    const result = await scrubForLog({message}) as {message: string}

    expect(result.message).toBe(message)
  })

  it('redacts sensitive own-properties attached to an Error', async () => {
    const error = Object.assign(new Error('boom'), {
      detail: 'safe',
      token: 'leaked-token',
    })

    const result = await scrubForLog(error) as Record<string, unknown>

    expect(result.token).toBe('[REDACTED]')
    expect(result.detail).toBe('safe')
  })

  it('summarizes a nested Response rather than passing the live object through', async () => {
    const error = Object.assign(new Error('http error'), {
      response: new Response(null, {status: 404, statusText: 'Not Found'}),
    })

    const result = await scrubForLog(error) as {response: Record<string, unknown>}

    expect(result.response).toEqual({
      status: 404,
      statusText: 'Not Found',
      url: '',
    })
  })

  it('recursively scrubs a nested cause', async () => {
    const cause = Object.assign(new Error('inner'), {secret: 'nope'})
    const error = new Error('outer', {cause})

    const result = await scrubForLog(error) as {cause: Record<string, unknown>}

    expect(result.cause.name).toBe('Error')
    expect(result.cause.message).toBe('inner')
    expect(result.cause.secret).toBe('[REDACTED]')
  })

  it('redacts credentials in a nested Response URL (userinfo and sensitive query params)', async () => {
    const error = Object.assign(new Error('http error'), {
      response: {
        status: 302,
        statusText: 'Found',
        url: 'https://user:pass@example.com/sso?SAMLResponse=abc&nonce=xyz&page=2',
      },
    })

    const result = await scrubForLog(error) as {response: {url: string}}
    const url = new URL(result.response.url)

    // The URL credential pattern collapses the userinfo to one token, the same
    // form js-blanket uses for a URL in any other string.
    expect(result.response.url).toMatch(/^https:\/\/\[REDACTED]@example\.com\//)
    expect(url.password).toBe('')
    expect(url.searchParams.get('SAMLResponse')).toBe('[REDACTED]')
    expect(url.searchParams.get('nonce')).toBe('[REDACTED]')
    // Benign params are preserved.
    expect(url.searchParams.get('page')).toBe('2')
    expect(result.response.url).not.toContain('pass')
    expect(result.response.url).not.toContain('abc')
  })

  it('shows only the origin of URLs in an error, its message, and its cause, for origin logging', async () => {
    const url = 'https://logplex.example.com/sessions/session-secret?srv=1'
    const cause = Object.assign(new Error(`Request failed: GET ${url}`), {request: {method: 'GET', url}})
    const error = Object.assign(new Error(`Request failed: GET ${url}`, {cause}), {
      request: {method: 'GET', url},
      response: {status: 500, statusText: 'Server Error', url},
    })

    const result = await scrubForLog(error, 'origin')

    expect(JSON.stringify(result)).not.toContain('session-secret')
    expect(result).toMatchObject({
      cause: {message: 'Request failed: GET https://logplex.example.com/[REDACTED]'},
      message: 'Request failed: GET https://logplex.example.com/[REDACTED]',
      request: {url: 'https://logplex.example.com/[REDACTED]'},
      response: {url: 'https://logplex.example.com/[REDACTED]'},
    })
  })

  it('keeps the path of URLs in an error by default', async () => {
    const url = 'https://api.heroku.com/apps/my-app?token=abc'
    const error = Object.assign(new Error(`Request failed: GET ${url}`), {request: {method: 'GET', url}})

    const result = await scrubForLog(error)

    expect(result).toMatchObject({
      message: 'Request failed: GET https://api.heroku.com/apps/my-app?token=[REDACTED]',
      request: {url: 'https://api.heroku.com/apps/my-app?token=[REDACTED]'},
    })
  })

  it('redacts headers whose names suggest a credential, keeping the rest', async () => {
    const headers = new Headers({
      Accept: 'application/json',
      'Request-Id': 'abc',
      'X-Access-Key': 'k',
      'X-Api-Signature': 's',
      'X-Auth': 'a',
      'X-Credential': 'c',
      'X-Saml-Assertion': 'sa',
      'X-Session-Id': 'si',
    })

    const result = await scrubForLog(headers) as Record<string, string>

    expect(result).toEqual({
      accept: 'application/json',
      'request-id': 'abc',
      'x-access-key': '[REDACTED]',
      'x-api-signature': '[REDACTED]',
      'x-auth': '[REDACTED]',
      'x-credential': '[REDACTED]',
      'x-saml-assertion': '[REDACTED]',
      'x-session-id': '[REDACTED]',
    })
  })

  it('keeps an error\'s statusCode', async () => {
    const error = Object.assign(new Error('failed'), {statusCode: 404})

    expect(await scrubForLog(error)).toMatchObject({statusCode: 404})
  })

  it('stops a long cause chain at the depth cap with a marker', async () => {
    let error: Error & {cause?: unknown} = new Error('error 12')
    for (let index = 11; index > 0; index--) error = new Error(`error ${index}`, {cause: error})

    const result = await scrubForLog(error) as Record<string, unknown>

    let node = result
    for (let hop = 1; hop <= 8; hop++) {
      expect(node.message).toBe(`error ${hop}`)
      node = node.cause as Record<string, unknown>
    }

    expect(node.message).toBe('error 9')
    expect(node.cause).toBe('[MAX_DEPTH_EXCEEDED]')
  })

  it('marks a cyclic cause chain without crashing', async () => {
    const a = new Error('a') as Error & {cause?: unknown}
    const b = new Error('b') as Error & {cause?: unknown}
    a.cause = b
    b.cause = a

    const result = await scrubForLog(a) as Record<string, unknown>

    // Walk the scrubbed cause chain; it must end at the marker rather than
    // recurse forever.
    let node: Record<string, unknown> | undefined = result
    let hops = 0
    while (node && typeof node.cause === 'object') {
      node = node.cause as Record<string, unknown>
      hops++
      expect(hops).toBeLessThan(50)
    }

    expect(node?.message).toBe('b')
    expect(node?.cause).toBe('[Circular Reference]')
  })

  it('passes primitives through untouched', async () => {
    expect(await scrubForLog('hello')).toBe('hello')
    expect(await scrubForLog(42)).toBe(42)
    expect(await scrubForLog(null)).toBeNull()
    expect(await scrubForLog()).toBeUndefined()
  })

  it('fails closed to "[unscrubbable]" when scrubbing throws', async () => {
    const {proxy, revoke} = Proxy.revocable({secret: 'x'}, {})
    revoke()

    expect(await scrubForLog(proxy)).toBe('[unscrubbable]')
  })

  it('leaves out a property whose getter throws', async () => {
    const hostile = {
      ok: 1,
      get secret() {
        throw new Error('cannot read')
      },
    }

    expect(await scrubForLog(hostile)).toEqual({ok: 1})
  })

  it('returns ordinary objects, so %O output has no "[Object: null prototype]" label', async () => {
    const cause = new Error('inner')
    const error = Object.assign(new Error('outer', {cause}), {body: {items: [{id: 1}], nested: {token: 'x'}}})

    const results = await Promise.all([
      scrubForLog(new Headers({Accept: 'application/json', Authorization: 'Bearer super-secret-token'})),
      scrubForLog({list: [{a: 1}], nested: {deeper: {b: 2}}}),
      scrubForLog(error),
    ])

    for (const result of results) {
      expect(Object.getPrototypeOf(result)).toBe(Object.prototype)
      expect(inspect(result, {depth: null})).not.toContain('null prototype')
    }

    const scrubbedError = results[2] as {body: {items: unknown[]; nested: unknown}; cause: unknown}
    expect(Object.getPrototypeOf(scrubbedError.cause)).toBe(Object.prototype)
    expect(Object.getPrototypeOf(scrubbedError.body.nested)).toBe(Object.prototype)
    expect(Array.isArray(scrubbedError.body.items)).toBe(true)
    expect(Object.getPrototypeOf(scrubbedError.body.items[0])).toBe(Object.prototype)
  })

  it('keeps a "__proto__" key an own property instead of setting the prototype', async () => {
    const hostile = JSON.parse('{"__proto__": {"polluted": true}, "ok": 1}') as unknown

    const result = await scrubForLog(hostile) as Record<string, unknown>

    expect(Object.getPrototypeOf(result)).toBe(Object.prototype)
    expect(Object.hasOwn(result, '__proto__')).toBe(true)
    expect((result as {polluted?: unknown}).polluted).toBeUndefined()
    expect(({} as {polluted?: unknown}).polluted).toBeUndefined()
    expect(result.ok).toBe(1)
  })
})

describe('logScrubbed', () => {
  it('does not invoke the logger (or scrub) when the namespace is disabled', async () => {
    const logger = makeLogger(false)

    await logScrubbed(logger, 'secret: %O', {token: 'super-secret'})

    expect(logger.mock.calls).toHaveLength(0)
  })

  it('emits scrubbed values through the logger when enabled', async () => {
    const logger = makeLogger(true)

    await logScrubbed(logger, 'headers: %O', {safe: 'ok', token: 'super-secret'})

    expect(logger.mock.calls).toHaveLength(1)
    const [format, payload] = logger.mock.calls[0] as [string, Record<string, unknown>]
    expect(format).toBe('headers: %O')
    expect(payload.token).toBe('[REDACTED]')
    expect(payload.safe).toBe('ok')
  })

  it('scrubs each positional value independently', async () => {
    const logger = makeLogger(true)

    await logScrubbed(logger, '%d %O', 500, {secret: 'x'})

    const [, status, payload] = logger.mock.calls[0] as [string, number, Record<string, unknown>]
    expect(status).toBe(500)
    expect(payload.secret).toBe('[REDACTED]')
  })
})

describe('logScrubbedFor', () => {
  it('shows URLs in logged errors in the given form', async () => {
    const logger = makeLogger(true)
    const url = 'https://logplex.example.com/sessions/session-secret'
    const error = Object.assign(new Error('failed'), {request: {method: 'GET', url}})

    await logScrubbedFor('origin', logger, 'error: %O', error)

    expect(logger).toHaveBeenCalledWith('error: %O', expect.objectContaining({
      request: {method: 'GET', url: 'https://logplex.example.com/[REDACTED]'},
    }))
  })
})

describe('URLs in a logged string', () => {
  it('redacts userinfo and sensitive query values, keeping the rest readable', async () => {
    expect(await scrubForLog('https://user:pass@logs.heroku.com/sessions/abc?srv=1&token=s3cret&page=2'))
      .toBe('https://[REDACTED]@logs.heroku.com/sessions/abc?srv=1&token=[REDACTED]&page=2')
  })

  it('leaves a URL without credentials unchanged', async () => {
    expect(await scrubForLog('https://api.heroku.com/apps?page=2')).toBe('https://api.heroku.com/apps?page=2')
  })

  it('redacts sensitive query values in a relative URL', async () => {
    expect(await scrubForLog('/apps?token=x&page=2')).toBe('/apps?token=[REDACTED]&page=2')
  })

  it('keeps only the origin for origin logging', async () => {
    expect(await scrubForLog('GET https://logplex.heroku.com/sessions/01234567-89ab?srv=1325419200 failed', 'origin'))
      .toBe('GET https://logplex.heroku.com/[REDACTED] failed')
  })

  it('keeps a URL with no path, and redacts userinfo, for origin logging', async () => {
    expect(await scrubForLog('https://logplex.heroku.com and https://logplex.heroku.com/', 'origin'))
      .toBe('https://logplex.heroku.com and https://logplex.heroku.com/')
    expect(await scrubForLog('https://user:pass@logplex.heroku.com/sessions/abc', 'origin'))
      .toBe('https://[REDACTED]@logplex.heroku.com/[REDACTED]')
  })

  it('keeps file URLs in a stack for origin logging', async () => {
    const stack = 'Error: x\n    at run (file:///app/node_modules/ky/distribution/index.js:12:3)'

    expect(await scrubForLog(stack, 'origin')).toBe(stack)
  })
})
