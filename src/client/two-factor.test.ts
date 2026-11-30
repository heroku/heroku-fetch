import {createServer, type Server} from 'node:http'
import {type AddressInfo} from 'node:net'
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest'

import type {ResponseMetadata} from '../types.js'

import {TwoFactorRequiredError} from '../errors.js'
import {HerokuApiClient} from './index.js'

// The default 2FA handler on Node prompts in the terminal through cli-util.
const {terminalPrompt} = vi.hoisted(() => ({terminalPrompt: vi.fn()}))
vi.mock('@heroku/heroku-cli-util/hux', () => ({prompt: terminalPrompt}))

describe('two-factor retry (end-to-end)', () => {
  // A 2FA challenge (403 with a `two_factor` id) is retried with the prompted
  // code via ky's forced retry (`ky.retry`). The retry goes back through this
  // same client — reusing its proxy-aware fetch and the request's headers
  // (auth, Accept, Request-Id) — and its response flows through the
  // success-path hooks exactly once.
  let server: Server
  let baseUrl: string
  let requests: {body: string; requestId: string | undefined; twoFactorCode: string | undefined}[]

  beforeEach(async () => {
    requests = []
    server = createServer((request, response) => {
      const twoFactorCode = request.headers['heroku-two-factor-code'] as string | undefined
      const requestId = request.headers['request-id'] as string | undefined
      const chunks: Buffer[] = []
      request.on('data', chunk => chunks.push(chunk as Buffer))
      request.on('end', () => {
        const body = Buffer.concat(chunks).toString()
        requests.push({body, requestId, twoFactorCode})

        // Only the expected code is accepted; anything else (including no code)
        // is answered with a fresh 2FA challenge.
        if (twoFactorCode !== '123456') {
          response.writeHead(403, {'Content-Type': 'application/json'})
          response.end(JSON.stringify({id: 'two_factor', message: 'Two-factor code required.'}))
          return
        }

        response.writeHead(200, {'Content-Type': 'application/json', 'Request-Id': requestId ?? ''})
        response.end(JSON.stringify({ok: true}))
      })
    })
    await new Promise<void>(resolve => {
      server.listen(0, '127.0.0.1', resolve)
    })
    const {port} = server.address() as AddressInfo
    baseUrl = `http://127.0.0.1:${port}`
  })

  afterEach(async () => {
    await new Promise<void>(resolve => {
      server.close(() => resolve())
    })
  })

  it('prompts for a code and retries through the client pipeline', async () => {
    const seen: ResponseMetadata[] = []
    const client = new HerokuApiClient({
      baseUrl,
      onResponseMetadata: metadata => seen.push(metadata),
      service: 'custom',
      token: 'test',
      twoFactor: {onChallenge: () => '123456'},
    })

    const response = await client.get('/account')

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ok: true})
    // Two hits: the challenge, then the retry carrying the 2FA code.
    expect(requests).toHaveLength(2)
    expect(requests[0].twoFactorCode).toBeUndefined()
    expect(requests[1].twoFactorCode).toBe('123456')
    // The forced retry reuses the original request's headers, so it carries
    // the same Request-Id (ky doesn't re-run beforeRequest on a retry).
    expect(requests[1].requestId).toBeTruthy()
    expect(requests[1].requestId).toBe(requests[0].requestId)
    // Success-path metadata fired exactly once (for the retried 200): the
    // challenge response short-circuits the chain at the 2FA hook (it returns
    // ky.retry), so error/metadata only run on the retried response.
    expect(seen).toHaveLength(1)
    expect(seen[0].status).toBe(200)
  })

  it('retries a POST with its JSON body intact', async () => {
    // A forced retry of a non-idempotent method must re-send the original
    // body: ky hands the hook a retry clone whose body is still unread, so
    // the POST payload survives the challenge → retry round-trip.
    const client = new HerokuApiClient({
      baseUrl,
      service: 'custom',
      token: 'test',
      twoFactor: {onChallenge: () => '123456'},
    })

    const response = await client.post('/account', {name: 'example'})

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ok: true})
    expect(requests).toHaveLength(2)
    expect(requests[1].twoFactorCode).toBe('123456')
    // The retry carried the same JSON body as the original challenge attempt.
    expect(JSON.parse(requests[0].body)).toEqual({name: 'example'})
    expect(JSON.parse(requests[1].body)).toEqual({name: 'example'})
  })

  it('does not loop when the server rejects the submitted code', async () => {
    // The server never accepts the code, so every attempt is a 2FA challenge.
    // The retry carries `Heroku-Two-Factor-Code`, which is the loop guard: a
    // second challenge is thrown as TwoFactorRequiredError rather than
    // retried again.
    const client = new HerokuApiClient({
      baseUrl,
      service: 'custom',
      token: 'test',
      twoFactor: {onChallenge: () => 'wrong'},
    })

    await expect(client.get('/account')).rejects.toBeInstanceOf(TwoFactorRequiredError)
    // Exactly one retry: the original challenge plus the (still-rejected) retry.
    expect(requests).toHaveLength(2)
    expect(requests[1].twoFactorCode).toBe('wrong')
  })

  describe('with no twoFactor option', () => {
    beforeEach(() => {
      terminalPrompt.mockReset()
      terminalPrompt.mockResolvedValue('123456')
    })

    it('prompts in the terminal for a named service and replays with the code', async () => {
      const client = new HerokuApiClient({baseUrl, token: 'test'})

      const response = await client.get('/account')

      expect(response.status).toBe(200)
      expect(terminalPrompt).toHaveBeenCalledExactlyOnceWith('Enter your 2FA code', {type: 'password'})
      expect(requests).toHaveLength(2)
      expect(requests[1].twoFactorCode).toBe('123456')
    })

    it('does not answer a challenge for a custom client', async () => {
      const client = new HerokuApiClient({baseUrl, service: 'custom', token: 'test'})

      await expect(client.get('/account')).rejects.toBeInstanceOf(TwoFactorRequiredError)
      expect(terminalPrompt).not.toHaveBeenCalled()
      expect(requests).toHaveLength(1)
    })
  })
})
