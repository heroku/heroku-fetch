/**
 * Lazy, fail-closed secret scrubbing for DEBUG-gated log output.
 *
 * Wraps `@heroku/js-blanket`, loaded via dynamic `import()` the first time a
 * debug namespace is enabled so it stays off the default code path.
 */

import type {TextRule} from '@heroku/js-blanket'
import type {Scrubber as ScrubberType} from '@heroku/js-blanket/core/scrubber'

/** Replacement token for redacted values. */
const REPLACEMENT = '[REDACTED]'

/** How many Errors deep `cause` and an AggregateError's `errors` are followed. */
const MAX_ERROR_DEPTH = 8

/**
 * How URLs appear in log lines. `full` keeps the path and redacts credentials
 * in the query, fragment and userinfo. `origin` also replaces everything after
 * the host, for `custom` clients: they call URLs the API handed back, whose
 * path can itself be a credential, such as a log session URL
 * (`/sessions/<id>`).
 */
export type LoggedUrl = 'full' | 'origin'

/** A URL's scheme and authority. */
const ORIGIN = String.raw`[a-z][\d+.a-z-]{0,31}:\/\/[^\s/?#"'\x60<>]+`

/**
 * A URL's path, query and fragment, which end at whitespace, a double quote,
 * backtick or angle bracket, a comma that starts another URL, or any of
 * `stopAt`.
 */
const pathEndingAt = (stopAt: string) => String.raw`[/?#](?:(?!,[a-z][\d+.a-z-]{0,31}:\/\/)[^\s"\x60<>${stopAt}])*`

/**
 * An absolute URL: its origin, then its path, query and fragment. A URL right
 * after a `'` ends at the next `'`, which closes the quote (`GET
 * 'https://h.com/a' failed`). Any other URL can have a `'` in its path, so the
 * text after one isn't left out. A `file:///` URL in a stack frame has no
 * authority, so it doesn't match.
 */
const ABSOLUTE_URL = new RegExp(
  String.raw`(')\b(${ORIGIN})(${pathEndingAt("'")})|(?<!')\b(${ORIGIN})(${pathEndingAt('')})`,
  'gi',
)

/** Punctuation after a URL in prose, as in `(see https://h.com/a).` */
const TRAILING_PUNCTUATION = /[!),.:;?\]]+$/

/**
 * For `origin` logging: replaces the path, query and fragment of each absolute
 * URL in the text, keeping the `/`, `?` or `#` that starts them and any
 * punctuation after the URL. A URL with nothing after its host but a `/` is
 * kept. It runs before URL_RULE and CREDENTIAL_PATTERNS, which then redact
 * any userinfo.
 */
const URL_PATH_RULE: TextRule = Object.freeze({
  apply: (text: string, replace: (secret: string) => string) => text.replaceAll(
    ABSOLUTE_URL,
    (url: string, ...groups: (string | undefined)[]) => {
      // The quoted branch's groups, or the unquoted branch's.
      const [quote = '', quotedOrigin, quotedRest, bareOrigin, bareRest] = groups
      const origin = quotedOrigin ?? bareOrigin ?? ''
      const rest = quotedRest ?? bareRest ?? ''
      const after = TRAILING_PUNCTUATION.exec(rest)?.[0] ?? ''
      const path = rest.slice(0, rest.length - after.length)
      return path.length <= 1 ? url : `${quote}${origin}${path[0]}${replace(path.slice(1))}${after}`
    },
  ),
  name: 'url-path',
})

let scrubbersPromise: Promise<Record<LoggedUrl, ScrubberType>> | undefined

/** Build the shared Scrubbers once, importing js-blanket lazily. */
async function getScrubber(loggedUrl: LoggedUrl): Promise<ScrubberType> {
  if (!scrubbersPromise) {
    scrubbersPromise = (async () => {
      const [{Scrubber}, {isSensitiveName}, {CREDENTIAL_PATTERNS, URL_RULE}] = await Promise.all([
        import('@heroku/js-blanket/core/scrubber'),
        import('@heroku/js-blanket/core/presets'),
        import('@heroku/js-blanket/core/patterns'),
      ])
      // Fields are redacted by name, matched by word, so `x-api-signature` and
      // `session_data` are redacted while `statusCode`, `cache_key` and
      // `max_tokens` aren't.
      // Every string reached, including an Error's message and stack, has its
      // URLs' credentials and secret parameters redacted, then Heroku API
      // tokens, Authorization values, Bearer/Basic credentials and PEM private
      // keys. Each keeps its context (`Bearer [REDACTED]`). Errors keep their
      // name, message, stack and cause; a Headers, Request or Response is
      // summarized, since it scrubs to `{}` and a Request can carry live auth
      // headers.
      const config = (patterns: (RegExp | TextRule)[]) => new Scrubber({
        errors: true,
        fetchObjects: true,
        fields: [isSensitiveName],
        maxErrorDepth: MAX_ERROR_DEPTH,
        patterns,
        plainObjects: true,
        replacement: REPLACEMENT,
      })
      return {
        full: config([URL_RULE, ...CREDENTIAL_PATTERNS]),
        origin: config([URL_PATH_RULE, URL_RULE, ...CREDENTIAL_PATTERNS]),
      }
    })()
    // Don't cache a rejected import: clear it so a later call retries rather
    // than degrading all object logging to '[unscrubbable]' for the process.
    scrubbersPromise.catch(() => {
      scrubbersPromise = undefined
    })
  }

  return (await scrubbersPromise)[loggedUrl]
}

/**
 * Scrub a value for debug logging: an `Error`, `Headers`, a plain object or a
 * string. Other primitives are passed through unchanged. URLs in it are shown
 * as `loggedUrl`. Fail-closed: any failure returns `'[unscrubbable]'`
 * rather than risking the raw value.
 *
 * Strings are scanned in full, with no size limit. That is acceptable because
 * this is for DEBUG output only: call it through {@link logScrubbed} or
 * {@link logScrubbedFor}, which do nothing unless the namespace is enabled,
 * and don't call it on a hot path. The package doesn't export this function.
 */
export async function scrubForLog(value: unknown, loggedUrl: LoggedUrl = 'full'): Promise<unknown> {
  try {
    const scrubber = await getScrubber(loggedUrl)
    return typeof value === 'string' ? scrubber.scrubText(value).text : scrubber.scrub(value).data
  } catch {
    return '[unscrubbable]'
  }
}

/** A `debug` logger: a format call plus an `enabled` flag for its namespace. */
export interface DebugLike {
  (formatter: string, ...args: unknown[]): void
  readonly enabled: boolean
}

/**
 * Scrub each `value` and emit it through `logger` under `formatter`. No-ops
 * when the namespace is disabled. Use this instead of passing raw objects or
 * URLs to a `debug` logger (enforced by lint for `%O`, `%o` and `%j`).
 */
export async function logScrubbed(
  logger: DebugLike,
  formatter: string,
  ...values: unknown[]
): Promise<void> {
  await logScrubbedFor('full', logger, formatter, ...values)
}

/** {@link logScrubbed}, showing URLs in the logged values as `loggedUrl`. */
export async function logScrubbedFor(
  loggedUrl: LoggedUrl,
  logger: DebugLike,
  formatter: string,
  ...values: unknown[]
): Promise<void> {
  if (!logger.enabled) return
  const scrubbed = await Promise.all(values.map(value => scrubForLog(value, loggedUrl)))
  logger(formatter, ...scrubbed)
}
