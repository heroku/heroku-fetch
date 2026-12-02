import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest'

import {HerokuApiClient} from './index.js'
import {resolveServiceBaseUrl, SERVICE_CONFIGS} from './service-configurations.js'

describe('environment service host configuration', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it.each([
    ['data', 'HEROKU_DATA_HOST'],
    ['data', 'HEROKU_POSTGRESQL_HOST'],
    ['metrics', 'HEROKU_METRICS_HOST'],
    ['notifications', 'HEROKU_NOTIFICATIONS_HOST'],
    ['particleboard', 'HEROKU_PARTICLEBOARD_URL'],
    ['platform', 'HEROKU_PLATFORM_HOST'],
    ['platform', 'HEROKU_API_URL'],
    ['repositories', 'HEROKU_REPOSITORIES_HOST'],
  ] as const)('rejects untrusted hosts and names %s variable (%s)', (service, variable) => {
    vi.stubEnv(variable, 'https://attacker.example')
    if (variable === 'HEROKU_POSTGRESQL_HOST') vi.stubEnv('HEROKU_DATA_HOST', '')
    if (variable === 'HEROKU_API_URL') vi.stubEnv('HEROKU_PLATFORM_HOST', '')

    const error = (() => {
      try {
        return SERVICE_CONFIGS[service].baseUrl
      } catch (error_) {
        return error_
      }
    })()

    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toContain(variable)
    expect((error as Error).message).not.toContain('attacker.example')
  })

  it.each([
    'https://attacker.example',
    'https://not-heroku.com',
    'https://heroku.com.attacker.example',
    'https://shogun-staging.herokuapp.com',
    'https://api.data.heroku.com.',
  ])('rejects unapproved data host %s', value => {
    vi.stubEnv('HEROKU_DATA_HOST', value)

    expect(() => SERVICE_CONFIGS.data.baseUrl)
      .toThrow('HEROKU_DATA_HOST must use a heroku.com, herokai.com, herokuspace.com, or herokudev.com host')
  })

  it.each([
    'https://user:secret@api.data.heroku.com',
    String.raw`https://evil.example\@api.data.heroku.com`,
    String.raw`https://api.data.heroku.com\@evil.example`,
    'https://api.data.heroku.com/postgres',
    'https://api.data.heroku.com?debug=1',
    'https://api.data.heroku.com?',
    'https://api.data.heroku.com#fragment',
    'https://api.data.heroku.com#',
    'ftp://api.data.heroku.com',
    'ftp://localhost',
  ])('rejects non-origin data URL %s', value => {
    vi.stubEnv('HEROKU_DATA_HOST', value)

    expect(() => SERVICE_CONFIGS.data.baseUrl).toThrow()
  })

  it('normalizes approved URLs and trims values', () => {
    vi.stubEnv('HEROKU_DATA_HOST', '  HTTPS://API.DATA.HEROKU.COM:443/\n')

    expect(SERVICE_CONFIGS.data.baseUrl).toBe('https://api.data.heroku.com')
  })

  it('skips a blank primary data host and falls back to the PostgreSQL host', () => {
    vi.stubEnv('HEROKU_DATA_HOST', ' ')
    vi.stubEnv('HEROKU_POSTGRESQL_HOST', 'postgres-api.heroku.com')

    expect(SERVICE_CONFIGS.data.baseUrl).toBe('https://postgres-api.heroku.com')
  })

  it('permits HTTP only for configured loopback hosts', () => {
    vi.stubEnv('HEROKU_DATA_HOST', 'http://localhost:5000')

    expect(SERVICE_CONFIGS.data.baseUrl).toBe('http://localhost:5000')
  })

  it('rejects insecure remote hosts without falling through to the next variable', () => {
    vi.stubEnv('HEROKU_DATA_HOST', 'http://api.data.heroku.com')
    vi.stubEnv('HEROKU_POSTGRESQL_HOST', 'postgres-api.heroku.com')

    expect(() => SERVICE_CONFIGS.data.baseUrl)
      .toThrow('HEROKU_DATA_HOST must use https:// unless it points at localhost')
  })

  it('does not inspect environment hosts when explicit baseUrl is supplied', () => {
    vi.stubEnv('HEROKU_DATA_HOST', 'https://attacker.example')

    expect(() => new HerokuApiClient({
      baseUrl: 'https://custom.example.com',
      service: 'data',
      token: 'test-token',
    })).not.toThrow()
  })
})

