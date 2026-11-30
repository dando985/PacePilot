import {useCallback, useEffect, useRef, useState} from 'react';
import type {ReactNode} from 'react';

import {changePassword, deleteAccount, getCurrentAccount, logout} from '../features/account/api/auth.ts';
import {getCurrentAthleteProfile} from '../features/athlete/api/athletes.ts';
import {ApiError, setApiSession, subscribeToSessionExpiry} from '../shared/api/client.ts';

import AppSidebar from './components/AppSidebar.tsx';
import CreateAthleteProfileForm from '../features/athlete/components/CreateAthleteProfileForm.tsx';
import EditAthleteProfileForm from '../features/athlete/components/EditAthleteProfileForm.tsx';
import LoginForm from '../features/account/components/LoginForm.tsx';
import RegisterForm from '../features/account/components/RegisterForm.tsx';
import SettingsPanel from '../features/account/components/SettingsPanel.tsx';
import TrainingPlansPanel from './components/TrainingPlansPanel.tsx';

import type {AthleteProfile, ExperienceLevel, Gender} from '../features/athlete/types.ts';
import type {UserAccount} from '../features/account/types.ts';

import type {DashboardView} from './components/AppSidebar.tsx';

import './App.css';

type SessionState =
    | {status: 'loading'}
    | {status: 'anonymous'; message?: string}
    | {status: 'authenticated'; account: UserAccount}
    | {status: 'signingOut'}
    | { status: 'error'; message: string; retry: 'session' | 'logout';};

type ProfileState =
    | {status: 'loading'}
    | {status: 'success'; profile: AthleteProfile | null}
    | {status: 'error'; message: string};

type AccountAction = 'idle' | 'changing-password' | 'deleting';

const SESSION_EXPIRED_MESSAGE = 'Your session has expired. Sign in again to continue.';

const genderLabels: Record<Gender, string> = {
  MALE: 'Male',
  FEMALE: 'Female',
  NON_BINARY: 'Non-binary',
  OTHER: 'Other',
  PREFER_NOT_TO_SAY: 'Prefer not to say',
};

const experienceLabels: Record<ExperienceLevel, string> = {
  BEGINNER: 'Beginner',
  INTERMEDIATE: 'Intermediate',
  ADVANCED: 'Advanced',
};

const birthDateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeZone: 'UTC',
});

const viewTitles: Record<DashboardView, string> = {
  dashboard: 'Dashboard',
  'training-plans': 'Training plans',
  profile: 'Profile',
  settings: 'Settings',
};

