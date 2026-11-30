import {useId, useRef, useState} from 'react';

import {ApiError} from '../../../shared/api/client.ts';

function isPasswordTooLong(password: string): boolean {
    return password.length > 72 || new TextEncoder().encode(password).length > 72;
}

export default function SettingsPanel(
    props: {
        email: string;
        deleting: boolean;
        changingPassword: boolean;
        onChangePassword: (currentPassword: string, newPassword: string) => Promise<void>;
        onDeleteAccount: (currentPassword: string) => Promise<void>;
    }
) {
    const id = useId();
    const [passwordError, setPasswordError] = useState<string | null>(null);
    const [deleteError, setDeleteError] = useState<string | null>(null);

    const pending = useRef(false);
    const busy = props.deleting || props.changingPassword;

    async function handlePasswordChange(form: HTMLFormElement) {
        if (pending.current || busy || !form.reportValidity()) {
            return;
        }

        const data = new FormData(form);
        const currentPassword = String(data.get('currentPassword') ?? '');
        const newPassword = String(data.get('newPassword') ?? '');
        const confirmNewPassword = String(data.get('confirmNewPassword') ?? '');

        if (!currentPassword) {
            setPasswordError('Enter your current password.');
            return;
        }

        if (isPasswordTooLong(currentPassword)) {
            setPasswordError('The current password is too long. Check that you entered it correctly.');
            return;
        }

        if (!newPassword.trim()) {
            setPasswordError('Enter a new password.');
            return;
        }

        if (newPassword.length < 6) {
            setPasswordError('New password must contain at least 6 characters.');
            return;
        }

        if (isPasswordTooLong(newPassword)) {
            setPasswordError('New password is too long. Some characters, such as emoji, take more space. Try a shorter password.');
            return;
        }

        if (newPassword !== confirmNewPassword) {
            setPasswordError('New passwords do not match.');
            return;
        }

        if (newPassword === currentPassword) {
            setPasswordError('The new password must be different from the current password.');
            return;
        }

        pending.current = true;
        setPasswordError(null);
        setDeleteError(null);

        try {
            await props.onChangePassword(currentPassword, newPassword);
        } catch (error: unknown) {
            setPasswordError(
                error instanceof ApiError
                    ? error.message
                    : 'Unable to confirm the password change. Refresh the page. If you are signed out, try signing in with your new password.'
            );
            return;
        } finally {
            pending.current = false;
        }

        form.reset();
    }

    async function handleDeleteAccount(form: HTMLFormElement) {
        if (pending.current || busy || !form.reportValidity()) {
            return;
        }

        const data = new FormData(form);
        const currentPassword = String(data.get('currentPassword') ?? '');

        if (!currentPassword) {
            setDeleteError('Enter your current password.');
            return;
        }

        if (isPasswordTooLong(currentPassword)) {
            setDeleteError(
                'The current password is too long. Check that you entered it correctly.'
            );
            return;
        }

        const confirmed = window.confirm(
            `Permanently delete the PacePilot account for ${props.email}?\n\n`
            + 'Your athlete profile, training plans, scheduled workouts, and workout logs '
            + 'will be permanently deleted. This cannot be undone.'
        );

        if (!confirmed) {
            return;
        }

        pending.current = true;
        setPasswordError(null);
        setDeleteError(null);

        try {
            await props.onDeleteAccount(currentPassword);
        } catch (error: unknown) {
            setDeleteError(
                error instanceof ApiError
                    ? error.message
                    : 'Unable to confirm account deletion. Refresh the page to check your account status before trying again.'
            );
            return;
        } finally {
            pending.current = false;
        }

        form.reset();
    }

    return (
        <section className="settings-panel" aria-labelledby={`${id}-heading`}>
            <header className="settings-panel-header">
                <h2 id={`${id}-heading`}>Account settings</h2>
                <p>Manage your sign-in details and account data.</p>
            </header>

            <form className="account-password-form" aria-labelledby={`${id}-password-heading`}
                  aria-describedby={`${id}-password-notice`}
                  aria-busy={props.changingPassword}
                  onSubmit={(event) => {
                      event.preventDefault();
                      void handlePasswordChange(event.currentTarget);
                  }}
            >
                <h3 id={`${id}-password-heading`}>Change password</h3>

                <p id={`${id}-password-notice`}>
                    Changing your password signs you out on all devices.
                    Sign in again with your new password.
                </p>

                {passwordError !== null && (
                    <p role="alert">{passwordError}</p>
                )}

                <fieldset disabled={busy}>
                    <legend>Password details</legend>

                    <p>
                        <label>
                            Account email
                            <input name="email" type="email" value={props.email} autoComplete="username"
                                   autoCapitalize="none" spellCheck={false} readOnly
                            />
                        </label>
                    </p>

                    <p>
                        <label>
                            Current password
                            <input name="currentPassword" type="password" autoComplete="current-password"
                                   autoCapitalize="none" spellCheck={false} maxLength={72} required
                            />
                        </label>
                    </p>

                    <p>
                        <label>
                            New password
                            <input name="newPassword" type="password" autoComplete="new-password" autoCapitalize="none"
                                   spellCheck={false} aria-describedby={`${id}-password-help`} minLength={6}
                                   maxLength={72} required
                            />
                        </label>

                        <small id={`${id}-password-help`}>
                            Use 6 to 72 characters.
                        </small>
                    </p>

                    <p>
                        <label>
                            Confirm new password
                            <input name="confirmNewPassword" type="password" autoComplete="new-password" autoCapitalize="none"
                                   spellCheck={false} maxLength={72} required
                            />
                        </label>
                    </p>
                </fieldset>

                <button type="submit" disabled={busy}>
                    {props.changingPassword ? 'Changing password...' : 'Change password'}
                </button>

                {props.changingPassword && (<p role="status">Changing your password...</p>)}
            </form>

            <form className="account-delete-form" aria-labelledby={`${id}-delete-heading`}
                  aria-describedby={`${id}-delete-warning`} aria-busy={props.deleting}
                  onSubmit={(event) => {
                      event.preventDefault();void handleDeleteAccount(event.currentTarget);
                  }}
            >
                <h3 id={`${id}-delete-heading`}>Delete account</h3>

                <p id={`${id}-delete-warning`} className="settings-delete-warning">
                    Permanently delete your account, athlete profile, training
                    plans, scheduled workouts, and workout logs, including their
                    recorded measurements and notes. This cannot be undone.
                </p>

                {deleteError !== null && (<p role="alert">{deleteError}</p>)}

                <fieldset disabled={busy}>
                    <legend>Confirm your identity</legend>

                    <p>
                        <label>
                            Account email
                            <input name="email" type="email" value={props.email} autoComplete="username"
                                   autoCapitalize="none" spellCheck={false} readOnly
                            />
                        </label>
                    </p>

                    <p>
                        <label>
                            Current password
                            <input name="currentPassword" type="password" autoComplete="current-password"
                                   autoCapitalize="none" spellCheck={false} maxLength={72} required
                            />
                        </label>
                    </p>
                </fieldset>

                <button type="submit" className="danger-button" disabled={busy}>
                    {props.deleting ? 'Deleting account...' : 'Delete account'}
                </button>

                {props.deleting && (<p role="status">Deleting your account...</p>)}
            </form>
        </section>
    );
}