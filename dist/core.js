// email-validation.org for SolidStart: the check itself, with no Solid in it (solidstart.ts reads the address from what
// a server function is handed and turns the outcome into a result a form can show). It calls our API through the
// official JavaScript SDK (`@email-validation/sdk`), which builds the request, keeps the key out of every error, never
// follows a redirect and bounds each attempt as a whole, also with a `fetch` that ignores its abort signal.
//
// One `POST /v1/validate` per address, never retried: every check of the package (`checkEmail()` and each
// `createEmailCheck()`) shares the answers of the last ten minutes (500 addresses at most) and the checks in flight,
// per account (origin and key) and API timeout, and the pause after a 429 or 503, per account. A check that joins one
// in flight still waits no longer than its own `clientTimeout`. A check that cannot be made (our API slow, down, out
// of credits, rate limited, a wrong key) lets the value pass unless `failOpen` is false (fail open). One warning line
// for such a check, with our error code and request id, never the address or the key.
//
// Web standards only (fetch, URL, Headers, AbortSignal), and no Solid at run time. Started from the check of our hapi
// package, kept as this package's own copy so each package installs on its own.
import { DEFAULT_BASE_URL, EmailValidation, EU_BASE_URL as SDK_EU_BASE_URL, SDK_VERSION, EmailValidationError as SdkError, } from '@email-validation/sdk';
import { VERSION } from './version.js';
export const US_BASE_URL = DEFAULT_BASE_URL;
export const EU_BASE_URL = SDK_EU_BASE_URL;
export const USER_AGENT = `email-validation-solidstart/${VERSION} (email-validation-js/${SDK_VERSION})`;
export const STATUSES = Object.freeze(['valid', 'invalid', 'catch_all', 'unknown', 'disposable']);
/** The statuses that refuse a value unless `stopStatuses` says otherwise: only a definite `invalid`. */
export const DEFAULT_STOP_STATUSES = Object.freeze(['invalid']);
// `unknown` results that mean our side could not finish the check, not something about the address: they never refuse
// a value, even when `unknown` is in `stopStatuses`, and are never remembered.
const OUR_SIDE_REASONS = ['timeout', 'internal_error'];
// The key goes to our two API origins only; plain http only to this machine (a local stand-in for tests).
const LOOPBACK_ORIGIN = /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/;
// Clearly not an address (no `@`, two of them, a space, a control character or an invisible format character such as
// a zero-width space, a soft hyphen or a direction override anywhere): nothing is sent.
const ADDRESS_SHAPE = /^[^@\s\p{Cc}\p{Cf}]+@[^@\s\p{Cc}\p{Cf}]+$/u;
const MAX_ADDRESS_LENGTH = 254;
// After a 429 or 503 (not `key_daily_cap`) without Retry-After no check is sent for this long; a longer Retry-After
// is cut to MAX_PAUSE_S.
const DEFAULT_PAUSE_S = 30;
const MAX_PAUSE_S = 300;
// Answers a rule remembers, so validating the same address again (a second field, a second validate, a form that
// validates on every submit) sends nothing.
export const MEMO_TTL_S = 600;
export const MEMO_ENTRIES = 500;
// SDK clients kept per (origin, key): one in a normal app; a rotated key adds one, and the oldest goes past this many.
const MAX_CLIENTS = 4;
export const MESSAGES = Object.freeze({
    invalid: 'This address cannot receive email. Please check it for typos.',
    disposable: 'Please use a permanent email address, not a disposable one.',
    catch_all: 'We could not confirm that this address can receive email. Please use another address.',
    unknown: 'We could not confirm that this address can receive email. Please try again or use another address.',
    valid: 'Please use a different email address.',
    unavailable: 'We could not check this address right now. Please try again in a moment.',
    // `malformed: 'refuse'`: a value that is there but is not an address
    not_an_address: 'Please enter a valid email address.',
});
export function typeError(where, what) {
    throw new TypeError(`${where}: ${what}`);
}
/** An own property that is set: an inherited value is never used (never an unchecked `fetch` with the key). */
function own(o, key) {
    return Object.hasOwn(o, key) && o[key] !== undefined;
}
/** The options argument: nothing, or a plain object. */
export function optionsObject(options, where) {
    if (options === undefined)
        return {};
    if (options === null || typeof options !== 'object' || Array.isArray(options)) {
        typeError(where, 'options must be an object');
    }
    return options;
}
/**
 * The options checked and filled in once, when the check is made (`createEmailCheck()`, at module load usually). A
 * mistake throws a TypeError then, instead of letting addresses through unchecked. The messages name the option, never its value.
 */
