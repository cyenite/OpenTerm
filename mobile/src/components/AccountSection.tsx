import { useState, type FormEvent } from 'react';
import { syncKindInfo, syncProgressLabel, syncResolutions, syncStatuses, type SyncAttention, type SyncMethod, type SyncMethods, type SyncResolutionChoice, type SyncView } from '../../../shared/sync';
import { useStore } from '../../../src/lib/store';
import { canSync, forgetSyncedRecords, requestSync, syncState } from '../sync';
import { Icon } from './Icon';

const selectView = (state: { view: SyncView | null }) => state.view;

const formatWhen = (time: number | null) => time ? new Date(time).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'never';

function useAction() {
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const run = async <M extends SyncMethod>(method: M, params: SyncMethods[M][0]): Promise<string | null> => {
    setIsBusy(true);
    setError(null);
    const failure = await requestSync(method, params);
    setIsBusy(false);
    setError(failure);
    return failure;
  };
  return { error, isBusy, run };
}

interface ErrorLineProps {
  readonly error: string | null;
}

function ErrorLine({ error }: ErrorLineProps) {
  return error ? <p className="account-error" role="alert">{error}</p> : null;
}

interface PasswordResetProps {
  readonly initialEmail: string;
  readonly onDone: (email: string) => void;
}

function PasswordReset({ initialEmail, onDone }: PasswordResetProps) {
  const { error, isBusy, run } = useAction();
  const [email, setEmail] = useState(initialEmail);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const isReady = email.trim().includes('@');
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!isReady || isBusy) return;
    if (await run('sync.sendPasswordReset', { email: email.trim() }) === null) setSentTo(email.trim());
  };
  if (sentTo) {
    return (
      <div className="account-form">
        <p className="account-lead" role="status">If an account uses <b>{sentTo}</b>, a reset link is on its way. Open it, choose a new password on the page it opens, then sign in here with the new password.</p>
        <button type="button" className="primary-button tap" onClick={() => onDone(sentTo)}>Back to sign in</button>
      </div>
    );
  }
  return (
    <form className="account-form" onSubmit={(event) => void submit(event)}>
      <p className="account-lead">Enter your account's email to get a link for choosing a new password.</p>
      <label className="field-label">
        Email
        <input className="note-field" type="email" inputMode="email" value={email} autoComplete="username" autoCapitalize="none" spellCheck={false} onChange={(event) => setEmail(event.target.value)} />
      </label>
      <button type="submit" className="primary-button tap" aria-disabled={isBusy || !isReady}>{isBusy ? 'Sending…' : 'Send reset link'}</button>
      <button type="button" className="text-button tap" onClick={() => onDone(email.trim())}>Back to sign in</button>
      <ErrorLine error={error} />
    </form>
  );
}

interface GoogleWaitingProps {
  readonly view: SyncView;
}

function GoogleWaiting({ view }: GoogleWaitingProps) {
  const { error, isBusy, run } = useAction();
  return (
    <div className="account-form">
      <p className="account-lead" role="status">Finish signing in with Google in the browser. OpenTerm Charts opens again when you are done.</p>
      <button type="button" className="secondary-button tap" aria-disabled={isBusy} onClick={() => void run('sync.cancel', {})}>Cancel</button>
      <ErrorLine error={error ?? view.error} />
    </div>
  );
}

interface SignInFormProps {
  readonly view: SyncView;
  readonly isReconnect?: boolean;
}

