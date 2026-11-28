import {useId, useRef, useState} from 'react';

import {ApiError} from '../api/client';

export default function SettingsPanel(props: {email: string; deleting: boolean; onDeleteAccount: (currentPassword: string) => Promise<void>;}) {
    const id = useId();
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const pending = useRef(false);

    async function handleSubmit(form: HTMLFormElement) {
        if (pending.current || props.deleting || !form.reportValidity()) {
            return;
        }

        const data = new FormData(form);
        const currentPassword = String(data.get('currentPassword') ?? '');

        if (!currentPassword) {
            setErrorMessage('Enter your current password.');
            return;
        }

        if (currentPassword.length > 72 || new TextEncoder().encode(currentPassword).length > 72) {
            setErrorMessage('The current password is too long. Check that you entered it correctly.');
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
        setErrorMessage(null);

        try {
            await props.onDeleteAccount(currentPassword);
        } catch (error: unknown) {
            setErrorMessage(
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
                <p>Manage your PacePilot account.</p>
            </header>

            <form className="account-delete-form" aria-labelledby={`${id}-delete-heading`} aria-describedby={`${id}-delete-warning`}
                  aria-busy={props.deleting}
                  onSubmit={(event) => {
                      event.preventDefault();
                      void handleSubmit(event.currentTarget);
                  }}
            >
                <h3 id={`${id}-delete-heading`}>Delete account</h3>

                <p id={`${id}-delete-warning`} className="settings-delete-warning">
                    Permanently delete your account, athlete profile, training
                    plans, scheduled workouts, and workout logs, including their
                    recorded measurements and notes. This cannot be undone.
                </p>

                {errorMessage !== null && (
                    <p role="alert">{errorMessage}</p>
                )}

                <fieldset disabled={props.deleting}>
                    <legend>Confirm your identity</legend>

                    <p>
                        <label>
                            Account email
                            <input name="email" type="email" value={props.email} autoComplete="username" autoCapitalize="none"
                                   spellCheck={false}
                                   readOnly
                            />
                        </label>
                    </p>

                    <p>
                        <label>
                            Current password
                            <input name="currentPassword" type="password" autoComplete="current-password" autoCapitalize="none"
                                   spellCheck={false} maxLength={72} required
                            />
                        </label>
                    </p>
                </fieldset>

                <button type="submit" className="danger-button" disabled={props.deleting}>
                    {props.deleting ? 'Deleting account...' : 'Delete account'}
                </button>

                {props.deleting && (<p role="status">Deleting your account...</p>)}
            </form>
        </section>
    );
}