export function configure(o, where) {
    if (own(o, 'apiKey') && typeof o.apiKey !== 'string' && typeof o.apiKey !== 'function') {
        typeError(where, 'apiKey must be a string or a function that returns one');
    }
    if (own(o, 'baseUrl') && allowedOrigin(o.baseUrl) === null) {
        typeError(where, `baseUrl must be ${US_BASE_URL} or ${EU_BASE_URL} (plain http only to localhost, 127.0.0.1 or [::1])`);
    }
    let stop = DEFAULT_STOP_STATUSES;
    if (own(o, 'stopStatuses')) {
        const list = o.stopStatuses;
        if (!Array.isArray(list))
            typeError(where, `stopStatuses must be an array of statuses: ${STATUSES.join(', ')}`);
        const wrong = list.filter((s) => !STATUSES.includes(s));
        if (wrong.length > 0) {
            typeError(where, `stopStatuses: ${wrong.map((s) => JSON.stringify(s)).join(', ')} is not a status (${STATUSES.join(', ')})`);
        }
        stop = Object.freeze([...new Set(list)]);
    }
    if (own(o, 'failOpen') && typeof o.failOpen !== 'boolean')
        typeError(where, 'failOpen must be true or false');
    const timeout = own(o, 'timeout') ? o.timeout : 5;
    if (typeof timeout !== 'number' || !Number.isInteger(timeout) || timeout < 5 || timeout > 15) {
        typeError(where, 'timeout must be a whole number of seconds, 5 to 15');
    }
    // a few seconds above the API's timeout, so a slow check comes back `unknown` (free) instead of failing open
    const clientTimeout = own(o, 'clientTimeout') ? o.clientTimeout : Math.max(8, timeout + 3);
    if (typeof clientTimeout !== 'number' || !(clientTimeout > 0) || clientTimeout > 60) {
        typeError(where, 'clientTimeout must be a number of seconds above 0, at most 60');
    }
    const messages = { ...MESSAGES };
    if (own(o, 'messages')) {
        if (o.messages === null || typeof o.messages !== 'object')
            typeError(where, 'messages must be an object');
        for (const [kind, text] of Object.entries(o.messages)) {
            if (!Object.hasOwn(MESSAGES, kind)) {
                typeError(where, `messages: ${JSON.stringify(kind)} is not one of ${Object.keys(MESSAGES).join(', ')}`);
            }
            if (typeof text !== 'string' || text.trim() === '') {
                typeError(where, `messages.${kind} must be a non-empty string`);
            }
            messages[kind] = text;
        }
    }
    let logger = console;
    if (own(o, 'logger')) {
        const given = o.logger;
        if (given === false)
            logger = null;
        else if (given === null || typeof given !== 'object' || typeof given.warn !== 'function') {
            typeError(where, 'logger must be false or an object with a warn(message) method');
        }
        else
            logger = given;
    }
    if (own(o, 'fetch') && typeof o.fetch !== 'function')
        typeError(where, 'fetch must be a function');
    return Object.freeze({
        apiKey: own(o, 'apiKey') ? o.apiKey : undefined,
        baseUrl: own(o, 'baseUrl') ? (allowedOrigin(o.baseUrl) ?? undefined) : undefined,
        stop,
        failOpen: own(o, 'failOpen') ? o.failOpen : true,
        timeout,
        clientTimeoutMs: Math.round(clientTimeout * 1000),
        messages: Object.freeze(messages),
        logger,
        fetch: own(o, 'fetch') ? o.fetch : undefined,
    });
}
/** Our US or EU origin, or a loopback http origin; null for anything else. */
export function allowedOrigin(value) {
    if (typeof value !== 'string')
        return null;
    const origin = value.trim().replace(/\/+$/, '');
    if (origin === US_BASE_URL || origin === EU_BASE_URL || LOOPBACK_ORIGIN.test(origin))
        return origin;
    return null;
}
/** No value: undefined, null or a blank string (an optional field left empty). */
export function isMissing(value) {
    return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
}
/** The trimmed address, or null for a value that is not shaped like one (not a string, `x@y`, 254 characters). */
export function addressOf(value) {
    if (typeof value !== 'string')
        return null;
    const email = value.trim();
    return email.length <= MAX_ADDRESS_LENGTH && ADDRESS_SHAPE.test(email) ? email : null;
}
/** A setting from the environment (`EV_API_KEY`, `EV_BASE_URL`), where the runtime has `process.env`. */
function env(name) {
    const p = globalThis.process;
    const value = p?.env?.[name];
    return typeof value === 'string' ? value : undefined;
}
/**
 * Work several calls share while it runs, by key. Cloudflare Workers drop a request's open work when the request ends
 * or its caller hangs up, and such work never ends: so each has a time after which it does not count, and nobody waits
 * for it longer. Newer versions of that runtime tell whoever waits at once, with an error: that work counts no more.
 */