export default function App() {
  const [session, setSession] = useState<SessionState>({status: 'loading'});
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [activeView, setActiveView] = useState<DashboardView>('dashboard');
  const [sessionReload, setSessionReload] = useState(0);
  const [accountAction, setAccountAction] = useState<AccountAction>('idle');

  const accountActionPending = useRef(false);
  const currentAccountId = useRef<string | null>(null);
  const expiryDuringAccountAction = useRef<string | null>(null);
  const sessionController = useRef<AbortController | null>(null);

  const showSignIn = useCallback((message?: string) => {
    sessionController.current?.abort();
    currentAccountId.current = null;

    setApiSession(null);
    setAuthMode('login');
    setActiveView('dashboard');
    setSession({status: 'anonymous', message});
  }, []);

  const handleSessionExpired = useCallback((accountId: string) => {
    if (currentAccountId.current !== accountId) {
      return;
    }

    if (accountActionPending.current) {
      // Let the account action finish before choosing the sign-in message.
      expiryDuringAccountAction.current = accountId;
      return;
    }

    showSignIn(SESSION_EXPIRED_MESSAGE);
  }, [showSignIn]);

  useEffect(
      () => subscribeToSessionExpiry(handleSessionExpired),
      [handleSessionExpired]
  );

  useEffect(() => {
    const controller = new AbortController();
    sessionController.current = controller;

    async function loadSession() {
      try {
        const account = await getCurrentAccount(controller.signal);

        if (controller.signal.aborted) {
          return;
        }

        if (account === null) {
          showSignIn(
              currentAccountId.current === null ? undefined : SESSION_EXPIRED_MESSAGE
          );
        } else {
          currentAccountId.current = account.id;
          setSession({status: 'authenticated', account});
        }
      } catch (error: unknown) {
        if (controller.signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
          return;
        }

        setSession({status: 'error', message: 'Unable to check your session. Please try again.', retry: 'session'});
      }
    }

    void loadSession();

    return () => {
      controller.abort();

      if (sessionController.current === controller) {
        sessionController.current = null;
      }
    };
  }, [sessionReload, showSignIn]);

  function handleNavigate(view: DashboardView) {
    if (accountActionPending.current) {
      return;
    }

    setActiveView(view);
  }

  function reloadSession() {
    if (accountActionPending.current) {
      return;
    }

    sessionController.current?.abort();
    setSession({status: 'loading'});
    setSessionReload((count) => count + 1);
  }

  function handleLoggedIn(account: UserAccount) {
    sessionController.current?.abort();
    currentAccountId.current = account.id;

    setApiSession(account.id);
    setAuthMode('login');
    setActiveView('dashboard');
    setSession({status: 'authenticated', account});
  }

  async function handleLogout() {
    if (accountActionPending.current) {
      return;
    }

    const accountId = currentAccountId.current;

    accountActionPending.current = true;
    expiryDuringAccountAction.current = null;
    sessionController.current?.abort();
    setSession({status: 'signingOut'});

    try {
      await logout();
      showSignIn();
    } catch {
      if (accountId !== null && expiryDuringAccountAction.current === accountId) {
        showSignIn(SESSION_EXPIRED_MESSAGE);
      } else {
        setSession({status: 'error', message: 'Unable to confirm sign-out. Please try again.', retry: 'logout'});
      }
    } finally {
      accountActionPending.current = false;
      expiryDuringAccountAction.current = null;
    }
  }

  async function performAccountChange(action: Exclude<AccountAction, 'idle'>, operation: () => Promise<void>,
                                      successMessage: string): Promise<void> {
    if (accountActionPending.current) {
      throw new Error('An account request is already in progress.');
    }

    if (session.status !== 'authenticated' || currentAccountId.current !== session.account.id) {
      throw new ApiError(401, SESSION_EXPIRED_MESSAGE);
    }

    const accountId = session.account.id;

    accountActionPending.current = true;
    expiryDuringAccountAction.current = null;
    setAccountAction(action);
    sessionController.current?.abort();

    try {
      await operation();

      if (currentAccountId.current === accountId) {
        showSignIn(successMessage);
      }
    } catch (error: unknown) {
      if (currentAccountId.current === accountId
          && ((error instanceof ApiError && error.status === 401) || expiryDuringAccountAction.current === accountId)) {
        showSignIn(SESSION_EXPIRED_MESSAGE);
      }

      throw error;
    } finally {
      accountActionPending.current = false;
      expiryDuringAccountAction.current = null;
      setAccountAction('idle');
    }
  }

  function handleChangePassword(
      currentPassword: string,
      newPassword: string
  ): Promise<void> {
    return performAccountChange(
        'changing-password',
        () => changePassword(currentPassword, newPassword),
        'Your password has been changed. Sign in again with your new password.'
    );
  }

  function handleDeleteAccount(currentPassword: string): Promise<void> {
    return performAccountChange(
        'deleting',
        () => deleteAccount(currentPassword),
        'Your account has been deleted.'
    );
  }

  function retrySessionRequest() {
    if (session.status === 'error' && session.retry === 'logout') {
      void handleLogout();
    } else {
      reloadSession();
    }
  }

  const accountBusy = accountAction !== 'idle';

  if (session.status === 'authenticated') {
    const account = session.account;

    const settingsContent = activeView === 'settings' ? (
        <SettingsPanel key={`settings:${account.id}`} email={account.email} deleting={accountAction === 'deleting'}
                       changingPassword={accountAction === 'changing-password'} onChangePassword={handleChangePassword}
                       onDeleteAccount={handleDeleteAccount}
        />
    ) : null;

    return (
        <div className="app app-shell">
          <AppSidebar email={account.email} activeView={activeView} onNavigate={handleNavigate}
                      onSignOut={() => void handleLogout()} disabled={accountBusy}
          />

          <main className="app-main" aria-labelledby="app-page-title">
            <header className="app-header">
              <div>
                <h1 id="app-page-title">{viewTitles[activeView]}</h1>
              </div>

              <div className="account-controls">
                <button type="button" onClick={reloadSession} disabled={accountBusy}>
                  Refresh
                </button>
              </div>
            </header>

            <AthleteDashboard key={account.id} accountId={account.id} activeView={activeView} onNavigate={handleNavigate}
                              onSessionExpired={handleSessionExpired} settingsContent={settingsContent}
            />
          </main>
        </div>
    );
  }

  return (
      <main className="app">
        <header className="app-header">
          <div>
            <p className="app-name">PacePilot</p>
            <h1>Find your pace.</h1>

            {session.status === 'anonymous' && session.message && (<p role="status">{session.message}</p>)}
          </div>
        </header>

        {session.status === 'loading' && (<p role="status">Checking your session...</p>)}

        {session.status === 'signingOut' && (<p role="status">Signing out...</p>)}

        {session.status === 'error' && (
            <section>
              <p role="alert">{session.message}</p>

              <button type="button" onClick={retrySessionRequest}>
                {session.retry === 'logout' ? 'Retry sign out' : 'Retry'}
              </button>
            </section>
        )}

        {session.status === 'anonymous' && (
            authMode === 'login' ? (
                <LoginForm onLoggedIn={handleLoggedIn} onShowRegistration={() => setAuthMode('register')}/>)
                : (<RegisterForm onShowLogin={() => setAuthMode('login')}/>)
        )}
      </main>
  );
}

