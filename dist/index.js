// email-validation.org for SolidStart: `checkEmail()` (and `createEmailCheck()`), a server-only helper that checks the
// address a `"use server"` function, an `action()` or a `query()` is handed (a FormData, URLSearchParams, a plain
// object or a string) and answers with a plain result the form can show.
export { DEFAULT_STOP_STATUSES, EU_BASE_URL, MEMO_ENTRIES, MEMO_TTL_S, MESSAGES, STATUSES, US_BASE_URL, USER_AGENT, } from './core.js';
export { checkEmail, createEmailCheck, DEFAULT_FIELD, } from './solidstart.js';
export { VERSION } from './version.js';