class SharedWork {
    #entries = new Map();
    #now;
    constructor(now = () => Date.now()) {
        this.#now = now;
    }
    /** The work for `key` that runs now, if any. */
    get(key) {
        for (const [each, { until }] of this.#entries)
            if (this.#now() >= until)
                this.#entries.delete(each);
        return this.#entries.get(key);
    }
    /** What `shared` answers; undefined: nothing by its end (or by `end`, the caller's own), or dropped by the runtime. */
    async answer(shared, end = Number.POSITIVE_INFINITY) {
        const left = Math.min(shared.until, end) - this.#now();
        let timer;
        // no time left: only an answer that is there already
        const late = left <= 0
            ? undefined
            : new Promise((resolve) => {
                timer = setTimeout(() => resolve(undefined), Math.ceil(left));
            });
        try {
            return await Promise.race([shared.work, late]);
        }
        catch (error) {
            // its own failure is everybody's; any other error is the runtime's, about work it dropped
            if (shared.failed)
                throw error;
            for (const [key, each] of this.#entries)
                if (each === shared)
                    this.#entries.delete(key);
            return undefined;
        }
        finally {
            clearTimeout(timer);
        }
    }
    /** Shares `work` until it ends, at most until `until` (the longest it may take). Answers `work`. */
    add(key, until, work) {
        const shared = { work, until };
        this.#entries.set(key, shared);
        const done = () => {
            if (this.#entries.get(key) === shared)
                this.#entries.delete(key);
        };
        void work.then(done, () => {
            shared.failed = true;
            done();
        });
        return work;
    }
}
/**
 * What every check of this package shares, whichever helper makes it: the answers of the last ten minutes (500
 * addresses at most), the checks in flight and the pause after a 429 or 503. The memo and the checks in flight are
 * keyed by origin, key, the API timeout and the address, the pause by origin and key, so two helpers (an action's and
 * a query's) send one request for one address, and one account's answers or pause never reach another. What a check decides from an answer (`stopStatuses`, `failOpen`) stays each checker's own.
 */
class SharedChecks {
    memo = new Map();
    inFlight = new SharedWork();
    /** When each account's pause ends, by `${origin} ${apiKey}`. */
    pausedUntil = new Map();
}
let shared = new SharedChecks();
/** Forgets every remembered answer, check in flight and pause (for tests; not part of the package's exports). */
export function resetSharedChecks() {
    shared = new SharedChecks();
}
/**
 * The key of an answer: the address with its domain in lower case (the local part's case may name another mailbox, so it
 * stays as it is). A domain that then holds a final sigma or is not in NFC keeps a key of its own: as typed, with a space.
 */
function memoKey(email) {
    const at = email.lastIndexOf('@') + 1;
    const domain = email.slice(at).toLowerCase();
    const own = domain.includes('\u03c2') || domain !== domain.normalize('NFC');
    return email.slice(0, at) + (own ? `${email.slice(at)} ` : domain);
}
/**
 * The check of one helper: its options and its own SDK clients; the memo, the checks in flight and the
 * pause are the package's shared ones (`SharedChecks`).
 */
export class Checker {
    config;
    #clients = new Map();
    constructor(config) {
        this.config = config;
    }
    /**
     * Checks a value: nothing there, or a value not shaped like an address, passes with nothing sent; an address
     * answered in the last ten minutes, or being checked right now, for the same account and timeout is not sent again,
     * whichever checker sent it. Never rejects.
     */
    async outcome(value) {
        if (isMissing(value))
            return notChecked('missing', {}, false);
        const email = addressOf(value);
        if (email === null)
            return notChecked('not_an_address', {}, false);
        let sent;
        try {
            sent = await this.#sendOnce(email);
        }
        catch {
            // Nothing in #send throws on purpose; if something does, the validation is not held up by it.
            sent = this.#unfinished('internal_error', {});
        }
        if ('result' in sent) {
            const r = sent.result;
            const stopped = this.config.stop.includes(r.status) && !(r.status === 'unknown' && OUR_SIDE_REASONS.includes(r.reason));
            return Object.freeze({ checked: true, stopped, result: r, notChecked: null });
        }
        return notChecked(sent.why, sent.details, !this.config.failOpen);
    }
    /** The origin and key of this check, read before any lookup: the memo, the checks in flight and the pause use both. */
    #account() {
        const cfg = this.config;
        let given;
        try {
            given = typeof cfg.apiKey === 'function' ? cfg.apiKey() : (cfg.apiKey ?? env('EV_API_KEY'));
        }
        catch {
            given = undefined;
        }
        const apiKey = typeof given === 'string' ? given.trim() : '';
        // printable ASCII without spaces, as the SDK and the Authorization header need
        if (!/^[\x21-\x7e]+$/.test(apiKey))
            return { why: 'no_api_key' };
        const envBase = env('EV_BASE_URL');
        // a present but empty or blank EV_BASE_URL is a mistake, never the US default: nothing is sent
        if (cfg.baseUrl === undefined && envBase !== undefined && envBase.trim() === '')
            return { why: 'base_url_empty' };
        const origin = cfg.baseUrl ?? (envBase === undefined ? US_BASE_URL : allowedOrigin(envBase));
        if (origin === null)
            return { why: 'base_url_not_allowed' };
        return { origin, apiKey };
    }
    async #sendOnce(email) {
        const account = this.#account();
        if ('why' in account)
            return this.#unfinished(account.why, {});
        const { origin, apiKey } = account;
        const id = `${origin} ${apiKey}`;
        const store = shared;
        const key = `${id} ${this.config.timeout} ${memoKey(email)}`;
        const kept = store.memo.get(key);
        if (kept !== undefined) {
            if (kept.expires > Date.now())
                return kept.sent;
            store.memo.delete(key);
        }
        // A check already in flight (started by any helper of the package, maybe with a longer `clientTimeout`) is awaited
        // no longer than this checker's own `clientTimeout`: past it this check is a `timeout`, and the request in flight
        // goes on (its answer is still remembered for the next check).
        const end = Date.now() + this.config.clientTimeoutMs;
        for (let shared = store.inFlight.get(key); shared; shared = store.inFlight.get(key)) {
            const sent = await store.inFlight.answer(shared, end);
            if (sent)
                return sent;
            if (Date.now() >= end)
                return this.#unfinished('timeout', {});
        }
        if (Date.now() < (store.pausedUntil.get(id) ?? 0))
            return this.#unfinished('paused', {}, true);
        // the answer is remembered inside the chain, before the check leaves the in-flight map: a check that starts in
        // between finds one or the other, never neither
        return store.inFlight.add(key, Date.now() + this.config.clientTimeoutMs + 1000, this.#send(email, origin, apiKey, id, store).then((sent) => remember(store, key, sent)));
    }
    /** One `POST /v1/validate` through the SDK, never retried; a 429 or 503 pauses the account `id`. */
    async #send(email, origin, apiKey, id, store) {
        let result;
        try {
            result = await this.#client(origin, apiKey).validate(email, { timeout: this.config.timeout });
        }
        catch (err) {
            return this.#failed(err, apiKey, id, store);
        }
        // a 2xx that is not a result (the SDK does not give its exact status, so none is claimed)
        if (!isResult(result))
            return this.#unfinished('unexpected_response', {});
        // frozen: every request served from the memo gets this object, so no handler can change what the next one sees
        return { result: deepFreeze(keyFree(result, apiKey)) };
    }
    /** The SDK client for this origin and key, made once: one attempt (no retries), the whole answer within clientTimeout. */
    #client(origin, apiKey) {
        const id = `${origin} ${apiKey}`;
        const known = this.#clients.get(id);
        if (known)
            return known;
        const client = new EmailValidation({
            apiKey,
            baseUrl: origin,
            timeoutMs: this.config.clientTimeoutMs,
            maxRetries: 0,
            fetch: taggedFetch(origin, this.config.fetch),
        });
        if (this.#clients.size >= MAX_CLIENTS)
            this.#clients.delete(this.#clients.keys().next().value);
        this.#clients.set(id, client);
        return client;
    }
    /** An SDK error (or anything else thrown) as a check that could not be made. */
    #failed(err, apiKey, id, store) {
        if (!(err instanceof SdkError))
            return this.#unfinished('internal_error', {});
        const status = err.status;
        if (err.code === 'timeout')
            return this.#unfinished('timeout', {});
        // a redirect hidden by the runtime (status 0) or one a custom fetch followed
        if (status === 0 && err.code === 'unexpected_response')
            return this.#unfinished('unexpected_response', {});
        // no connection (or an abort we did not ask for)
        if (status === 0)
            return this.#unfinished('network_error', {});
        // the SDK's own code for an answer without our error envelope (an error page in front of our API, a 3xx)
        const code = err.code === 'unexpected_response' ? null : err.code;
        const details = { code, httpStatus: status, requestId: requestIdOf(err.requestId, apiKey) };
        if ((status === 429 || status === 503) && code !== 'key_daily_cap') {
            const after = err.retryAfterS;
            const pause = Math.min(after === null ? DEFAULT_PAUSE_S : after, MAX_PAUSE_S);
            const now = Date.now();
            // ended pauses go, so the map holds only the accounts paused right now
            for (const [account, until] of store.pausedUntil)
                if (until <= now)
                    store.pausedUntil.delete(account);
            store.pausedUntil.set(id, now + pause * 1000);
            return this.#unfinished('rate_limited', { ...details, retryAfterSeconds: after });
        }
        return this.#unfinished(status >= 200 && status < 400 ? 'unexpected_response' : 'api_error', details);
    }
    /** A check that could not be made: one warning line (not for `paused`); `failOpen` decides the outcome. */
    #unfinished(why, details, quiet = false) {
        if (!quiet) {
            const parts = [
                `code=${details.code ?? 'none'}`,
                `http=${details.httpStatus ?? 'none'}`,
                `request_id=${details.requestId ?? 'none'}`,
            ];
            this.warn(`email-validation: the address was not checked (${why}); it was ${this.config.failOpen ? 'let through (fail open)' : 'refused (fail closed)'} [${parts.join(' ')}]`);
        }
        return { why, details };
    }
    /** One line to the logger; a logger that throws or rejects never breaks a validation. */
    warn(line) {
        const logger = this.config.logger;
        if (!logger)
            return;
        try {
            const returned = logger.warn(line);
            // an async logger's rejection is handled too, never left unhandled
            if (returned && typeof returned.then === 'function') {
                returned.then(undefined, () => undefined);
            }
        }
        catch {
            // a broken logger never breaks the validation
        }
    }
}
/** The transport the SDK gets: the configured origin only, the package's User-Agent, redirects never followed. */
export function taggedFetch(origin, base) {
    const allowed = new URL(origin).origin;
    return (input, init = {}) => {
        const url = new URL(input instanceof Request ? input.url : String(input));
        if (url.origin !== allowed) {
            return Promise.reject(new TypeError('email-validation: refusing to send the API key to another host'));
        }
        const headers = new Headers(init.headers);
        headers.set('user-agent', USER_AGENT);
        // called on its own, as the developer passed it, never as a method of anything of ours
        const send = base ?? globalThis.fetch;
        return send(url, { ...init, headers, redirect: 'manual' });
    };
}
/**
 * Results only: not an `unknown` our side could not finish (it may finish next time), not a check that could not be
 * made (the next request tries again).
 */