describe('SERVICE_CONFIGS', () => {
  describe('platform config', () => {
    beforeEach(() => {
      vi.stubEnv('HEROKU_PLATFORM_HOST', '')
      vi.stubEnv('HEROKU_API_URL', '')
      vi.stubEnv('HEROKU_HOST', '')
    })

    afterEach(() => {
      // Restore `process` first: restoring env needs `process.env`.
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
    })

    it('defaults to the public Platform API', () => {
      expect(SERVICE_CONFIGS.platform).toEqual({
        baseUrl: 'https://api.heroku.com',
        defaultAccept: 'application/vnd.heroku+json; version=3',
      })
    })

    it('uses HEROKU_PLATFORM_HOST as given', () => {
      vi.stubEnv('HEROKU_PLATFORM_HOST', 'http://localhost:5001')

      expect(SERVICE_CONFIGS.platform.baseUrl).toBe('http://localhost:5001')
    })

    it('gives a bare HEROKU_PLATFORM_HOST hostname https://', () => {
      vi.stubEnv('HEROKU_PLATFORM_HOST', 'api.staging.herokudev.com')

      expect(SERVICE_CONFIGS.platform.baseUrl).toBe('https://api.staging.herokudev.com')
    })

    it('uses HEROKU_API_URL when HEROKU_PLATFORM_HOST is unset', () => {
      vi.stubEnv('HEROKU_API_URL', 'https://api.staging.herokudev.com/')

      expect(SERVICE_CONFIGS.platform.baseUrl).toBe('https://api.staging.herokudev.com')
    })

    it('prefers HEROKU_PLATFORM_HOST over HEROKU_API_URL', () => {
      vi.stubEnv('HEROKU_PLATFORM_HOST', 'api.one.herokudev.com')
      vi.stubEnv('HEROKU_API_URL', 'https://api.two.herokudev.com')

      expect(SERVICE_CONFIGS.platform.baseUrl).toBe('https://api.one.herokudev.com')
    })

    it('rejects an HEROKU_API_URL with a path rather than dropping it', () => {
      vi.stubEnv('HEROKU_API_URL', 'https://api.heroku.com/v3')

      expect(() => SERVICE_CONFIGS.platform.baseUrl).toThrow(/HEROKU_API_URL must not include a path/)
    })

    it.each([
      ['staging.herokudev.com', 'https://api.staging.herokudev.com'],
      ['heroku.com', 'https://api.heroku.com'],
      ['https://api.staging.herokudev.com', 'https://api.staging.herokudev.com'],
      ['http://localhost:5001', 'http://localhost:5001'],
      ['localhost:5001', 'https://localhost:5001'],
      ['127.0.0.1', 'https://127.0.0.1'],
      ['[::1]:5001', 'https://[::1]:5001'],
      ['https://api.staging.herokudev.com/', 'https://api.staging.herokudev.com'],
    ])('reads HEROKU_HOST %s as %s', (value, expected) => {
      vi.stubEnv('HEROKU_HOST', value)

      expect(SERVICE_CONFIGS.platform.baseUrl).toBe(expected)
    })

    it('prefers HEROKU_API_URL over HEROKU_HOST', () => {
      vi.stubEnv('HEROKU_API_URL', 'https://api.one.herokudev.com')
      vi.stubEnv('HEROKU_HOST', 'two.herokudev.com')

      expect(SERVICE_CONFIGS.platform.baseUrl).toBe('https://api.one.herokudev.com')
    })

    it('skips a blank HEROKU_API_URL and falls back to HEROKU_HOST', () => {
      vi.stubEnv('HEROKU_API_URL', ' ')
      vi.stubEnv('HEROKU_HOST', 'staging.herokudev.com')

      expect(SERVICE_CONFIGS.platform.baseUrl).toBe('https://api.staging.herokudev.com')
    })

    it.each([
      ['attacker.example', 'HEROKU_HOST must use a heroku.com, herokai.com, herokuspace.com, or herokudev.com host'],
      ['http://api.heroku.com', 'HEROKU_HOST must use https:// unless it points at localhost'],
      ['https://api.heroku.com/v3', 'HEROKU_HOST must not include a path'],
      ['api.staging.herokudev.com', 'HEROKU_HOST must be an environment domain such as staging.herokudev.com, not an API host'],
      ['API.heroku.com', 'Drop the leading "api." or set HEROKU_PLATFORM_HOST instead'],
      ['localhost.attacker.example', 'HEROKU_HOST must use a heroku.com, herokai.com, herokuspace.com, or herokudev.com host'],
    ])('rejects HEROKU_HOST %s, naming the variable', (value, message) => {
      vi.stubEnv('HEROKU_HOST', value)

      expect(() => SERVICE_CONFIGS.platform.baseUrl).toThrow(message)
    })

    it('falls back to the default where there is no process', () => {
      // stubGlobal needs an explicit undefined to remove the global.
      // eslint-disable-next-line unicorn/no-useless-undefined
      vi.stubGlobal('process', undefined)

      expect(SERVICE_CONFIGS.platform.baseUrl).toBe('https://api.heroku.com')
    })
  })
})

