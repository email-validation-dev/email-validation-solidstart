# Changelog

All notable changes to `@email-validation/solidstart`. Semantic Versioning.

## [1.1.10] - 2027-01-01

- The instructions in the download now install the package from npm. No change in the code. Please update to
  1.1.10.

## [1.1.9] - 2026-12-31

- Built with the types of our JavaScript SDK 1.3.2. No change in the code.

## [1.1.8] - 2026-12-31

- Security fixes. Please update to 1.1.8.

## [1.1.7] - 2026-12-31

- Built with the types of our JavaScript SDK 1.3.1. No change in the code.

## [1.1.6] - 2026-12-28

- Built with the types of our JavaScript SDK 1.3.0. No change in the code.

## [1.1.5] - 2026-12-25

- No change in the code.

## [1.1.4] - 2026-12-24

- Security fixes. Please update to 1.1.4.

## [1.1.3] - 2026-12-22

### Security

- Security fixes. Please update to 1.1.3.

## [1.1.2] - 2026-12-22

### Security

- Security fixes. Please update to 1.1.2.

## [1.1.1] - 2026-12-22

### Security

- Security fixes. Please update to 1.1.1.

### Changed

- Needs SolidStart 1.3.5 or later, or 2.0.6 or later: the peer range is `^1.3.5 || ^2.0.6` (was `^1.0.0 || ^2.0.0`).
  On an older one, run `npm install @solidjs/start@2` (or, to stay on 1, `@solidjs/start@1`). This package's code is
  unchanged.

## [1.1.0] - 2026-12-19

### Security

- Security fixes. Please update to 1.1.0. With an `EV_BASE_URL` that is set but empty or blank no check is made, and
  `failOpen` decides: unset it or give an endpoint. New `notChecked.why` value: `base_url_empty`.

## [1.0.0] - 2026-12-06

First version.

- `checkEmail(input, options?)`: a server-only helper for a `"use server"` function, an `action()` or a `query()`. It
  reads the address from a `FormData` or `URLSearchParams` (a form, with or without JavaScript), a plain object or a
  string, and answers `{ ok, email, error, checked, result, notChecked }`; `error` (`{ field, code, message, status,
  didYouMean }`) is what the form shows. A field sent twice, a file or any value that is not a string is refused as
  `email_not_an_address`, nothing sent, unless `malformed: 'pass'`.
- `createEmailCheck(options)`: the same check with its options checked once.
- Only a definite `invalid` refused by default; fail open (never retried) with one warning line of codes and request
  ids; one request per address across the package's helpers (one ten-minute memo of 500 and shared in-flight checks,
  per account and timeout, a joined check bounded by its own `clientTimeout`); a pause after a 429 or 503, per account;
  our API through `@email-validation/sdk` (one attempt, the key only to our two hosts, no redirects).
