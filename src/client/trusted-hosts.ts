/** Hostnames for local development, as `URL.hostname` spells them. */
const LOOPBACK_HOSTNAMES = new Set(['127.0.0.1', '[::1]', 'localhost'])

/** Domains whose hosts, and their subdomains, may receive a Heroku token. */
export const TRUSTED_HEROKU_DOMAINS: readonly string[] = ['heroku.com', 'herokai.com', 'herokuspace.com', 'herokudev.com']

/** The trusted domains as a phrase for error messages: `heroku.com, …, or herokudev.com`. */
export const TRUSTED_HEROKU_DOMAINS_TEXT = `${TRUSTED_HEROKU_DOMAINS.slice(0, -1).join(', ')}, or ${TRUSTED_HEROKU_DOMAINS.at(-1)}`

/**
 * Letters, digits, dots, and hyphens only. `URL` keeps characters such as `{`,
 * `;`, `` ` ``, and `"` in a hostname (and decodes `%7b` to `{`), but Node's
 * legacy `url.parse`, which some HTTP clients use to send the request, ends the
 * host at them. `https://evil.com{.heroku.com` is `evil.com{.heroku.com` to
 * `URL` and `evil.com` to `url.parse`, so a hostname with any other character
 * is not trusted.
 */
const LDH_HOSTNAME = /^[a-z\d.-]+$/

/** Whether `value` starts with a URL scheme such as `https://`. */
export function hasUrlScheme(value: string): boolean {
  return /^[a-z][a-z\d+.-]*:\/\//i.test(value)
}

/** Whether `hostname`, as `URL.hostname` spells it, is a loopback host. */
export function isLoopbackHostname(hostname: string): boolean {
  return LOOPBACK_HOSTNAMES.has(hostname)
}

/**
 * Whether `target` is a trusted Heroku host, or a loopback host for local
 * development, so a Heroku token may be sent to it.
 *
 * `target` is an absolute URL string, a `URL`, or a host. A string without a
 * scheme is read as a host only (for example `api.heroku.com` or
 * `localhost:5001`) and gets `https://`, so pass a request URL as an absolute
 * URL, or resolve it first: `//host/path` and `host/path` are read as `https://`
 * URLs, and a relative path doesn't name a host at all. A `URL` is checked
 * from its `href`.
 *
 * Trusted means the hostname is `heroku.com`, `herokai.com`, `herokuspace.com`,
 * or `herokudev.com`, or a subdomain of one of them, over `https://`; or
 * `localhost`, `127.0.0.1`, or `[::1]` over `http://` or `https://`. Every other
 * scheme, a lookalike such as `heroku.com.example.com`, a trailing-dot
 * hostname, a hostname with characters other than letters, digits, dots, and
 * hyphens, and a value that doesn't parse are not trusted. Only the scheme and
 * hostname are checked, so the path, query, and port don't change the answer.
 *
 * It has no per-service exceptions, such as the staging Particleboard host
 * `particleboard` accepts. To send a token to a service, take the host from
 * `resolveServiceBaseUrl`.
 */
export function isTrustedHerokuHost(target: string | URL): boolean {
  let url: URL
  try {
    if (target instanceof URL) {
      url = new URL(target.href)
    } else if (typeof target === 'string') {
      url = new URL(hasUrlScheme(target) ? target : `https://${target}`)
    } else {
      return false
    }
  } catch {
    return false
  }

  const {hostname, protocol} = url
  if (isLoopbackHostname(hostname)) return protocol === 'http:' || protocol === 'https:'

  return protocol === 'https:'
    && LDH_HOSTNAME.test(hostname)
    && TRUSTED_HEROKU_DOMAINS.some(domain => hostname === domain || hostname.endsWith(`.${domain}`))
}
