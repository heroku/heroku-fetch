import {describe, expect, it} from 'vitest'

import * as browserEntry from '../browser.js'
import * as nodeEntry from '../index.js'
import {isTrustedHerokuHost} from './trusted-hosts.js'

describe('isTrustedHerokuHost', () => {
  it.each([
    'https://heroku.com',
    'https://api.heroku.com',
    'https://git.heroku.com',
    'https://api.staging.herokudev.com',
    'https://herokai.com',
    'https://internal.herokai.com',
    'https://herokuspace.com',
    'https://registry.my-space.herokuspace.com',
    'https://herokudev.com',
    'https://API.Staging.HerokuDev.com',
  ])('trusts the Heroku domain %s over https', target => {
    expect(isTrustedHerokuHost(target)).toBe(true)
  })

  it.each([
    'api.heroku.com',
    'api.staging.herokudev.com',
    'localhost:5001',
  ])('reads the bare host %s as https', target => {
    expect(isTrustedHerokuHost(target)).toBe(true)
  })

  it('ignores the path, query, port, and user info of a request URL', () => {
    expect(isTrustedHerokuHost('https://api.heroku.com:8443/apps/my-app?page=2#top')).toBe(true)
    expect(isTrustedHerokuHost('https://user@api.heroku.com/account')).toBe(true)
  })

  it('checks the host a request actually goes to, as fetch parses the URL', () => {
    // WHATWG URL parsing reads `\` as `/` in an https URL, so this is api.heroku.com with path `/@attacker.example`
    expect(isTrustedHerokuHost(String.raw`https://api.heroku.com\@attacker.example`)).toBe(true)
    expect(isTrustedHerokuHost(String.raw`https://attacker.example\@api.heroku.com`)).toBe(false)
  })

  it('accepts a URL object', () => {
    expect(isTrustedHerokuHost(new URL('https://api.heroku.com/apps'))).toBe(true)
    expect(isTrustedHerokuHost(new URL('/apps', 'https://api.heroku.com'))).toBe(true)
    expect(isTrustedHerokuHost(new URL('http://localhost:5001/apps'))).toBe(true)
    expect(isTrustedHerokuHost(new URL('https://attacker.example/apps'))).toBe(false)
    expect(isTrustedHerokuHost(new URL('http://api.heroku.com/apps'))).toBe(false)
  })

  it.each([
    'https://evil.com{.heroku.com/apps',
    'https://evil.com}.heroku.com/apps',
    'https://evil.com%7b.heroku.com/apps',
    'https://evil.com;.heroku.com/apps',
    'https://evil.com`.heroku.com/apps',
    'https://evil.com".heroku.com/apps',
    'https://evil.com|.heroku.com/apps',
    'evil.com{.heroku.com',
    new URL('https://evil.com{.heroku.com/apps'),
  ])('rejects %s, whose hostname has a character other than letters, digits, dots, and hyphens', target => {
    // URL keeps these in the hostname, but Node's legacy url.parse, which some
    // HTTP clients send with, ends the host at them and connects to evil.com.
    expect(isTrustedHerokuHost(target)).toBe(false)
  })

  it('trusts an internationalized subdomain, which URL spells in punycode', () => {
    expect(isTrustedHerokuHost('https://bücher.heroku.com')).toBe(true)
  })

  it.each([
    undefined,
    null,
    42,
    {hostname: 'api.heroku.com', protocol: 'https:'},
    {href: 'https://api.heroku.com'},
  ])('rejects %j, which is neither a string nor a URL', target => {
    expect(isTrustedHerokuHost(target as unknown as string)).toBe(false)
  })

  it.each([
    'https://evilheroku.com',
    'https://not-heroku.com',
    'https://heroku.com.attacker.example',
    'https://api.heroku.com.attacker.example',
    'https://herokudev.co',
    'https://shogun-staging.herokuapp.com',
    'https://api.heroku.com.',
    'https://attacker.example/api.heroku.com',
    'https://attacker.example?host=api.heroku.com',
    'https://api.heroku.com@attacker.example',
    'http://localhost.',
    'http://127.0.0.2',
    'http://foo.localhost',
  ])('rejects the lookalike or untrusted host %s', target => {
    expect(isTrustedHerokuHost(target)).toBe(false)
  })

  it.each([
    'http://localhost',
    'http://localhost:5001',
    'https://localhost:5001',
    'http://127.0.0.1:5000',
    'http://[::1]:5000',
    'https://[::1]',
  ])('trusts the loopback host %s over http or https', target => {
    expect(isTrustedHerokuHost(target)).toBe(true)
  })

  it.each([
    'http://api.heroku.com',
    'http://api.staging.herokudev.com',
    'http://attacker.example',
  ])('rejects the plain-http non-loopback host %s', target => {
    expect(isTrustedHerokuHost(target)).toBe(false)
  })

  it.each([
    'ftp://api.heroku.com',
    'ws://api.heroku.com',
    'wss://api.heroku.com',
    'file://localhost/etc/passwd',
    'ws://localhost:5001',
    'ftp://127.0.0.1',
  ])('rejects the non-http scheme in %s', target => {
    expect(isTrustedHerokuHost(target)).toBe(false)
  })

  it.each([
    '',
    'https://',
    'not a url',
    'https://exa mple.com',
  ])('rejects the unparseable value %j', target => {
    expect(isTrustedHerokuHost(target)).toBe(false)
  })

  it('is exported from the Node and browser entry points', () => {
    expect(nodeEntry.isTrustedHerokuHost).toBe(isTrustedHerokuHost)
    expect(browserEntry.isTrustedHerokuHost).toBe(isTrustedHerokuHost)
  })
})
