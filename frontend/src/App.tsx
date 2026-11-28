import {useCallback, useEffect, useRef, useState} from 'react';
import type {ReactNode} from 'react';

import {deleteAccount, getCurrentAccount, logout} from './api/auth';
import {getCurrentAthleteProfile} from './api/athletes';
import {ApiError} from './api/client';

import AppSidebar from './components/AppSidebar';
import CreateAthleteProfileForm from './components/CreateAthleteProfileForm';
import EditAthleteProfileForm from './components/EditAthleteProfileForm';
import LoginForm from './components/LoginForm';
import RegisterForm from './components/RegisterForm';
import SettingsPanel from './components/SettingsPanel';
import TrainingPlansPanel from './components/TrainingPlansPanel';

import type {AthleteProfile, ExperienceLevel, Gender, UserAccount} from './api/types';
import type {DashboardView} from './components/AppSidebar';

import './App.css';

type SessionState =
    | {status: 'loading'}
    | {status: 'anonymous'; message?: string}
    | {status: 'authenticated'; account: UserAccount}
    | {status: 'signingOut'}
    | {status: 'error'; message: string; retry: 'session' | 'logout';};

type ProfileState =
    | {status: 'loading'}
    | {status: 'success'; profile: AthleteProfile | null}
    | {status: 'error'; message: string};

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
  const [deletingAccount, setDeletingAccount] = useState(false);

  const accountActionPending = useRef(false);
  const sessionController = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    sessionController.current = controller;

    async function loadSession() {
      try {
        const account = await getCurrentAccount(controller.signal);

        if (!controller.signal.aborted) {
          setSession(account === null ? {status: 'anonymous'} : {status: 'authenticated', account});
        }
      } catch {
        if (!controller.signal.aborted) {
          setSession({status: 'error', message: 'Unable to check your session. Please try again.', retry: 'session'});
        }
      }
    }

    void loadSession();

    return () => {
      controller.abort();

      if (sessionController.current === controller) {
        sessionController.current = null;
      }
    };
  }, [sessionReload]);

  const handleSessionExpired = useCallback((accountId: string) => {
    if (accountActionPending.current) {
      return;
    }

    setSession((current) => {
      if (current.status === 'authenticated' && current.account.id === accountId) {
        return {status: 'anonymous', message: 'Your session has expired. Sign in again to continue.'};
      }

      return current;
    });
  }, []);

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
    setAuthMode('login');
    setActiveView('dashboard');
    setSession({status: 'authenticated', account});
  }

  async function handleLogout() {
    if (accountActionPending.current) {
      return;
    }

    accountActionPending.current = true;
    sessionController.current?.abort();
    setSession({status: 'signingOut'});

    try {
      await logout();

      setAuthMode('login');
      setActiveView('dashboard');
      setSession({status: 'anonymous'});
    } catch {
      setSession({status: 'error', message: 'Unable to confirm sign-out. Please try again.', retry: 'logout'});
    } finally {
      accountActionPending.current = false;
    }
  }

  async function handleDeleteAccount(currentPassword: string) {
    if (accountActionPending.current) {
      throw new Error('An account request is already in progress.');
    }

    if (session.status !== 'authenticated') {
      throw new ApiError(401, 'Your session has expired. Sign in again to continue.');
    }

    const accountId = session.account.id;

    accountActionPending.current = true;
    setDeletingAccount(true);
    sessionController.current?.abort();

    try {
      await deleteAccount(currentPassword);
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 401) {
        setAuthMode('login');
        setActiveView('dashboard');

        setSession((current) =>
            current.status === 'authenticated'
            && current.account.id === accountId
                ? {status: 'anonymous', message: 'Your session has expired. Sign in again to continue.'} : current
        );
      }

      throw error;
    } finally {
      accountActionPending.current = false;
      setDeletingAccount(false);
    }

    setAuthMode('login');
    setActiveView('dashboard');

    setSession((current) =>
        current.status === 'authenticated'
        && current.account.id === accountId ? {status: 'anonymous', message: 'Your account has been deleted.'} : current
    );
  }

  function retrySessionRequest() {
    if (session.status === 'error' && session.retry === 'logout') {
      void handleLogout();
    } else {
      reloadSession();
    }
  }

  if (session.status === 'authenticated') {
    const account = session.account;

    const settingsContent = activeView === 'settings' ? (
        <SettingsPanel key={`settings:${account.id}`} email={account.email} deleting={deletingAccount}
                       onDeleteAccount={handleDeleteAccount}
        />
    ) : null;

    return (
        <div className="app app-shell">
          <AppSidebar email={account.email} activeView={activeView} onNavigate={handleNavigate}
                      onSignOut={() => void handleLogout()}
                      disabled={deletingAccount}
          />

          <main className="app-main" aria-labelledby="app-page-title">
            <header className="app-header">
              <div>
                <h1 id="app-page-title">{viewTitles[activeView]}</h1>
              </div>

              <div className="account-controls">
                <button
                    type="button"
                    onClick={reloadSession}
                    disabled={deletingAccount}
                >
                  Refresh
                </button>
              </div>
            </header>

            <AthleteDashboard key={account.id} accountId={account.id} activeView={activeView} onNavigate={handleNavigate}
                              onSessionExpired={handleSessionExpired}
                              settingsContent={settingsContent}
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

            {session.status === 'anonymous' && session.message && (
                <p role="status">{session.message}</p>
            )}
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
                <LoginForm onLoggedIn={handleLoggedIn} onShowRegistration={() => setAuthMode('register')}/>
            ) : (<RegisterForm onShowLogin={() => setAuthMode('login')}/>)
        )}
      </main>
  );
}

function AthleteDashboard(
    props: { accountId: string; activeView: DashboardView; onNavigate: (view: DashboardView) => void;
      onSessionExpired: (accountId: string) => void; settingsContent: ReactNode;
    }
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
            && profile === null && (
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
              {profileMessage !== null && (
                  <p role="status" className="profile-update-message">
                    {profileMessage}
                  </p>
              )}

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
                  <strong>{experienceLabels[profile.experienceLevel]}</strong>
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