function remember(store, key, sent) {
    if ('result' in sent && !(sent.result.status === 'unknown' && OUR_SIDE_REASONS.includes(sent.result.reason))) {
        if (store.memo.size >= MEMO_ENTRIES)
            store.memo.delete(store.memo.keys().next().value);
        store.memo.set(key, { expires: Date.now() + MEMO_TTL_S * 1000, sent });
    }
    return sent;
}
/** The value and everything in it frozen (a parsed JSON answer: plain objects and arrays). */
function deepFreeze(value) {
    if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
        Object.freeze(value);
        for (const inner of Object.values(value))
            deepFreeze(inner);
    }
    return value;
}
/** True when `text` holds 12 or more characters of the key in a row: such a value is never kept. */
function sharesKey(text, key) {
    const run = 12;
    if (key.length < run)
        return key !== '' && text.includes(key);
    for (let i = 0; i + run <= key.length; i++)
        if (text.includes(key.slice(i, i + run)))
            return true;
    return false;
}
/** A request id of our shape (`req_` and letters or digits), else null. */
function requestIdOf(value, key) {
    return typeof value === 'string' && /^req_[A-Za-z0-9]{1,60}$/.test(value) && !sharesKey(value, key) ? value : null;
}
/** A copy of a value without any string or name that holds a run of the key (dropped from objects and arrays). */
function withoutKey(value, key) {
    if (typeof value === 'string')
        return sharesKey(value, key) ? undefined : value;
    if (Array.isArray(value))
        return value.map((v) => withoutKey(v, key)).filter((v) => v !== undefined);
    if (value === null || typeof value !== 'object')
        return value;
    const copy = {};
    for (const [name, v] of Object.entries(value)) {
        if (sharesKey(name, key))
            continue; // a name can quote the key too
        const kept = withoutKey(v, key);
        if (kept !== undefined)
            copy[name] = kept;
    }
    return copy;
}
/**
 * The API's result without anything that quotes the key (a broken or hostile proxy in front of our API): such a
 * field is dropped, the reason kept only in our shape and the request id only as ours.
 */
