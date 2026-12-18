import {createServer, type Server} from 'node:http'
import {type AddressInfo} from 'node:net'
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest'

import * as debugLoggers from '../debug-loggers.js'
import {HerokuApiClient} from './index.js'

describe('request logging (heroku:fetch:request)', () => {
  // Answers 412 (a 2FA challenge) until a request carries a code, so tests can
  // drive the 2FA replay.
  let server: Server
  let baseUrl: string
  let debugRequestSpy: ReturnType<typeof vi.spyOn>

  beforeEach(async () => {
    debugRequestSpy = vi.spyOn(debugLoggers, 'debugRequest').mockImplementation(() => true)
    Object.assign(debugRequestSpy, {enabled: true})

    // Under /fail, answers 500 with a body naming a log session URL.
    server = createServer((request, response) => {
      if (request.url?.startsWith('/fail')) {
        response.writeHead(500, {'Content-Type': 'application/json'})
        response.end(JSON.stringify({id: 'internal', message: `see ${baseUrl}/sessions/body-secret`}))
        return
      }

      const status = request.headers['heroku-two-factor-code'] ? 200 : 412
      response.writeHead(status, {'Content-Type': 'application/json'})
      response.end(status === 200 ? '{}' : '{"id":"two_factor","message":"2FA required"}')
    })
    await new Promise<void>(resolve => {
      server.listen(0, '127.0.0.1', resolve)
    })
    const {port} = server.address() as AddressInfo
    baseUrl = `http://127.0.0.1:${port}`
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    await new Promise<void>(resolve => {
      server.close(() => resolve())
    })
  })

  const loggedHeaders = () => debugRequestSpy.mock.calls
    .filter(([format]) => format === 'Headers: %O')
    .map(([, headers]) => headers as Record<string, string>)

  it('logs the request as sent, including Request-Id and headers set by consumer hooks', async () => {
    const client = new HerokuApiClient({
      baseUrl,
      hooks: {beforeRequest: [({request}) => request.headers.set('X-Trace', 'trace-1')]},
      token: 'secret-token',
      twoFactor: {onChallenge: () => '123456'},
    })

    await client.get('/apps')

    const [first] = loggedHeaders()
    expect(first['x-trace']).toBe('trace-1')
    expect(first['request-id']).toBeTruthy()
    expect(first.authorization).toBe('[REDACTED]')
  })

  it('logs the 2FA replay with its code redacted', async () => {
    const client = new HerokuApiClient({baseUrl, token: 'secret-token', twoFactor: {onChallenge: () => '123456'}})

    await client.get('/apps')

    const logged = loggedHeaders()
    expect(logged).toHaveLength(2)
    expect(logged[0]['heroku-two-factor-code']).toBeUndefined()
    expect(logged[1]['heroku-two-factor-code']).toBe('[REDACTED]')
    expect(JSON.stringify(logged)).not.toContain('123456')
    expect(JSON.stringify(logged)).not.toContain('secret-token')
  })

  it('logs only the origin for a custom client, whose path can be a credential', async () => {
    const debugResponseSpy = vi.spyOn(debugLoggers, 'debugResponse').mockImplementation(() => true)
    Object.assign(debugResponseSpy, {enabled: true})
    const client = new HerokuApiClient({baseUrl, service: 'custom', twoFactor: {onChallenge: () => '123456'}})

    await client.stream('/sessions/session-secret?srv=1')

    const urls = [...debugRequestSpy.mock.calls, ...debugResponseSpy.mock.calls]
      .filter(([format]) => String(format).startsWith('%s %s'))
      .map(call => call[2])
    expect(urls.length).toBeGreaterThan(0)
    for (const url of urls) expect(url).toBe(`${baseUrl}/[REDACTED]`)
  })

  it('logs only the origin of a custom client\'s base URL at setup', async () => {
    const debugAuthSpy = vi.spyOn(debugLoggers, 'debugAuth').mockImplementation(() => true)
    Object.assign(debugAuthSpy, {enabled: true})

    new HerokuApiClient({baseUrl: `${baseUrl}/sessions/session-secret`, service: 'custom'})

    // The line is written once the scrubber has loaded, after the constructor returns.
    await vi.waitFor(() => {
      expect(debugAuthSpy).toHaveBeenCalledWith(expect.stringContaining('baseUrl'), 'custom', `${baseUrl}/[REDACTED]`)
    })
  })

  it('shows only the origin of URLs in a custom client\'s headers and error body', async () => {
    const debugErrorSpy = vi.spyOn(debugLoggers, 'debugError').mockImplementation(() => true)
    Object.assign(debugErrorSpy, {enabled: true})
    const client = new HerokuApiClient({
      baseUrl,
      hooks: {beforeRequest: [({request}) => request.headers.set('X-Callback', `${baseUrl}/sessions/header-secret`)]},
      service: 'custom',
    })

    await expect(client.get('/fail')).rejects.toThrow()

    expect(loggedHeaders()[0]['x-callback']).toBe(`${baseUrl}/[REDACTED]`)
    expect(debugErrorSpy).toHaveBeenCalledWith('Error response: %d %O', 500, {id: 'internal', message: `see ${baseUrl}/[REDACTED]`})
    const logged = JSON.stringify([...debugRequestSpy.mock.calls, ...debugErrorSpy.mock.calls])
    expect(logged).not.toContain('header-secret')
    expect(logged).not.toContain('body-secret')
  })

  it('writes the setup line before the first request\'s', async () => {
    const lines: string[] = []
    const debugAuthSpy = vi.spyOn(debugLoggers, 'debugAuth').mockImplementation((format: string) => {
      lines.push(`auth: ${format}`)
    })
    Object.assign(debugAuthSpy, {enabled: true})
    debugRequestSpy.mockImplementation((format: string) => {
      lines.push(`request: ${format}`)
    })
    const client = new HerokuApiClient({baseUrl, token: 'secret-token', twoFactor: {onChallenge: () => '123456'}})

    await client.get('/apps')

    expect(lines[0]).toMatch(/^auth: Initializing client/)
    expect(lines).toContain('request: %s %s')
  })

  it('still sends requests when the setup line fails to log', async () => {
    const debugAuthSpy = vi.spyOn(debugLoggers, 'debugAuth').mockImplementation((format: string) => {
      if (format.startsWith('Initializing')) throw new Error('stderr closed')
    })
    Object.assign(debugAuthSpy, {enabled: true})
    const client = new HerokuApiClient({baseUrl, token: 'secret-token', twoFactor: {onChallenge: () => '123456'}})

    const response = await client.get('/apps')

    expect(response.status).toBe(200)
  })

  it('keeps the path of a named service\'s base URL at setup', async () => {
    const debugAuthSpy = vi.spyOn(debugLoggers, 'debugAuth').mockImplementation(() => true)
    Object.assign(debugAuthSpy, {enabled: true})

    new HerokuApiClient({baseUrl: `${baseUrl}/v1`, token: 'secret-token'})

    await vi.waitFor(() => {
      expect(debugAuthSpy).toHaveBeenCalledWith(expect.stringContaining('baseUrl'), 'platform', `${baseUrl}/v1`)
    })
  })

  it('keeps the path for a named service', async () => {
    const client = new HerokuApiClient({baseUrl, token: 'secret-token', twoFactor: {onChallenge: () => '123456'}})

    await client.get('/apps/my-app')

    expect(debugRequestSpy).toHaveBeenCalledWith('%s %s', 'GET', `${baseUrl}/apps/my-app`)
  })
})

