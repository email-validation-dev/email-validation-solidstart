import { type ValidationResult } from '@email-validation/sdk';
export type { ValidationResult } from '@email-validation/sdk';
export declare const US_BASE_URL: string;
export declare const EU_BASE_URL: string;
export declare const USER_AGENT = "email-validation-solidstart/1.1.10 (email-validation-js/1.3.2)";
/** Our five public statuses. */
export type Status = 'valid' | 'invalid' | 'catch_all' | 'unknown' | 'disposable';
export declare const STATUSES: readonly Status[];
/** The statuses that refuse a value unless `stopStatuses` says otherwise: only a definite `invalid`. */
export declare const DEFAULT_STOP_STATUSES: readonly Status[];
export declare const MEMO_TTL_S = 600;
export declare const MEMO_ENTRIES = 500;
/** The refusals whose sentence `messages` can replace. */
export type MessageKind = Status | 'unavailable' | 'not_an_address';
export declare const MESSAGES: Readonly<Record<MessageKind, string>>;
/**
 * Why there is no result:
 * - `missing`, `not_an_address`: nothing to check (no value, or one not shaped like an address); nothing is sent or
 *   logged, and the value passes;
 * - `no_api_key`, `base_url_not_allowed`, `base_url_empty`: the settings;
 * - `timeout`, `network_error`: no answer from our API in time, or no connection;
 * - `rate_limited`: a 429 or 503 answer (checks pause until its Retry-After); `paused`: a check during that pause;
 * - `api_error`: any other error answer (`code` holds ours, e.g. `insufficient_credits`, `unauthorized`,
 *   `forbidden`, `key_daily_cap`, `internal_error`);
 * - `unexpected_response`: a redirect, or a 2xx answer that is not a result;
 * - `internal_error`: an unexpected error inside the check.
 */
export type NotCheckedReason = 'missing' | 'not_an_address' | 'no_api_key' | 'base_url_not_allowed' | 'base_url_empty' | 'timeout' | 'network_error' | 'rate_limited' | 'paused' | 'api_error' | 'unexpected_response' | 'internal_error';
export interface NotChecked {
    readonly why: NotCheckedReason;
    /** Our API's error code, when it answered with one. */
    readonly code: string | null;
    /** The HTTP status of our API's answer, when there was one. */
    readonly httpStatus: number | null;
    /** Our API's request id, when there was one. */
    readonly requestId: string | null;
    /** The Retry-After of a 429 or 503 answer, in seconds. */
    readonly retryAfterSeconds: number | null;
}
/** What a check gives back. */
export interface EmailValidationOutcome {
    /** True when our API answered with a result. */
    readonly checked: boolean;
    /** True when the value is refused. */
    readonly stopped: boolean;
    /** The API's result, or null when there is none. */
    readonly result: ValidationResult | null;
    /** Why there is no result, or null when there is one. */
    readonly notChecked: NotChecked | null;
}
/** Where warning lines go: `console` (the default), or anything with `warn(message)`. */
export interface WarnLogger {
    warn(message: string): unknown;
}
/** The options of the check (`checkEmail()`, `createEmailCheck()`). */
export interface EmailRuleOptions {
    /**
     * Your secret API key, or a function that returns it (read on each check). Default: `EV_API_KEY` from the
     * environment (`process.env`), read on each check. Server only: never give this key to browser code.
     */
    apiKey?: string | (() => string | undefined);
    /** `US_BASE_URL` (default) or `EU_BASE_URL` (EU data residency, the same key). Default: `EV_BASE_URL`, else US. */
    baseUrl?: string;
    /** The statuses that refuse the value. Default `['invalid']`; `[]` refuses nothing. */
    stopStatuses?: readonly Status[];
    /** A check that cannot be made lets the value pass (default `true`); `false` refuses it (`email_unavailable`). */
    failOpen?: boolean;
    /** Seconds our API may spend on the check, 5 to 15. Default 5. */
    timeout?: number;
    /** Seconds to wait for our answer, body included, above 0, at most 60. Default 8, or `timeout` + 3 when more. */
    clientTimeout?: number;
    /** Replaces the sentence of a refusal, by kind. */
    messages?: Partial<Record<MessageKind, string>>;
    /** Where the warning lines go. Default `console`; `false` logs nothing. */
    logger?: false | WarnLogger;
    /** The `fetch` used to call our API (a proxy, or a test's stub). Default: the global `fetch`. Used as it is. */
    fetch?: typeof globalThis.fetch;
}
export interface EmailRuleConfig {
    readonly apiKey: string | (() => string | undefined) | undefined;
    readonly baseUrl: string | undefined;
    readonly stop: readonly Status[];
    readonly failOpen: boolean;
    readonly timeout: number;
    readonly clientTimeoutMs: number;
    readonly messages: Readonly<Record<MessageKind, string>>;
    readonly logger: WarnLogger | null;
    readonly fetch: typeof globalThis.fetch | undefined;
}
/** What a refused value carries: the sentence and our facts, never the address or the key. */
export interface EmailRefusal {
    /** `email_<status>` or `email_unavailable` (a check that could not be made, with `failOpen: false`). */
    readonly code: string;
    /** One of `MESSAGES` (or yours). */
    readonly message: string;
    /** The result's status, or null when there is no result. */
    readonly status: Status | null;
    /** The result's reason (e.g. `no_mailbox`), or null. */
    readonly reason: string | null;
    /** The API's suggested correction of a likely typo, or null: an address, so personal data. */
    readonly didYouMean: string | null;
    /** Our API's request id, or null. */
    readonly requestId: string | null;
}
export declare function typeError(where: string, what: string): never;
/** The options argument: nothing, or a plain object. */
export declare function optionsObject(options: unknown, where: string): Record<string, unknown>;
/**
 * The options checked and filled in once, when the check is made (`createEmailCheck()`, at module load usually). A
 * mistake throws a TypeError then, instead of letting addresses through unchecked. The messages name the option, never its value.
 */
export declare function configure(o: Record<string, unknown>, where: string): EmailRuleConfig;
/** Our US or EU origin, or a loopback http origin; null for anything else. */
export declare function allowedOrigin(value: unknown): string | null;
/** No value: undefined, null or a blank string (an optional field left empty). */
export declare function isMissing(value: unknown): boolean;
/** The trimmed address, or null for a value that is not shaped like one (not a string, `x@y`, 254 characters). */
export declare function addressOf(value: unknown): string | null;
/** Forgets every remembered answer, check in flight and pause (for tests; not part of the package's exports). */
export declare function resetSharedChecks(): void;
/**
 * The check of one helper: its options and its own SDK clients; the memo, the checks in flight and the
 * pause are the package's shared ones (`SharedChecks`).
 */
export declare class Checker {
    #private;
    readonly config: EmailRuleConfig;
    constructor(config: EmailRuleConfig);
    /**
     * Checks a value: nothing there, or a value not shaped like an address, passes with nothing sent; an address
     * answered in the last ten minutes, or being checked right now, for the same account and timeout is not sent again,
     * whichever checker sent it. Never rejects.
     */
    outcome(value: unknown): Promise<EmailValidationOutcome>;
    /** One line to the logger; a logger that throws or rejects never breaks a validation. */
    warn(line: string): void;
}
/** The transport the SDK gets: the configured origin only, the package's User-Agent, redirects never followed. */
export declare function taggedFetch(origin: string, base: typeof globalThis.fetch | undefined): typeof globalThis.fetch;
/** The refusal of a stopped outcome, or null when the value passes. */
export declare function refusalFor(cfg: EmailRuleConfig, outcome: EmailValidationOutcome): EmailRefusal | null;
