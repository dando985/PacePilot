import {ApiError, apiRequest, setApiSession} from '../shared/api/client.ts';

import type {LoginRequest, RegisterAccountRequest, UserAccount} from '../features/account/types';

let sessionChangeVersion = 0;

export async function getCurrentAccount(signal: AbortSignal | null = null): Promise<UserAccount | null> {
    const version = sessionChangeVersion;

    try {
        const account = await apiRequest<UserAccount>('/auth/me', {signal, cache: 'no-store', authRequired: false,});

        ensureCurrentSessionCheck(version, signal);
        setApiSession(account.id);

        return account;
    } catch (error: unknown) {
        ensureCurrentSessionCheck(version, signal);

        if (error instanceof ApiError && error.status === 401) {
            setApiSession(null);
            return null;
        }

        throw error;
    }
}

export function registerAccount(request: RegisterAccountRequest): Promise<UserAccount> {
    return apiRequest<UserAccount>('/auth/register', {method: 'POST', body: request, authRequired: false});
}

export function login(request: LoginRequest): Promise<void> {
    return runSessionChange(() => apiRequest<void>('/auth/login', {
        method: 'POST', body: new URLSearchParams({email: request.email, password: request.password}), authRequired: false}));
}

export function logout(): Promise<void> {
    return runSessionChange(async () => {
        try {
            await apiRequest<void>('/auth/logout', {method: 'POST', authRequired: false});
        } catch (error: unknown) {
            if (error instanceof ApiError && error.status === 401) {
                return;
            }

            throw error;
        }
    });
}

export function changePassword(currentPassword: string, newPassword: string): Promise<void> {
    return runSessionChange(() => apiRequest<void>('/auth/password', {
        method: 'PUT', body: {currentPassword, newPassword}}));
}

export function deleteAccount(currentPassword: string): Promise<void> {
    return runSessionChange(() => apiRequest<void>('/auth/me', {
        method: 'DELETE', body: {currentPassword}}));
}

// clears client session tracking after success and prevents older session checks from overwriting newer authentication state
async function runSessionChange(action: () => Promise<void>): Promise<void> {
    sessionChangeVersion += 1;

    try {
        await action();
        setApiSession(null);
    } finally {
        sessionChangeVersion += 1;
    }
}

function ensureCurrentSessionCheck(version: number, signal: AbortSignal | null): void {
    signal?.throwIfAborted();

    if (version !== sessionChangeVersion) {
        throw new DOMException('The account session changed before the session check completed.', 'AbortError');
    }
}