function keyFree(result, key) {
    const copy = withoutKey(result, key);
    copy.reason = typeof copy.reason === 'string' && /^[a-z_]{1,64}$/.test(copy.reason) ? copy.reason : '';
    if (copy.request_id !== undefined) {
        const id = requestIdOf(copy.request_id, key);
        if (id === null)
            delete copy.request_id;
        else
            copy.request_id = id;
    }
    if (copy.did_you_mean === undefined && result.did_you_mean !== undefined)
        copy.did_you_mean = null;
    return copy;
}
/** A 200 that is really a result: an object with one of the five public statuses. */
function isResult(value) {
    return (value !== null &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        STATUSES.includes(value.status));
}
function notChecked(why, details, stopped) {
    return Object.freeze({
        checked: false,
        stopped,
        result: null,
        notChecked: Object.freeze({
            why,
            code: details.code ?? null,
            httpStatus: details.httpStatus ?? null,
            requestId: details.requestId ?? null,
            retryAfterSeconds: details.retryAfterSeconds ?? null,
        }),
    });
}
/** The refusal of a stopped outcome, or null when the value passes. */
export function refusalFor(cfg, outcome) {
    if (!outcome.stopped)
        return null;
    const r = outcome.result;
    const kind = r ? r.status : 'unavailable';
    return Object.freeze({
        code: `email_${kind}`,
        message: cfg.messages[kind],
        status: r ? r.status : null,
        reason: r && typeof r.reason === 'string' ? r.reason : null,
        didYouMean: r && typeof r.did_you_mean === 'string' ? r.did_you_mean : null,
        requestId: r ? (typeof r.request_id === 'string' ? r.request_id : null) : (outcome.notChecked?.requestId ?? null),
    });
}