describe('resolveServiceBaseUrl', () => {
  beforeEach(() => {
    for (const variable of ['HEROKU_PLATFORM_HOST', 'HEROKU_API_URL', 'HEROKU_HOST', 'HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy']) {
      vi.stubEnv(variable, '')
    }
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('returns the service default when no override is set', () => {
    expect(resolveServiceBaseUrl('platform')).toBe('https://api.heroku.com')
    expect(resolveServiceBaseUrl('metrics')).toBe('https://api.metrics.heroku.com')
  })

  it.each([
    [{HEROKU_PLATFORM_HOST: 'api.staging.herokudev.com'}],
    [{HEROKU_API_URL: 'https://api.staging.herokudev.com/'}],
    [{HEROKU_API_URL: 'https://api.heroku.com', HEROKU_PLATFORM_HOST: 'http://localhost:5001'}],
    [{HEROKU_API_URL: 'https://api.staging.herokudev.com', HEROKU_PLATFORM_HOST: ' '}],
    [{HEROKU_HOST: 'staging.herokudev.com'}],
  ])('matches the host a platform client sends to for %o', async vars => {
    for (const [variable, value] of Object.entries(vars)) vi.stubEnv(variable, value)
    const fetchMock = vi.fn<typeof fetch>(async () => Response.json({}))
    vi.stubGlobal('fetch', fetchMock)

    await new HerokuApiClient({service: 'platform', token: 'test-token'}).get('/apps')

    const [input] = fetchMock.mock.calls[0]
    const requestUrl = input instanceof Request ? input.url : String(input)
    expect(new URL(requestUrl).origin).toBe(resolveServiceBaseUrl('platform'))
  })

  it('throws, naming the variable, for an unapproved host', () => {
    vi.stubEnv('HEROKU_API_URL', 'https://attacker.example')

    expect(() => resolveServiceBaseUrl('platform'))
      .toThrow('HEROKU_API_URL must use a heroku.com, herokai.com, herokuspace.com, or herokudev.com host')
  })

  it('throws for a service without a default host', () => {
    expect(() => resolveServiceBaseUrl('custom' as 'platform')).toThrow('Service "custom" has no default base URL')
  })
})
