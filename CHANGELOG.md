# Changelog

## [0.5.4](https://github.com/heroku/heroku-fetch/compare/heroku-fetch-v0.5.3...heroku-fetch-v0.5.4) (2026-12-22)


### Bug Fixes

* scrub debug logs with js-blanket's error, fetch-object and URL handling, matching names by word ([#133](https://github.com/heroku/heroku-fetch/issues/133)) ([383f6d4](https://github.com/heroku/heroku-fetch/commit/383f6d4db7d73753c4ade28cedd11b7902ce2ca0))

## [0.5.3](https://github.com/heroku/heroku-fetch/compare/heroku-fetch-v0.5.2...heroku-fetch-v0.5.3) (2026-12-14)


### Bug Fixes

* adopt js-blanket 1.5.0 for debug-log redaction ([#129](https://github.com/heroku/heroku-fetch/issues/129)) ([3647e4b](https://github.com/heroku/heroku-fetch/commit/3647e4b7e17c7161823e2abaf9846738b532bde2))


### Dependencies

* bump ky from 2.2.0 to 2.3.0 ([#131](https://github.com/heroku/heroku-fetch/issues/131)) ([e32fca3](https://github.com/heroku/heroku-fetch/commit/e32fca3074c844f56bb754905b97dbe109d9c979))

## [0.5.2](https://github.com/heroku/heroku-fetch/compare/heroku-fetch-v0.5.1...heroku-fetch-v0.5.2) (2026-12-04)


### Features

* export isTrustedHerokuHost (W-25128052) ([#125](https://github.com/heroku/heroku-fetch/issues/125)) ([f73e939](https://github.com/heroku/heroku-fetch/commit/f73e939ba584f5433c79a57bf03d25c7078fd0cf))

## [0.5.1](https://github.com/heroku/heroku-fetch/compare/heroku-fetch-v0.5.0...heroku-fetch-v0.5.1) (2026-12-02)


### Features

* export resolveServiceBaseUrl ([#124](https://github.com/heroku/heroku-fetch/issues/124)) ([0033b2a](https://github.com/heroku/heroku-fetch/commit/0033b2a43b3751c15d58846fb060efcd5b1f788e))


### Dependencies

* bump cross-spawn from 7.0.6 to 7.1.2 ([#122](https://github.com/heroku/heroku-fetch/issues/122)) ([72c51b8](https://github.com/heroku/heroku-fetch/commit/72c51b819bed017f12e0e9d857ef860442d9a17b))
* bump ws from 8.21.1 to 8.23.1 ([#121](https://github.com/heroku/heroku-fetch/issues/121)) ([3bf107a](https://github.com/heroku/heroku-fetch/commit/3bf107a1aebc105d130604db4247b4f67c8a0343))

## [0.5.0](https://github.com/heroku/heroku-fetch/compare/heroku-fetch-v0.4.1...heroku-fetch-v0.5.0) (2026-11-30)


### ⚠ BREAKING CHANGES

* defaults change and options are removed:
    * a `custom` client created without `token` no longer reads HEROKU_API_KEY. Pass `token` explicitly to authenticate one.
    * a `custom` client created without `twoFactor` no longer uses the default 2FA prompt, so a challenge from its host throws TwoFactorRequiredError. Pass `twoFactor` explicitly to answer challenges.
    * getApiHost and getApiUrl are removed. Use HEROKU_PLATFORM_HOST or HEROKU_API_URL, or pass `baseUrl`, to target another environment.
    * a `timeout` outside 1 to 2147483647 ms, including `0`, now throws where it is set; `0` used to mean 30s. Pass `false` for no timeout, or omit it for the default.
    * the `debug` option is removed. Set DEBUG=heroku:fetch:request (or heroku:fetch:*) to log request headers.
    * RequestOptions.stream is removed. Call stream() to read a response body incrementally.

### Features

* add HEROKU_PLATFORM_HOST, scope custom-client auth, and fix timeout, Retry-After and debug logging ([136fd18](https://github.com/heroku/heroku-fetch/commit/136fd18f7e8394d871e83e95f7a435c8965e6769))

## [0.4.1](https://github.com/heroku/heroku-fetch/compare/heroku-fetch-v0.4.0...heroku-fetch-v0.4.1) (2026-11-20)


### Dependencies

* bump @heroku/heroku-cli-util from 10.10.1 to 10.10.3 ([#113](https://github.com/heroku/heroku-fetch/issues/113)) ([2b8d550](https://github.com/heroku/heroku-fetch/commit/2b8d550a5d671f89afe137113e69d78665cc9e86))
* bump undici from 8.12.3 to 8.12.4 ([#110](https://github.com/heroku/heroku-fetch/issues/110)) ([b34523d](https://github.com/heroku/heroku-fetch/commit/b34523d895cd683a71f12e84044ee9da4beafa54))

## [0.4.0](https://github.com/heroku/heroku-fetch/compare/heroku-fetch-v0.3.0...heroku-fetch-v0.4.0) (2026-11-13)


### ⚠ BREAKING CHANGES

* Environment-configured hosts (HEROKU_DATA_HOST, HEROKU_POSTGRESQL_HOST, HEROKU_METRICS_HOST, HEROKU_NOTIFICATIONS_HOST, HEROKU_PARTICLEBOARD_URL, HEROKU_REPOSITORIES_HOST) must use heroku.com, herokai.com, herokuspace.com, herokudev.com, or loopback; remote hosts require HTTPS; *.herokuapp.com is not allowed. The data service default changes from https://postgres-api.heroku.com to https://api.data.heroku.com.

### Bug Fixes

* redact credentials in debug logs with js-blanket CREDENTIAL_PATTERNS ([#105](https://github.com/heroku/heroku-fetch/issues/105)) ([ea05478](https://github.com/heroku/heroku-fetch/commit/ea05478db40be1ab23b25f557a146e3acefd1de8))
* validate service hosts and correct data API default ([5b5b00d](https://github.com/heroku/heroku-fetch/commit/5b5b00dd62f551761861196e460a302650862d6b))

## [0.3.0](https://github.com/heroku/heroku-fetch/compare/heroku-fetch-v0.2.6...heroku-fetch-v0.3.0) (2026-11-12)


### ⚠ BREAKING CHANGES

* add metrics, notifications and repositories services; honor host env vars; remove region ([#103](https://github.com/heroku/heroku-fetch/issues/103))

### Features

* add metrics, notifications and repositories services; honor host env vars; remove region ([#103](https://github.com/heroku/heroku-fetch/issues/103)) ([74b7c20](https://github.com/heroku/heroku-fetch/commit/74b7c2000358482d7e73996c4028f996ce875e53))

## [0.2.6](https://github.com/heroku/heroku-fetch/compare/heroku-fetch-v0.2.5...heroku-fetch-v0.2.6) (2026-11-11)


### Features

* honor HEROKU_DATA_HOST and HEROKU_POSTGRESQL_HOST for the data service ([#101](https://github.com/heroku/heroku-fetch/issues/101)) ([ccfcc2e](https://github.com/heroku/heroku-fetch/commit/ccfcc2ebde0c637fb15de8009c2ae995292218b9))

## [0.2.5](https://github.com/heroku/heroku-fetch/compare/heroku-fetch-v0.2.4...heroku-fetch-v0.2.5) (2026-11-09)


### Dependencies

* bump undici from 8.12.2 to 8.12.3 ([#98](https://github.com/heroku/heroku-fetch/issues/98)) ([b8d7ce6](https://github.com/heroku/heroku-fetch/commit/b8d7ce6b2fe91b6fe53aaad73c2111e552d8a011))

## [0.2.4](https://github.com/heroku/heroku-fetch/compare/heroku-fetch-v0.2.3...heroku-fetch-v0.2.4) (2026-10-29)


### Dependencies

* bump undici from 8.11.2 to 8.12.2 ([#92](https://github.com/heroku/heroku-fetch/issues/92)) ([b65acc9](https://github.com/heroku/heroku-fetch/commit/b65acc938c68cb9db27ced4ff82adbb6663c4f15))

## [0.2.3](https://github.com/heroku/heroku-fetch/compare/heroku-fetch-v0.2.2...heroku-fetch-v0.2.3) (2026-10-22)


### Features

* add client-level AbortSignal and reauthorize-on-401 retry to HerokuApiClient ([#89](https://github.com/heroku/heroku-fetch/issues/89)) ([6581c86](https://github.com/heroku/heroku-fetch/commit/6581c8661da868387d445de109d670ffc7b2b00f))
* add userAgent client option ([#90](https://github.com/heroku/heroku-fetch/issues/90)) ([4d5d38c](https://github.com/heroku/heroku-fetch/commit/4d5d38cde699dd70fc1b0e68f741bff1a409fdb9))

## [0.2.2](https://github.com/heroku/heroku-fetch/compare/heroku-fetch-v0.2.1...heroku-fetch-v0.2.2) (2026-10-21)


### Bug Fixes

* surface API message in HerokuApiError and subclasses ([#87](https://github.com/heroku/heroku-fetch/issues/87)) ([c2c5ca9](https://github.com/heroku/heroku-fetch/commit/c2c5ca9116e462add5d916fc25c92f7626e81cff))

## [0.2.1](https://github.com/heroku/heroku-fetch/compare/heroku-fetch-v0.2.0...heroku-fetch-v0.2.1) (2026-10-20)


### Features

* cross-cutting request behaviors (consumer hooks, response metadata, Request-Id, warning surfacing) ([#84](https://github.com/heroku/heroku-fetch/issues/84)) ([ed1ccb0](https://github.com/heroku/heroku-fetch/commit/ed1ccb0d5d4a9493d1465156022e478ef9cb32c4))

## [0.2.0](https://github.com/heroku/heroku-fetch/compare/heroku-fetch-v0.1.6...heroku-fetch-v0.2.0) (2026-10-16)


### ⚠ BREAKING CHANGES

* remove ~/.netrc fallback and CLI login/credential handling ([#83](https://github.com/heroku/heroku-fetch/issues/83))

### Features

* remove ~/.netrc fallback and CLI login/credential handling ([#83](https://github.com/heroku/heroku-fetch/issues/83)) ([05afb57](https://github.com/heroku/heroku-fetch/commit/05afb578333d2283b78fa4d15edce20a4aeab8d2))
* scrub DEBUG log output with @heroku/js-blanket ([#82](https://github.com/heroku/heroku-fetch/issues/82)) ([36793e9](https://github.com/heroku/heroku-fetch/commit/36793e9f169d6f2824b65ac85284c9a64394a385))


### Dependencies

* bump @heroku/heroku-cli-util from 10.10.0 to 10.10.1 ([#77](https://github.com/heroku/heroku-fetch/issues/77)) ([1ff8319](https://github.com/heroku/heroku-fetch/commit/1ff83198a1e872bdd6a8925e0c66a9b93e470377))

## [0.1.6](https://github.com/heroku/heroku-fetch/compare/heroku-fetch-v0.1.5...heroku-fetch-v0.1.6) (2026-10-01)


### Dependencies

* bump ky from 2.0.2 to 2.1.0 ([#70](https://github.com/heroku/heroku-fetch/issues/70)) ([8658379](https://github.com/heroku/heroku-fetch/commit/86583798436d833254c5e90c70c3bcc0bb890dbc))
* bump undici from 6.28.0 to 8.11.2 ([#71](https://github.com/heroku/heroku-fetch/issues/71)) ([61cc2ec](https://github.com/heroku/heroku-fetch/commit/61cc2ec550880a827fb501a1c3d716c93d61d4f4))

## [0.1.5](https://github.com/heroku/heroku-fetch/compare/heroku-fetch-v0.1.4...heroku-fetch-v0.1.5) (2026-09-22)


### Dependencies

* bump @heroku/heroku-cli-util from 10.9.2 to 10.10.0 ([#61](https://github.com/heroku/heroku-fetch/issues/61)) ([504c4d7](https://github.com/heroku/heroku-fetch/commit/504c4d7b8da7ef3249809b1a3b2d0856ba5c7065))

## [0.1.4](https://github.com/heroku/heroku-fetch/compare/heroku-fetch-v0.1.3...heroku-fetch-v0.1.4) (2026-08-21)


### Features

* add per-client defaultAccept override ([#57](https://github.com/heroku/heroku-fetch/issues/57)) ([0e31438](https://github.com/heroku/heroku-fetch/commit/0e31438bf731416ca8cb5f54a45a36a8aaf89c13))
* preserve the full parsed error body on HerokuApiError ([#59](https://github.com/heroku/heroku-fetch/issues/59)) ([7ddc3d0](https://github.com/heroku/heroku-fetch/commit/7ddc3d048affe6df444aa8650e4e9749113853c5))

## [0.1.3](https://github.com/heroku/heroku-fetch/compare/heroku-fetch-v0.1.2...heroku-fetch-v0.1.3) (2026-08-04)


### Dependencies

* bump @heroku/heroku-cli-util from 10.8.0 to 10.9.2 ([#39](https://github.com/heroku/heroku-fetch/issues/39)) ([bfd0fa8](https://github.com/heroku/heroku-fetch/commit/bfd0fa88e18d693577684f18d556139391a1427b))
* bump undici from 6.27.0 to 6.28.0 ([#48](https://github.com/heroku/heroku-fetch/issues/48)) ([7c051c2](https://github.com/heroku/heroku-fetch/commit/7c051c2c6863a574378d2f9a93a98ef46b7fe999))

## [0.1.2](https://github.com/heroku/heroku-fetch/compare/heroku-fetch-v0.1.1...heroku-fetch-v0.1.2) (2026-08-04)


### Bug Fixes

* redact sensitive headers in debug logs ([#44](https://github.com/heroku/heroku-fetch/issues/44)) ([0248ae1](https://github.com/heroku/heroku-fetch/commit/0248ae173a1da375dbb89bb9ffef066fa96aa3e0))

## [0.1.1](https://github.com/heroku/heroku-fetch/compare/heroku-fetch-v0.1.0...heroku-fetch-v0.1.1) (2026-07-16)


### Bug Fixes

* add repository url to package.json to unblock npm provenance ([#36](https://github.com/heroku/heroku-fetch/issues/36)) ([f40d5bd](https://github.com/heroku/heroku-fetch/commit/f40d5bd368462c3109deb4fba5ac5f395a18aeb3))
* **deps:** bump open from 10.2.0 to 11.0.0 ([#4](https://github.com/heroku/heroku-fetch/issues/4)) ([dd750b6](https://github.com/heroku/heroku-fetch/commit/dd750b61d55f84065ee3a9cef4bc7129327af581))


### Dependencies

* bump undici from 6.25.0 to 6.27.0 ([#30](https://github.com/heroku/heroku-fetch/issues/30)) ([49bda8e](https://github.com/heroku/heroku-fetch/commit/49bda8e3c70d60cbbc768c0a58dbbca94bb6361c))
* bump ws from 8.20.1 to 8.21.0 ([#32](https://github.com/heroku/heroku-fetch/issues/32)) ([623ca07](https://github.com/heroku/heroku-fetch/commit/623ca070a866e5ef113342315e907eff52709490))
