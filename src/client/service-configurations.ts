import type {HerokuService, ServiceConfig} from '../types.js'

const HEROKU_V3_ACCEPT = 'application/vnd.heroku+json; version=3'

const LOOPBACK_HOSTNAMES = new Set(['127.0.0.1', '[::1]', 'localhost'])
const TRUSTED_HEROKU_DOMAINS = ['heroku.com', 'herokai.com', 'herokuspace.com', 'herokudev.com']

/** A host variable's name, or its name and a function mapping its value to a base URL. */
type HostVariable = [name: string, toBaseUrl: (value: string) => string] | string

/**
 * The Platform API URL for a `HEROKU_HOST` value, an environment's base domain:
 * a bare domain such as `staging.herokudev.com` serves the API at `api.<domain>`,
 * and a value with a scheme is the API URL itself. A bare loopback host is used
 * as given, since `api.localhost` is never what's meant. A bare `api.` value is
 * rejected rather than doubled.
 */
function platformApiUrlFromDomain(value: string): string {
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(value)) return value
  if (LOOPBACK_HOSTNAMES.has(bareHostname(value))) return value
  if (/^api\./i.test(value)) {
    throw new Error('HEROKU_HOST must be an environment domain such as staging.herokudev.com, not an API host. '
      + 'Drop the leading "api." or set HEROKU_PLATFORM_HOST instead')
  }

  return `api.${value}`
}

function bareHostname(value: string): string {
  try {
    return new URL(`https://${value}`).hostname
  } catch {
    return ''
  }
}

/**
 * The base URL from the first of `variables` that is set, else `fallback`.
 * Values are trimmed, and blank ones are skipped. A bare hostname gets `https://`;
 * a value with an `http://` or `https://` scheme is parsed as given.
 * `process` and `process.env` are guarded for browser builds.
 *
 * Hostnames must be in an approved Heroku domain or loopback. Plain `http://` is
 * allowed only for loopback hosts (local development), so the client's bearer
 * token is never sent unencrypted to a remote host. Errors name the variable but
 * never echo its value.
 */
function envBaseUrl(variables: HostVariable[], fallback: string): string {
  const env = typeof process === 'undefined' ? undefined : process.env
  for (const entry of variables) {
    const [variable, toBaseUrl] = typeof entry === 'string' ? [entry] : entry
    const value = env?.[variable]?.trim()
    if (!value) continue

    return validatedEnvBaseUrl(variable, toBaseUrl ? toBaseUrl(value) : value)
  }

  return fallback
}

function validatedEnvBaseUrl(variable: string, value: string): string {
  const explicitScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(value)
  const candidate = explicitScheme ? value : `https://${value}`
  let url: URL

  try {
    url = new URL(candidate)
  } catch {
    throw new Error(`${variable} must be a valid Heroku service URL`)
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`${variable} must use http:// or https://`)
  }

  // URL.username/password omit an empty `@`, so also check the input for that
  // delimiter before accepting the parsed URL.
  if (url.username || url.password || candidate.includes('@')) {
    throw new Error(`${variable} must not include user information`)
  }

  if (url.pathname !== '/' || url.search || url.hash || candidate.includes('?') || candidate.includes('#')) {
    throw new Error(`${variable} must not include a path, query, or fragment`)
  }

  const loopback = LOOPBACK_HOSTNAMES.has(url.hostname)
  if (url.protocol === 'http:' && !loopback) {
    throw new Error(`${variable} must use https:// unless it points at localhost`)
  }

  const approvedDomain = TRUSTED_HEROKU_DOMAINS.some(domain => url.hostname === domain || url.hostname.endsWith(`.${domain}`))
  if (!loopback && !approvedDomain) {
    throw new Error(`${variable} must use a heroku.com, herokai.com, herokuspace.com, or herokudev.com host`)
  }

  return url.origin
}

/**
 * Per-service defaults. Services whose host can be overridden by an environment
 * variable use a `baseUrl` getter, so the variable is read when each client is
 * built, not at import. `platform` honors `HEROKU_PLATFORM_HOST`, then
 * `HEROKU_API_URL`, the variable Heroku credential-manager's login reads, so a
 * token from that login is sent to the host it was issued for, then
 * `HEROKU_HOST` (see {@link platformApiUrlFromDomain}). `data` honors
 * `HEROKU_DATA_HOST`, then `HEROKU_POSTGRESQL_HOST`, the variables the Heroku
 * CLI has long used for the data API. `notifications` and `repositories` set no
 * Accept default, matching what those hosts have always been sent.
 */
export const SERVICE_CONFIGS: Record<HerokuService, ServiceConfig> = {
  custom: {
    // Must be provided by user; no Accept default — the URL may be
    // a third-party host (logplex, busl, GitHub) that wouldn't
    // recognize the Heroku vendor MIME type.
    baseUrl: '',
  },
  data: {
    get baseUrl() {
      return envBaseUrl(['HEROKU_DATA_HOST', 'HEROKU_POSTGRESQL_HOST'], 'https://api.data.heroku.com')
    },
    defaultAccept: HEROKU_V3_ACCEPT,
  },
  metrics: {
    get baseUrl() {
      return envBaseUrl(['HEROKU_METRICS_HOST'], 'https://api.metrics.heroku.com')
    },
    defaultAccept: HEROKU_V3_ACCEPT,
  },
  notifications: {
    get baseUrl() {
      return envBaseUrl(['HEROKU_NOTIFICATIONS_HOST'], 'https://telex.heroku.com')
    },
  },
  particleboard: {
    get baseUrl() {
      return envBaseUrl(['HEROKU_PARTICLEBOARD_URL'], 'https://particleboard.heroku.com')
    },
    defaultAccept: HEROKU_V3_ACCEPT,
  },
  platform: {
    get baseUrl() {
      return envBaseUrl(['HEROKU_PLATFORM_HOST', 'HEROKU_API_URL', ['HEROKU_HOST', platformApiUrlFromDomain]], 'https://api.heroku.com')
    },
    defaultAccept: HEROKU_V3_ACCEPT,
  },
  repositories: {
    get baseUrl() {
      return envBaseUrl(['HEROKU_REPOSITORIES_HOST'], 'https://kolkrabbi.heroku.com')
    },
  },
}

/**
 * The base URL a `service` client uses when created without `baseUrl`: the
 * service's host override variable, validated as above, else its default.
 * Reads `process.env` on each call and throws, naming the variable, if it
 * holds an unapproved host. Lets a consumer that makes its own requests to a
 * Heroku service use the same host as the client.
 */
export function resolveServiceBaseUrl(service: Exclude<HerokuService, 'custom'>): string {
  const baseUrl = (SERVICE_CONFIGS as Partial<Record<string, ServiceConfig>>)[service]?.baseUrl
  if (!baseUrl) throw new Error(`Service "${service}" has no default base URL`)
  return baseUrl
}
