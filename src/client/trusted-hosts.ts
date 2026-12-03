/** Hostnames for local development, as `URL.hostname` spells them. */
const LOOPBACK_HOSTNAMES = new Set(['127.0.0.1', '[::1]', 'localhost'])

/** Domains whose hosts, and their subdomains, may receive a Heroku token. */
const TRUSTED_HEROKU_DOMAINS = ['heroku.com', 'herokai.com', 'herokuspace.com', 'herokudev.com']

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
 * `target` is a URL or a string. A string without a scheme is read as a host
 * (for example `api.heroku.com` or `localhost:5001`) and gets `https://`.
 *
 * Trusted means the hostname is `heroku.com`, `herokai.com`, `herokuspace.com`,
 * or `herokudev.com`, or a subdomain of one of them, over `https://`; or
 * `localhost`, `127.0.0.1`, or `[::1]` over `http://` or `https://`. Every other
 * scheme, a lookalike such as `heroku.com.example.com`, a trailing-dot hostname,
 * and a value that doesn't parse are not trusted. Only the scheme and hostname
 * are checked, so a request URL's path, query, or port doesn't change the answer.
 */
export function isTrustedHerokuHost(target: string | URL): boolean {
  let url: URL
  try {
    url = typeof target === 'string' ? new URL(hasUrlScheme(target) ? target : `https://${target}`) : target
  } catch {
    return false
  }

  if (isLoopbackHostname(url.hostname)) return url.protocol === 'http:' || url.protocol === 'https:'

  return url.protocol === 'https:'
    && TRUSTED_HEROKU_DOMAINS.some(domain => url.hostname === domain || url.hostname.endsWith(`.${domain}`))
}
