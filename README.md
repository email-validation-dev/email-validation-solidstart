# email-validation.org for SolidStart

Checks that the email address of a [SolidStart](https://start.solidjs.com/) form can receive mail, with the
[email-validation.org](https://email-validation.org/) API: `checkEmail()`, a server-only helper you call inside a
`"use server"` function, an `action()` or a `query()`, which answers with a plain result the form can show.

- **Server only.** The key is read from `EV_API_KEY` on the server (or the `apiKey` option), never sent to the
  browser. Running the check in a browser throws.
- **Blocks only a definite `invalid` by default** (`stopStatuses` to refuse more, `[]` to refuse nothing).
- **Fails open:** if our API is slow, down, out of credits or rate limited, or the key is wrong, the address passes and
  one warning line (codes and request ids only) is logged. `failOpen: false` refuses with `email_unavailable` instead.
- **Every value SolidStart can hand you:** a `FormData` (a multipart form), a `URLSearchParams` (a form with the
  browser's default encoding, with or without JavaScript), a plain object or a string (`useAction()`, a `query()`).
  A field sent twice, a file, a number or an object is refused as not an address, and nothing is sent.
- **One request per address:** every check of the package shares the answers of the last ten minutes (500 addresses
  at most), the checks in flight and the pause after a 429 or 503, per account (API key and host), so an action and a query
  checking the same address send one request. Nothing is ever retried.

ESM with TypeScript types. The only dependency is our JavaScript SDK (`@email-validation/sdk`: one attempt per check,
the key only to our two hosts, redirects never followed, each attempt bounded as a whole); nothing of Solid is
imported, so it runs wherever your server functions run (Node.js, Deno, Bun, Workers). `@solidjs/start` (1.3.5
or later, or 2.0.6 or later) is a peer. The `engines` field asks for Node.js `>=24`, as the SDK's does (SolidStart 2 itself needs Node.js 24 or
newer).

SolidStart runs on Solid 1. Solid 2 has its own server functions without SolidStart (the start mode of
`@solidjs/vite-plugin`): this package has not been tried there.

**Tested with:** a model of how @solidjs/start 2.2.3 hands a server function its arguments and carries its result back
(2.2.4, the latest release, changed none of that code), and of the form submission of @solidjs/router 0.16.3 (the same
code in 1.0.3), each written from their source; TypeScript 7.0.2, Node.js 24. The helper was also run once against the
real @solidjs/start 2.2.3 (with @solidjs/router 0.16.3 and solid-js 1.9.20): its own `getHeadersAndBody()` and
`extractBody()` built and parsed every argument below, and its serialization carried every result back unchanged.
Setup guide: https://email-validation.org/docs/guides/solidstart/. It has not yet been tried on a real production site.

**Have a SolidStart 1 older than 1.3.5, or a 2 older than 2.0.6? Update it: `npm install @solidjs/start@2` (or, to
stay on 1, `@solidjs/start@1`).** Older versions have [published
weaknesses](https://github.com/solidjs/solid-start/security/advisories) of high severity, in SolidStart itself and not
in this package.

**Platform docs read on 2026-12-05:** SolidStart v2's
[getting started](https://v1.solidjs.com/solid-start/v2/getting-started) (Node.js 24 or newer),
[data mutation](https://v1.solidjs.com/solid-start/v2/building-your-application/data-mutation) (`"use server"` inside
the action body, `useSubmission`) and [`"use server"`](https://v1.solidjs.com/solid-start/v2/reference/server/use-server);
Solid Router's [`action`](https://v1.solidjs.com/solid-router/reference/data-apis/action) (a form hands the action a
`FormData` for `multipart/form-data`, a `URLSearchParams` otherwise) and
[`useSubmission`](https://v1.solidjs.com/solid-router/reference/data-apis/use-submission) (`result`, `pending`);
Solid's [environment variables](https://v1.solidjs.com/configuration/environment-variables) (only `VITE_` variables
reach the browser; server code reads `process.env`); the [SolidStart site](https://start.solidjs.com/) (SolidStart
keeps working on Solid 1). **Platform source read:** on 2026-11-23, @solidjs/start 2.2.3 (`src/fns/client.ts`,
`src/fns/shared.ts` `getHeadersAndBody` and `extractBody`, `src/fns/handler.ts` `runServerFunction` and
`handleNoJS`) and @solidjs/router 0.16.3 (`src/data/events.ts`, the form submit handler; `src/data/action.ts`); on
2026-12-05, the published code of @solidjs/start 2.2.4 (the same server function code), of @solidjs/start 1.5.1
(`server-handler.js`: both form encodings parsed with `formData()`) and of @solidjs/router 1.0.3 (the same form submit
handler).

## Install

1. Create an API key on the [API keys page](https://email-validation.org/app/api-keys/) (the default permission
   **Validate addresses** is enough; a daily credit cap is wise). Put it in your server's environment as `EV_API_KEY`
   (never `VITE_EV_API_KEY`: Vite puts `VITE_` variables in the browser bundle).
2. Install it (npm takes our SDK, its one dependency, from npm):

   ```bash
   npm install @email-validation/solidstart
   ```

## Quickstart

```tsx
// src/routes/signup.tsx
import { action, redirect, useSubmission } from '@solidjs/router';
import { Show } from 'solid-js';
import { checkEmail } from '@email-validation/solidstart';

const signup = action(async (form: FormData | URLSearchParams) => {
  'use server';
  const email = await checkEmail(form); // reads the `email` field
  if (!email.ok) return { emailError: email.error };
  // a missing or blank field passes the check (email.email is null): refuse it here, on the server
  if (!email.email) return { emailError: { field: 'email', code: 'email_required', message: 'Please enter your email address.' } };
  await createAccount(email.email); // the trimmed address that was checked
  throw redirect('/welcome');
}, 'signup');

export default function Signup() {
  const submission = useSubmission(signup);
  return (
    <form action={signup} method="post">
      <input name="email" type="email" required />
      <Show when={submission.result?.emailError}>{(error) => <p role="alert">{error().message}</p>}</Show>
      <button type="submit" disabled={submission.pending}>Sign up</button>
    </form>
  );
}
```

- On SolidStart 2.x a form with the browser's default encoding hands the action a `URLSearchParams`, with JavaScript
  (the router turns the form into one) and without (SolidStart parses the posted body into one);
  `enctype="multipart/form-data"` hands it a `FormData`. On 1.x a form without JavaScript always arrives as a
  `FormData` (SolidStart 1 parses both encodings with `request.formData()`). `checkEmail()` reads either, so type the
  parameter `FormData | URLSearchParams`.
- Without JavaScript, SolidStart carries the action's result to the page in a cookie of at most 4096 bytes, as JSON:
  `{ emailError }` is about 200 bytes, so it fits. Return the error, not the whole check.
- `email.email` is the address trimmed, the value to store, so what you keep is what was checked. It is `null` when
  the field is missing or blank: that passes the check, so refuse it on the server as above. The input's `required`
  is only a hint to the browser; a request made without the form (curl, a script) skips it.

`email.error`, when the address is refused:

```json
{ "field": "email", "code": "email_invalid", "message": "This address cannot receive email. Please check it for typos.",
  "status": "invalid", "didYouMean": null }
```

`code` is `email_invalid` (or another `email_<status>` you stop), `email_unavailable` (a check that could not be made,
with `failOpen: false`) or `email_not_an_address`. `didYouMean` is our suggested correction of a likely typo (an
address: show it, never log it).

### The whole check

`checkEmail()` gives back `{ ok, email, error, checked, result, notChecked }`: `result` is our API's result (status,
reason, `did_you_mean`, `request_id`, …), `notChecked.why` says why there is none (`missing`, `not_an_address`,
`timeout`, `rate_limited`, `paused`, `api_error`, `no_api_key`, …). Plain values only, so it survives SolidStart's
serialization either way.

### Options once: `createEmailCheck()`

```ts
// src/lib/email.ts
import { createEmailCheck } from '@email-validation/solidstart';

export const checkSignupEmail = createEmailCheck({ stopStatuses: ['invalid', 'disposable'], field: 'work_email' });
```

`createEmailCheck(options)` checks the options once (a mistake throws a `TypeError` naming the option, never its
value) and returns the check: `await checkSignupEmail(form)`. Making it is harmless in a module the browser also
loads; only running it needs the server. `checkEmail(input, options)` takes the same options on each call (a mistake
rejects).

### From code: `useAction()` and `query()`

```ts
const updateEmail = action(async (input: { email: string }) => {
  'use server';
  const email = await checkEmail(input); // a plain object: its own `email` property
  if (!email.ok) return { emailError: email.error };
  // …
});

const emailLooksDeliverable = query(async (address: string) => {
  'use server';
  return (await checkEmail(address)).ok; // a string: the address itself
}, 'emailLooksDeliverable');
```

A `query()` or an action is an endpoint anyone can call: an open one that checks any address spends your credits for
whoever calls it. Keep such a query behind sign-in or your own rate limit (the daily credit cap of the key is the last
line).

## Options

| Option          | Default                     | Meaning                                                                        |
| --------------- | --------------------------- | ------------------------------------------------------------------------------ |
| `field`         | `'email'`                   | The field of a `FormData`, a `URLSearchParams` or a plain object.              |
| `malformed`     | `'refuse'`                  | A value that is there but is not an address: `'refuse'` (`email_not_an_address`) or `'pass'` (`ok: true`, `email: null`). Never sent. |
| `apiKey`        | `EV_API_KEY`                | Your secret key, or a function that returns it (read on each check).           |
| `baseUrl`       | `EV_BASE_URL`, else the US  | `US_BASE_URL` or `EU_BASE_URL` (EU data residency, the same key). `EV_BASE_URL` is read from `process.env` only: when the key comes from another place, pass `baseUrl: EU_BASE_URL` beside `apiKey` for the EU. An `EV_BASE_URL` that is set but empty or blank sends nothing (`base_url_empty`, and `failOpen` decides), never the US default. |
| `stopStatuses`  | `['invalid']`               | The statuses that refuse: `valid`, `invalid`, `catch_all`, `unknown`, `disposable`. |
| `failOpen`      | `true`                      | `false`: a check that cannot be made refuses (`email_unavailable`).            |
| `timeout`       | `5`                         | Seconds our API may spend on the check, 5 to 15.                               |
| `clientTimeout` | `8` (or `timeout` + 3)      | Seconds to wait for our whole answer, above 0, at most 60; also when the check joins one already in flight. |
| `messages`      | `MESSAGES`                  | Replaces the sentence of a refusal, by status, `unavailable` or `not_an_address`. |
| `logger`        | `console`                   | Where warning lines go (anything with `warn()`), or `false`.                   |
| `fetch`         | the global `fetch`          | A proxy, or a test's stub; used as it is.                                      |

Where the runtime has no `process.env` (Cloudflare Workers, say), pass the key as a function that reads it from your
platform's environment on each check.

**What counts as not an address:** a field sent twice (two entries), a file, any value that is not a string (a number,
an array, an object, a `Map`, a getter, which is never run), an inherited property, over 254 characters, or not shaped
`x@y` (a space or a control character inside counts). Surrounding spaces are trimmed. A missing value (no field,
`null`, a blank string) is not checked and passes.

An `unknown` our side could not finish (reason `timeout` or `internal_error`) never refuses, even with `unknown` in
`stopStatuses`. A 429 or 503 (not `key_daily_cap`) pauses the package's checks for that account for its `Retry-After`
(30 s without one, 300 s at most); checks meanwhile pass (or are refused, with `failOpen: false`).

**Privacy:** our warning lines hold codes and request ids, never the address or the key. Without JavaScript,
SolidStart itself echoes the form's fields (the address included) in its flash cookie, as for any form.

## Licence

MIT: see [LICENSE](LICENSE) (copyright Email Validation LLC).