function SignInForm({ view, isReconnect = false }: SignInFormProps) {
  const { error, isBusy, run } = useAction();
  const [isNew, setIsNew] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState(isReconnect ? view.repository ?? '' : '');
  const [password, setPassword] = useState('');
  const isReady = email.trim().includes('@') && password.length >= (isNew ? 8 : 1);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!isReady || isBusy) return;
    if (isNew) void run('sync.signUp', { name: name.trim(), email: email.trim(), password });
    else void run('sync.signIn', { email: email.trim(), password });
  };
  if (view.isAccountSigningIn) return <GoogleWaiting view={view} />;
  if (isResetting) return <PasswordReset initialEmail={email.trim()} onDone={(sent) => { setEmail(sent); setPassword(''); setIsResetting(false); }} />;
  return (
    <form className="account-form" onSubmit={submit}>
      <button type="button" className="secondary-button tap" aria-disabled={isBusy} onClick={() => void run('sync.signInWithGoogle', {})}>
        <Icon name="globe" />Continue with Google
      </button>
      <p className="account-or" aria-hidden>or with email</p>
      {isNew && (
        <label className="field-label">
          Name
          <input className="note-field" type="text" value={name} autoComplete="name" onChange={(event) => setName(event.target.value)} />
        </label>
      )}
      <label className="field-label">
        Email
        <input className="note-field" type="email" inputMode="email" value={email} autoComplete={isNew ? 'email' : 'username'} autoCapitalize="none" spellCheck={false} onChange={(event) => setEmail(event.target.value)} />
      </label>
      <label className="field-label">
        Password
        <input className="note-field" type="password" value={password} autoComplete={isNew ? 'new-password' : 'current-password'} aria-describedby={isNew ? 'account-password-hint' : undefined} onChange={(event) => setPassword(event.target.value)} />
      </label>
      {isNew && <p id="account-password-hint" className="field-hint">At least 8 characters. This account also signs you in to Tradescribe.</p>}
      <button type="submit" className="primary-button tap" aria-disabled={isBusy || !isReady}>{isBusy ? 'Signing in…' : isNew ? 'Create account' : 'Sign in'}</button>
      <div className="account-links">
        {!isReconnect && <button type="button" className="text-button tap" onClick={() => { setIsNew(!isNew); setPassword(''); }}>{isNew ? 'I have an account' : 'Create an account'}</button>}
        {!isNew && view.canResetPassword && <button type="button" className="text-button tap" onClick={() => setIsResetting(true)}>Forgot password?</button>}
      </div>
      <ErrorLine error={error ?? view.error} />
    </form>
  );
}

interface ConfirmRowProps {
  readonly question: string;
  readonly goLabel: string;
  readonly isBusy: boolean;
  readonly onGo: () => void;
  readonly onKeep: () => void;
}

// Asks again inline before what sync cannot undo.
function ConfirmRow({ question, goLabel, isBusy, onGo, onKeep }: ConfirmRowProps) {
  return (
    <div className="account-confirm" role="group" aria-label={question}>
      <p>{question}</p>
      <div className="account-actions">
        <button type="button" className="danger-button tap" aria-disabled={isBusy} onClick={onGo}>{goLabel}</button>
        <button type="button" className="secondary-button tap" onClick={onKeep}>Decide later</button>
      </div>
    </div>
  );
}

const changeLine = (change: SyncAttention['changes'][number]) => `${syncKindInfo(change.kind).label}: ${change.removed} of ${change.total} removed ${change.side === 'local' ? 'on this phone' : 'elsewhere'}`;

const askedQuestions: Readonly<Record<SyncResolutionChoice['choice'], string>> = {
  allowDeletions: 'Delete this data on every device that syncs? Sync cannot bring it back.',
  useSynced: 'Replace this phone\'s watchlists, drawings and settings with the synced ones? What only this phone had is not kept.',
  merge: '',
  acceptHistory: '',
};

interface AttentionChoicesProps {
  readonly attention: SyncAttention;
}

function AttentionChoices({ attention }: AttentionChoicesProps) {
  const { error, isBusy, run } = useAction();
  const [asking, setAsking] = useState<SyncResolutionChoice | null>(null);
  const choices = syncResolutions[attention.reason] ?? [];
  const resolve = (resolution: SyncResolutionChoice) => {
    if (isBusy) return;
    setAsking(null);
    void run('sync.resolve', { choice: resolution.choice });
  };
  return (
    <div className="notice account-attention" role="alert">
      <p>{attention.message}</p>
      {attention.changes.length > 0 && <ul>{attention.changes.map((change) => <li key={`${change.kind}-${change.side}`}>{changeLine(change)}</li>)}</ul>}
      {asking ? (
        <ConfirmRow question={askedQuestions[asking.choice]} goLabel={asking.label} isBusy={isBusy} onGo={() => resolve(asking)} onKeep={() => setAsking(null)} />
      ) : (
        <div className="account-actions">
          {choices.map((resolution) => (
            <button key={resolution.choice} type="button" className="secondary-button tap" aria-disabled={isBusy} onClick={() => resolution.isAsked ? setAsking(resolution) : resolve(resolution)}>{resolution.label}</button>
          ))}
          {attention.reason !== 'join' && <button type="button" className="secondary-button tap" aria-disabled={isBusy} onClick={() => void run('sync.syncNow', {})}>Try again</button>}
        </div>
      )}
      <ErrorLine error={error} />
    </div>
  );
}

