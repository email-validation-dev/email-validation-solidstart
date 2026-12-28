import { type EmailRuleOptions, type NotChecked, type Status, type ValidationResult } from './core.ts';
/** The field read from a `FormData`, a `URLSearchParams` or a plain object unless `field` says otherwise. */
export declare const DEFAULT_FIELD = "email";
/** The options of `checkEmail()` and `createEmailCheck()`: the check's, and where the address is. */
export interface EmailCheckOptions extends EmailRuleOptions {
    /** The field holding the address in a `FormData`, a `URLSearchParams` or a plain object. Default `'email'`. */
    field?: string;
    /**
     * A value that is there but is not an address: a field sent twice, a file, a number or an object, over 254
     * characters, not shaped `x@y` (a space or a control character inside counts). `'refuse'` (default) answers
     * `ok: false` with `email_not_an_address`; `'pass'` answers `ok: true` with `email: null`, for your own validation
     * to decide. Never sent either way (no credit).
     */
    malformed?: 'refuse' | 'pass';
}
/** What the form shows next to the field: return it from the action (`{ emailError: check.error }`). */
export interface EmailFieldError {
    /** The field it is about (the `field` option). */
    readonly field: string;
    /** `email_<status>`, `email_unavailable` (fail closed) or `email_not_an_address`. */
    readonly code: string;
    /** The sentence for the person: one of `MESSAGES`, or yours from `messages`. */
    readonly message: string;
    /** Our status, or null when there is no result. */
    readonly status: Status | null;
    /** The API's suggested correction of a likely typo (`…@gmail.com`), or null: an address, so show it, never log it. */
    readonly didYouMean: string | null;
}
/** What a check gives back: plain values only, so it survives SolidStart's serialization and its no-JS flash cookie. */
export interface EmailCheck {
    /** False when the address is refused: show `error`, and do not go on with it. */
    readonly ok: boolean;
    /**
     * The trimmed address, whenever the value is one (checked or not, as when the check failed open): the value to store,
     * so what you keep is what was checked. Null for a missing value or one that is not an address.
     */
    readonly email: string | null;
    /** Why the address is refused (when `ok` is false), else null. */
    readonly error: EmailFieldError | null;
    /** True when our API answered with a result. */
    readonly checked: boolean;
    /** Our API's result, or null when there is none. */
    readonly result: ValidationResult | null;
    /** Why there is no result (`missing`, `not_an_address`, `timeout`, `rate_limited`, …), or null when there is one. */
    readonly notChecked: NotChecked | null;
}
/** A check made once with its options: `const check = createEmailCheck(options); await check(form)`. */
export type EmailCheckFn = (input: unknown) => Promise<EmailCheck>;
/** What was found where the address should be. */
type Found = {
    readonly value: unknown;
} | {
    readonly malformed: true;
};
/**
 * The value at `field` in what the server function was handed. A string is the value itself; a `FormData` or
 * `URLSearchParams` gives its one entry (none: missing; two or more: malformed); a plain object its own data property
 * (a getter is never run: malformed). Anything else (an array, a number, a `Map`, a `File`) is malformed.
 */
export declare function valueAt(input: unknown, field: string): Found;
/**
 * Makes the check once, with its options checked now (a mistake throws a TypeError naming the option, never its value).
 * Making it is harmless anywhere, also in a module the browser loads; running it in a browser throws, as it needs the
 * secret key.
 */
export declare function createEmailCheck(options?: EmailCheckOptions): EmailCheckFn;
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
export declare function checkEmail(input: unknown, options?: EmailCheckOptions): Promise<EmailCheck>;
export {};