describe('request logging with DEBUG off', () => {
  const SCRUBBER = '@heroku/js-blanket/core/scrubber'
  let server: Server
  let baseUrl: string

  beforeEach(async () => {
    server = createServer((request, response) => {
      response.writeHead(request.url === '/fail' ? 500 : 200, {'Content-Type': 'application/json'})
      response.end('{"id":"internal","message":"failed"}')
    })
    await new Promise<void>(resolve => {
      server.listen(0, '127.0.0.1', resolve)
    })
    const {port} = server.address() as AddressInfo
    baseUrl = `http://127.0.0.1:${port}`
  })

  afterEach(async () => {
    vi.doUnmock(SCRUBBER)
    vi.resetModules()
    await new Promise<void>(resolve => {
      server.close(() => resolve())
    })
  })

  it('logs nothing and doesn\'t load js-blanket', async () => {
    vi.resetModules()
    const loaded = vi.fn()
    vi.doMock(SCRUBBER, async importOriginal => {
      loaded()
      return importOriginal()
    })
    const loggers = await import('../debug-loggers.js')
    const all = [loggers.debugAuth, loggers.debugError, loggers.debugRequest, loggers.debugResponse]
    for (const logger of all) logger.enabled = false
    // A debug logger writes through its own `log` when one is set.
    const logged = all.map(logger => {
      logger.log = vi.fn()
      return logger.log
    })
    const {HerokuApiClient: FreshClient} = await import('./index.js')
    const client = new FreshClient({baseUrl, service: 'custom'})

    await client.get('/apps')
    await expect(client.get('/fail')).rejects.toThrow()

    expect(loaded).not.toHaveBeenCalled()
    for (const log of logged) expect(log).not.toHaveBeenCalled()
  })
})
