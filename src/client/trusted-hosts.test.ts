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
    expect(isTrustedHerokuHost('https://api.heroku.com:443/apps/my-app?page=2#top')).toBe(true)
    expect(isTrustedHerokuHost('https://user@api.heroku.com/account')).toBe(true)
  })

  it('checks the host a request actually goes to, as fetch parses the URL', () => {
    // WHATWG URL parsing reads `\` as `/` in an https URL, so this is api.heroku.com with path `/@attacker.example`
    expect(isTrustedHerokuHost(String.raw`https://api.heroku.com\@attacker.example`)).toBe(true)
    expect(isTrustedHerokuHost(String.raw`https://attacker.example\@api.heroku.com`)).toBe(false)
  })

  it('accepts a URL object', () => {
    expect(isTrustedHerokuHost(new URL('https://api.heroku.com/apps'))).toBe(true)
    expect(isTrustedHerokuHost(new URL('https://attacker.example/apps'))).toBe(false)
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
