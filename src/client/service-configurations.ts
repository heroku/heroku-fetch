import type {HerokuService, ServiceConfig} from '../types.js'

import {
  hasUrlScheme, isLoopbackHostname, isTrustedHerokuHost, TRUSTED_HEROKU_DOMAINS_TEXT,
} from './trusted-hosts.js'

const HEROKU_V3_ACCEPT = 'application/vnd.heroku+json; version=3'

/**
 * Staging Particleboard runs as a Heroku-owned app on herokuapp.com, a domain
 * any customer app can use, so `particleboard` accepts this one exact hostname
 * (over `https://`) rather than the herokuapp.com domain.
 */
const PARTICLEBOARD_STAGING_HOSTNAME = 'particleboard-staging-cloud.herokuapp.com'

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
  if (hasUrlScheme(value)) return value
  if (isLoopbackHostname(bareHostname(value))) return value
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
 * The value must be a host {@link isTrustedHerokuHost} accepts: an approved
 * Heroku domain over `https://`, or loopback (local development), so the
 * client's bearer token is never sent unencrypted to a remote host. Errors name
 * the variable but never echo its value. `extraHostnames` lists exact hostnames
 * this service also accepts over `https://`.
 */
function envBaseUrl(variables: HostVariable[], fallback: string, extraHostnames: readonly string[] = []): string {
  const env = typeof process === 'undefined' ? undefined : process.env
  for (const entry of variables) {
    const [variable, toBaseUrl] = typeof entry === 'string' ? [entry] : entry
    const value = env?.[variable]?.trim()
    if (!value) continue

    return validatedEnvBaseUrl(variable, toBaseUrl ? toBaseUrl(value) : value, extraHostnames)
  }

  return fallback
}

function validatedEnvBaseUrl(variable: string, value: string, extraHostnames: readonly string[]): string {
  const candidate = hasUrlScheme(value) ? value : `https://${value}`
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

  if (url.protocol === 'http:' && !isLoopbackHostname(url.hostname)) {
    throw new Error(`${variable} must use https:// unless it points at localhost`)
  }

  const extraHost = url.protocol === 'https:' && extraHostnames.includes(url.hostname)
  if (!extraHost && !isTrustedHerokuHost(url)) {
    throw new Error(`${variable} must use a ${TRUSTED_HEROKU_DOMAINS_TEXT} host`)
  }

  return url.origin
}

/**
 * Per-service defaults. Services whose host can be overridden by an environment
 * variable use a `baseUrl` getter, so the variable is read when each client is
 * built, not at import. `platform` honors `HEROKU_PLATFORM_HOST`, then
 * `HEROKU_API_URL`, then `HEROKU_HOST` (see {@link platformApiUrlFromDomain}). `data` honors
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
      return envBaseUrl(['HEROKU_PARTICLEBOARD_URL'], 'https://particleboard.heroku.com', [PARTICLEBOARD_STAGING_HOSTNAME])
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
