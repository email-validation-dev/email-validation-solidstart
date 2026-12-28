// email-validation.org for SolidStart: checks the address a server function is handed, and answers with a plain
// result a form can show.
//
//   const signup = action(async (form: FormData | URLSearchParams) => {
//     'use server';
//     const email = await checkEmail(form);
//     if (!email.ok) return { emailError: email.error };
//     …
//   }, 'signup');
//
// What a server function can be handed, read from @solidjs/start 2.2.3's server function client and handler
// (`fns/client.ts`, `fns/handler.ts`, `fns/shared.ts` `extractBody`) and the form submission of @solidjs/router 0.16.3
// (`data/events.ts`; the same in 2.0's `data/action.ts`):
// - a `<form action={signup} method="post">` without JavaScript posts to the function itself: SolidStart hands it a
//   `URLSearchParams` for the browser's default `application/x-www-form-urlencoded` body, a `FormData` for
//   `enctype="multipart/form-data"`;
// - the same form with JavaScript: the router hands the action `new URLSearchParams(formData)` unless the form is
//   multipart (then the `FormData`), and SolidStart sends that on as it is;
// - `useAction(signup)(value)`, a `query()` or a direct call: whatever was passed (a string, a plain object), through
//   seroval, so any value at all from a crafted request.
// A field sent twice is two entries (`getAll()`), a file input is a `File` entry, and a plain object's field may be any
// value. Each of those is "not an address" here, never a guess at which one to check.
//
// Nothing of Solid is imported: the helper runs wherever the server function runs (Node.js, Deno, Bun, Workers).
import { addressOf, Checker, configure, isMissing, optionsObject, refusalFor, typeError, } from './core.js';
/** The field read from a `FormData`, a `URLSearchParams` or a plain object unless `field` says otherwise. */
export const DEFAULT_FIELD = 'email';
/** `[object FormData]` and the like: also true for a `FormData` of another realm or polyfill. */
function tagOf(value) {
    return Object.prototype.toString.call(value).slice(8, -1);
}
/** An object literal or a null-prototype object (what seroval and `JSON.parse` give), not a class instance. */
function isPlainObject(value) {
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
}
/**
 * The value at `field` in what the server function was handed. A string is the value itself; a `FormData` or
 * `URLSearchParams` gives its one entry (none: missing; two or more: malformed); a plain object its own data property
 * (a getter is never run: malformed). Anything else (an array, a number, a `Map`, a `File`) is malformed.
 */
export function valueAt(input, field) {
    if (input === undefined || input === null || typeof input === 'string')
        return { value: input };
    if (typeof input !== 'object')
        return { malformed: true };
    const tag = tagOf(input);
    if (tag === 'FormData' || tag === 'URLSearchParams') {
        let all;
        try {
            all = input.getAll(field);
        }
        catch {
            return { malformed: true };
        }
        if (!Array.isArray(all))
            return { malformed: true };
        if (all.length === 0)
            return { value: undefined };
        return all.length === 1 ? { value: all[0] } : { malformed: true };
    }
    if (Array.isArray(input) || !isPlainObject(input))
        return { malformed: true };
    const own = Object.getOwnPropertyDescriptor(input, field);
    if (own === undefined)
        return { value: undefined };
    return 'value' in own ? { value: own.value } : { malformed: true };
}
function inBrowser() {
    const g = globalThis;
    return typeof g.window !== 'undefined' && typeof g.document !== 'undefined';
}
function fieldError(field, code, message, r) {
    return Object.freeze({
        field,
        code,
        message,
        status: r ? r.status : null,
        didYouMean: r && typeof r.did_you_mean === 'string' ? r.did_you_mean : null,
    });
}
function settle(cfg, field, email, outcome) {
    const refusal = refusalFor(cfg, outcome);
    return Object.freeze({
        ok: refusal === null,
        email,
        error: refusal === null ? null : fieldError(field, refusal.code, refusal.message, outcome.result),
        checked: outcome.checked,
        result: outcome.result,
        notChecked: outcome.notChecked,
    });
}
const NOTHING_TO_CHECK = (why) => Object.freeze({ why, code: null, httpStatus: null, requestId: null, retryAfterSeconds: null });
/**
 * Makes the check once, with its options checked now (a mistake throws a TypeError naming the option, never its value).
 * Making it is harmless anywhere, also in a module the browser loads; running it in a browser throws, as it needs the
 * secret key.
 */
export function createEmailCheck(options) {
    const where = 'createEmailCheck';
    const o = optionsObject(options, where);
    const has = (key) => Object.hasOwn(o, key) && o[key] !== undefined;
    const field = has('field') ? o.field : DEFAULT_FIELD;
    if (typeof field !== 'string' || field === '')
        typeError(where, 'field must be a non-empty string');
    const malformed = has('malformed') ? o.malformed : 'refuse';
    if (malformed !== 'refuse' && malformed !== 'pass')
        typeError(where, "malformed must be 'refuse' or 'pass'");
    const checker = new Checker(configure(o, where));
    const cfg = checker.config;
    return async (input) => {
        if (inBrowser()) {
            throw new TypeError('email-validation: checkEmail runs on the server only (inside a "use server" function), never in the browser.');
        }
        const found = valueAt(input, field);
        const value = 'value' in found ? found.value : undefined;
        if ('value' in found && isMissing(value)) {
            return Object.freeze({
                ok: true,
                email: null,
                error: null,
                checked: false,
                result: null,
                notChecked: NOTHING_TO_CHECK('missing'),
            });
        }
        const email = 'value' in found ? addressOf(value) : null;
        if (email === null) {
            // There but not an address: a field sent twice or a file would otherwise reach code that turns it into a
            // string (a template literal, many database drivers) and store an address that was never checked.
            const refuse = malformed === 'refuse';
            return Object.freeze({
                ok: !refuse,
                email: null,
                error: refuse ? fieldError(field, 'email_not_an_address', cfg.messages.not_an_address, null) : null,
                checked: false,
                result: null,
                notChecked: NOTHING_TO_CHECK('not_an_address'),
            });
        }
        return settle(cfg, field, email, await checker.outcome(email));
    };
}
let defaultCheck;
/**
 * Checks the address in what a server function was handed: a `FormData` or `URLSearchParams` (its `email` field), a
 * plain object (its own `email` property), or the address as a string. Server only: call it inside a `"use server"`
 * function, an `action()` or a `query()` that runs on the server.
 *
 * - A missing value (none, a blank string) answers `ok: true` with `email: null` and nothing sent: your own validation
 *   decides whether the field is required.
 * - A value that is there but is not an address (a field sent twice, a file, a number, not shaped `x@y`) answers
 *   `ok: false` with `email_not_an_address`, nothing sent (`malformed: 'pass'` lets it through as `email: null`).
 * - Refuses only a definite `invalid` by default (`stopStatuses`), fails open (`failOpen: false` refuses with
 *   `email_unavailable`), sends one request per address (answers kept ten minutes, checks in flight shared by every
 *   helper of the package, per account) and never retries.
 *
 * With options, they are checked on each call (a mistake rejects with a TypeError); `createEmailCheck(options)` checks
 * them once instead.
 */
export async function checkEmail(input, options) {
    if (options === undefined) {
        defaultCheck ??= createEmailCheck();
        return defaultCheck(input);
    }
    return createEmailCheck(options)(input);
}