function AthleteDashboard(
    props: {accountId: string; activeView: DashboardView; onNavigate: (view: DashboardView) => void;
      onSessionExpired: (accountId: string) => void; settingsContent: ReactNode;}
) {
  const [profileState, setProfileState] = useState<ProfileState>({status: 'loading'});
  const [reloadCount, setReloadCount] = useState(0);
  const [editing, setEditing] = useState(false);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);

  const showSettings = props.activeView === 'settings';

  useEffect(() => {
    if (showSettings || profileState.status !== 'loading') {
      return;
    }

    const controller = new AbortController();

    async function loadProfile() {
      try {
        const profile = await getCurrentAthleteProfile(controller.signal);

        if (!controller.signal.aborted) {
          setProfileState({status: 'success', profile});
        }
      } catch (error: unknown) {
        if (controller.signal.aborted) {
          return;
        }

        if (error instanceof ApiError && error.status === 401) {
          props.onSessionExpired(props.accountId);
          return;
        }

        setProfileState({status: 'error', message: 'Unable to load your athlete profile. Please try again.'});
      }
    }

    void loadProfile();

    return () => controller.abort();
  }, [props.accountId, props.onSessionExpired, reloadCount, showSettings, profileState.status]);

  function reloadProfile() {
    setEditing(false);
    setProfileMessage(null);
    setProfileState({status: 'loading'});
    setReloadCount((count) => count + 1);
  }

  function handleProfileUpdated(profile: AthleteProfile) {
    setProfileState({status: 'success', profile});
    setEditing(false);
    setProfileMessage(`Updated profile for ${profile.displayName}.`);
  }

  const profile = profileState.status === 'success' ? profileState.profile : null;

  return (
      <section className="athlete-dashboard" aria-label="Athlete dashboard">
        {showSettings && profile === null && props.settingsContent}

        {!showSettings && profileState.status === 'loading' && (<p role="status">Loading your athlete profile...</p>)}

        {!showSettings && profileState.status === 'error' && (
            <div>
              <p role="alert">{profileState.message}</p>

              <button type="button" onClick={reloadProfile}>
                Retry profile
              </button>
            </div>
        )}

        {!showSettings
            && profileState.status === 'success'
            && profile === null
            && (
                props.activeView === 'profile' ? (
                    <CreateAthleteProfileForm onCreated={reloadProfile}/>
                ) : (
                    <section className="profile-setup">
                      <h2>Create your athlete profile</h2>
                      <p>
                        Add your athlete details to start building training
                        plans and recording workouts.
                      </p>

                      <button type="button" onClick={() => props.onNavigate('profile')}>
                        Set up profile
                      </button>
                    </section>
                )
            )}

        {profile !== null && (
            <TrainingPlansPanel key={`training-plans:${profile.id}`} athleteId={profile.id} activeView={props.activeView}
                                settingsContent={props.settingsContent}
            >
              {profileMessage !== null && (<p role="status" className="profile-update-message">{profileMessage}</p>)}

              <article className="profile-card">
                <h2>{profile.displayName}</h2>

                <p>
                  Birth date
                  <br/>
                  <strong>
                    <time dateTime={profile.birthDate}>
                      {birthDateFormatter.format(
                          new Date(`${profile.birthDate}T00:00:00Z`)
                      )}
                    </time>
                  </strong>
                </p>

                <p>
                  Weight
                  <br/>
                  <strong>
                    {profile.weight}{' '}
                    {profile.weightUnit === 'KILOGRAMS' ? 'kg' : 'lb'}
                  </strong>
                </p>

                <p>
                  Gender
                  <br/>
                  <strong>{genderLabels[profile.gender]}</strong>
                </p>

                <p>
                  Experience
                  <br/>
                  <strong>
                    {experienceLabels[profile.experienceLevel]}
                  </strong>
                </p>

                {!editing && (
                    <div className="profile-card-actions">
                      <button type="button" onClick={() => {setProfileMessage(null);setEditing(true);}}>
                        Edit profile
                      </button>
                    </div>
                )}
              </article>

              {editing && (
                  <EditAthleteProfileForm key={`edit-profile:${profile.id}`} profile={profile} onUpdated={handleProfileUpdated}
                                          onCancel={() => setEditing(false)}
                  />
              )}
            </TrainingPlansPanel>
        )}
      </section>
  );
}