interface SyncedCardProps {
  readonly view: SyncView;
}

function SyncedCard({ view }: SyncedCardProps) {
  const { error, isBusy, run } = useAction();
  const [isLeaving, setIsLeaving] = useState(false);
  const status = syncStatuses.find((item) => item.key === view.status)?.label ?? view.status;
  const isWarned = view.status === 'attention' || !!view.attention;
  const isQuiet = view.status === 'offline' || view.status === 'retrying';
  const isSyncing = view.status === 'syncing' || view.status === 'waiting';
  const signOut = async () => {
    if (await run('sync.disconnect', {}) !== null) return;
    forgetSyncedRecords();
    setIsLeaving(false);
  };
  return (
    <div className="card account-card">
      <div className="account-status">
        <span className={isWarned ? 'status-dot is-warn' : isQuiet ? 'status-dot' : 'status-dot is-on'} aria-hidden />
        <span className="grow">Syncing with your OpenTerm account<small>{view.repository}</small></span>
      </div>
      <p className="account-lead" role="status">{status}. Last synced {formatWhen(view.lastSyncedAt)}.{view.progress ? ` ${syncProgressLabel(view.progress)}.` : ''}</p>
      {view.attention?.reason === 'reconnect' ? (
        <div className="notice account-attention" role="alert">
          <p>{view.attention.message}</p>
          <SignInForm view={view} isReconnect />
        </div>
      ) : view.attention && <AttentionChoices attention={view.attention} />}
      {isQuiet && view.error && <p className="notice is-quiet" role="note">{view.error} Your edits are kept and sent when it can.</p>}
      <p className="account-lead">Watchlists, drawings, favourite indicators and their community scripts, the theme and the candle colours stay the same here, on the web and in OpenTerm on your computers. Workspaces from your computers open here from the markets sheet.</p>
      {isLeaving ? (
        <ConfirmRow question="Sign out on this phone? Sync stops here. Your charts on this phone and the data in your account stay." goLabel="Sign out" isBusy={isBusy} onGo={() => void signOut()} onKeep={() => setIsLeaving(false)} />
      ) : (
        <div className="account-actions">
          <button type="button" className="secondary-button tap" aria-disabled={isBusy || isSyncing || !!view.attention} onClick={() => { if (!view.attention && !isSyncing) void run('sync.syncNow', {}); }}>{isSyncing ? 'Syncing…' : 'Sync now'}</button>
          <button type="button" className="danger-button tap" aria-disabled={isBusy} onClick={() => setIsLeaving(true)}>Sign out</button>
        </div>
      )}
      <ErrorLine error={error} />
    </div>
  );
}

// The settings sheet's account group: signing in, and once signed in what sync is doing.
interface AccountRowProps {
  readonly onOpen: () => void;
}

// The way to the account from the chart, first in the More sheet.
export function AccountRow({ onOpen }: AccountRowProps) {
  const view = useStore(syncState, selectView);
  if (!canSync || (view && !view.canUseAccount)) return null;
  const isSignedIn = view?.phase === 'on';
  return (
    <div className="list card account-row">
      <button className="list-row tap" onClick={onOpen}>
        <Icon name="person" />
        {isSignedIn
          ? <span className="grow">OpenTerm account<small>{view.repository ?? 'Syncing'}</small></span>
          : <span className="grow">Sign in<small>Keep watchlists, drawings and your look on every device</small></span>}
        <Icon name="chevr" />
      </button>
    </div>
  );
}

export function AccountSection() {
  const view = useStore(syncState, selectView);
  return (
    <section className="settings-group is-first" aria-labelledby="account-title">
      <h2 id="account-title">Account</h2>
      {!canSync || (view && !view.canUseAccount) ? (
        <div className="list card">
          <div className="list-row">
            <Icon name="lock" />
            <span className="grow">Sync is not set up<small>This build has no account server, so it cannot sync.</small></span>
          </div>
        </div>
      ) : !view ? (
        <p className="account-lead" role="status">Loading…</p>
      ) : view.phase === 'on' ? (
        <SyncedCard view={view} />
      ) : (
        <div className="card account-card">
          <p className="account-lead">Sign in to your OpenTerm account to keep your watchlists, drawings, favourite indicators and look the same here, on the web and in OpenTerm on your computers. A Tradescribe account works too.</p>
          <SignInForm view={view} />
        </div>
      )}
    </section>
  );
}
