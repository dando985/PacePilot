// Centralized API client for making requests to the backend API.
// This module provides a single function, `apiRequest`, which handles making HTTP requests and processing responses, including error handling.

const API_BASE_URL = '/api';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS', 'TRACE']);

const SESSION_EXPIRED_MESSAGE = 'Your session has expired. Sign in again to continue.';

type ApiRequestOptions = Omit<RequestInit, 'body' | 'credentials'> & {body?: unknown; authRequired?: boolean;};

type CsrfToken = {headerName: string; token: string};

type ApiSession = {
    accountId: string;
    expired: boolean;
};

type RequestContext = {
    authRequired: boolean;
    session: ApiSession | null;
    signal?: AbortSignal | null;
};

type SessionExpiryListener = (accountId: string) => void;

const sessionExpiryListeners = new Set<SessionExpiryListener>();
let currentSession: ApiSession | null = null;


export class ApiError extends Error {
    readonly status: number;

    constructor(status: number, message: string) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
    }
}

export function setApiSession(accountId: string | null): void {
    if (accountId === null) {
        currentSession = null;}
    else if (currentSession === null || currentSession.accountId !== accountId || currentSession.expired) {
        currentSession = {accountId, expired: false};
    }
}

export function subscribeToSessionExpiry(listener: SessionExpiryListener): () => void {
    sessionExpiryListeners.add(listener);

    return () => {sessionExpiryListeners.delete(listener);};
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
    // Destructure the options to separate the body and headers (renamed to providedHeaders) from other request options.
    const {body, headers: providedHeaders, authRequired = true, ...requestOptions} = options;

    const context: RequestContext = {authRequired, session: currentSession, signal: requestOptions.signal};

    ensureActiveRequest(context);
    const method = (requestOptions.method ?? 'GET').toUpperCase();
    const headers = new Headers(providedHeaders);

    if (!headers.has('Accept')) {
        headers.set('Accept', 'application/json, application/problem+json');
    }

    let requestBody: string | undefined;

    if (body instanceof URLSearchParams) {
        requestBody = body.toString();

        if (!headers.has('Content-Type')) {
            headers.set('Content-Type', 'application/x-www-form-urlencoded;charset=UTF-8');
        }
    } else if (body !== undefined) {
        requestBody = JSON.stringify(body);

        if (!headers.has('Content-Type')) {
            headers.set('Content-Type', 'application/json');
        }
    }

    if (!SAFE_METHODS.has(method)) {
        const csrf = await getCsrfToken(context);
        headers.set(csrf.headerName, csrf.token);
    }

    ensureActiveRequest(context);

    const response = await fetch(`${API_BASE_URL}${path}`, {
        ...requestOptions,
        method,
        credentials: 'same-origin',
        headers,
        body: requestBody,
    });

    ensureCurrentRequest(context);

    if (!response.ok) {
        throw await createApiError(response, context);
    }

    if (response.status === 204) {
        return undefined as T;
    }

    const data: T = await response.json();
    ensureCurrentRequest(context);

    return data;
}

async function getCsrfToken(context: RequestContext): Promise<CsrfToken> {
    const response = await fetch(`${API_BASE_URL}/auth/csrf`, {
        credentials: 'same-origin',     // lets browser send the session cookie through existing /api proxy
        cache: 'no-store',
        signal: context.signal,
        headers: {Accept: 'application/json'}
    });

    ensureCurrentRequest(context);

    if (!response.ok) {
        throw await createApiError(response, context);
    }

    const data: unknown = await response.json();
    ensureCurrentRequest(context);

    if (!isRecord(data)
        || typeof data.headerName !== 'string'
        || data.headerName.trim().length === 0
        || typeof data.token !== 'string'
        || data.token.trim().length === 0) {
        throw new Error('The server returned an invalid CSRF token.');
    }

    return {headerName: data.headerName, token: data.token};
}

async function createApiError(response: Response, context: RequestContext): Promise<ApiError> {
    const message = await readErrorMessage(response);
    ensureCurrentRequest(context);

    if (context.authRequired) {
        const expired = context.session?.expired === true || response.status === 401
            || (response.status === 403 && await hasSessionExpired(context));

        ensureCurrentRequest(context);

        if (expired || context.session?.expired) {
            notifySessionExpiry(context.session);

            return new ApiError(401, SESSION_EXPIRED_MESSAGE);
        }
    }

    return new ApiError(response.status, message);
}

async function hasSessionExpired(context: RequestContext): Promise<boolean> {
    let response: Response;

    try {
        response = await fetch(`${API_BASE_URL}/auth/me`, {
            credentials: 'same-origin',
            cache: 'no-store',
            signal: context.signal,
            headers: {Accept: 'application/json'},
        });
    } catch (error: unknown) {
        ensureCurrentRequest(context);

        if (error instanceof Error && error.name === 'AbortError') {
            throw error;
        }

        return false;
    }

    ensureCurrentRequest(context);

    return response.status === 401;
}

function ensureCurrentRequest(context: RequestContext): void {
    context.signal?.throwIfAborted();

    if (context.authRequired && context.session !== currentSession) {
        throw new DOMException('The session changed before the request completed.', 'AbortError');
    }
}

function ensureActiveRequest(context: RequestContext): void {
    ensureCurrentRequest(context);

    if (context.authRequired && context.session?.expired) {
        throw new ApiError(401, SESSION_EXPIRED_MESSAGE);
    }
}

function notifySessionExpiry(session: ApiSession | null): void {
    if (session === null || session !== currentSession || session.expired) {
        return;
    }

    // Let an in-flight password change or deletion finish before auth state clears.
    session.expired = true;

    for (const listener of [...sessionExpiryListeners]) {
        listener(session.accountId);
    }
}

async function readErrorMessage(response: Response): Promise<string> {
    const fallback = `Request failed with status ${response.status}.`;

    try {
        // Attempt to parse the response body as JSON.
        const data: unknown = await response.json();

        // Ensure the response data is an object before attempting to access its properties.
        if (!isRecord(data)) {
            return fallback;
        }

        // Check for common error fields in the response data and return the first non-empty string found.
        for (const field of ['detail', 'message', 'title', 'error']) {
            const value = data[field];

            if (typeof value === 'string' && value.trim().length > 0) {
                return value;
            }
        }

        // If no specific error message is found, return the fallback message.
        return fallback;
    } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') {
            throw error;
        }

        return fallback;
    }
}

// Type guard to check if a value is a record (object) with string keys and unknown values.
function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}