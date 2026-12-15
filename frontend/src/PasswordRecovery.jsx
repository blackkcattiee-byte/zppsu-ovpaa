import { useRef, useState } from 'react';
import PortalIcon from './PortalIcon.jsx';

export default function PasswordRecovery({ api, email, onEmailChange, onBack, onSignIn }) {
  const [challenge, setChallenge] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [pendingAction, setPendingAction] = useState('');
  const [resetComplete, setResetComplete] = useState(false);
  const savedCredentials = useRef(null);
  const resetting = challenge !== '';

  async function submit(action, form) {
    setError('');
    if (action === 'request') setMessage('');
    const fields = new FormData(form);
    const newPassword = fields.get('new-password');
    const confirmation = fields.get('confirm-password');
    const requestedEmail = resetting ? email : fields.get('email');
    if (action === 'reset' && newPassword !== confirmation) {
      setError('The new passwords do not match.');
      return;
    }

    setPendingAction(action);
    const fallback = action === 'reset' ? 'Could not reset your password. Please try again.' : 'Could not request a code. Please try again.';
    try {
      const response = await fetch(api, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action === 'reset'
          ? { action, challenge, code: fields.get('code'), new_password: newPassword, confirm_password: confirmation }
          : { action, email: requestedEmail }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(action === 'request' && response.status === 503
          ? 'We couldn’t email a reset code right now. Please try again later.'
          : data.error || fallback);
      } else if (action === 'reset' && data.ok === true) {
        savedCredentials.current = { email: data.email || requestedEmail, password: newPassword };
        setChallenge('');
        setCode('');
        setResetComplete(true);
      } else if (action === 'request' && data.challenge && data.message) {
        onEmailChange(requestedEmail);
        setChallenge(data.challenge);
        setCode('');
        setMessage(data.message);
      } else {
        setError(fallback);
      }
    } catch {
      setError(fallback);
    } finally {
      setPendingAction('');
    }
  }

  function editEmail() {
    setChallenge('');
    setCode('');
    setError('');
    setMessage('');
  }

  async function signInWithNewPassword() {
    const credentials = savedCredentials.current;
    if (pendingAction || !credentials) return;
    setError('');
    setPendingAction('sign-in');
    try {
      await onSignIn(credentials.email, credentials.password);
      savedCredentials.current = null;
    } catch (error) {
      setError(error.message || 'Sign-in could not be completed. Please try again.');
    } finally {
      setPendingAction('');
    }
  }

  if (resetComplete) {
    return <div className="auth-form">
      <div className="notice" role="status"><span className="notice-mark" aria-hidden="true">i</span>Your password has been reset.</div>
      {error && <div className="notice" role="alert"><span className="notice-mark" aria-hidden="true">!</span>{error}</div>}
      <button className="submit-button" type="button" disabled={Boolean(pendingAction)} onClick={signInWithNewPassword}>
        {pendingAction ? 'Signing in…' : 'Sign in with new password'}
      </button>
      <button className="back-button" type="button" disabled={Boolean(pendingAction)} onClick={onBack}>
        <span aria-hidden="true">←</span> Back to sign in
      </button>
    </div>;
  }

  return <form id="password-recovery-form" className="auth-form" onSubmit={(event) => {
    event.preventDefault();
    if (!pendingAction) void submit(resetting ? 'reset' : 'request', event.currentTarget);
  }}>
    {error && <div className="notice" role="alert"><span className="notice-mark" aria-hidden="true">!</span>{error}</div>}
    {message && <div className="notice" role="status"><span className="notice-mark" aria-hidden="true">i</span>{message}</div>}
    {resetting ? <>
      <input type="hidden" name="email" autoComplete="username" value={email} />
      <div className="form-field">
        <div className="label-row">
          <label htmlFor="recovery-code">Six-digit code</label>
          <button className="text-button" type="button" disabled={Boolean(pendingAction)} onClick={(event) => submit('request', event.currentTarget.form)}>
            {pendingAction === 'request' ? 'Requesting…' : 'Resend code'}
          </button>
        </div>
        <div className="input-wrap">
          <span className="field-icon"><PortalIcon name="email" /></span>
          <input id="recovery-code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}"
            maxLength={6} autoFocus required value={code} onChange={(event) => setCode(event.target.value.replace(/[^0-9]/g, ''))} />
        </div>
        <div className="label-row recovery-email-row">
          <span className="field-hint">{email}</span>
          <button className="text-button" type="button" disabled={Boolean(pendingAction)} onClick={editEmail}>Change email</button>
        </div>
      </div>
      <div className="form-field">
        <label htmlFor="reset-password">New password</label>
        <div className="input-wrap">
          <span className="field-icon"><PortalIcon name="lock" /></span>
          <input id="reset-password" name="new-password" type="password" autoComplete="new-password" minLength={8}
            aria-describedby="reset-password-hint" required />
        </div>
        <span className="field-hint" id="reset-password-hint">Use at least 8 characters.</span>
      </div>
      <div className="form-field">
        <label htmlFor="reset-confirmation">Confirm new password</label>
        <div className="input-wrap">
          <span className="field-icon"><PortalIcon name="lock" /></span>
          <input id="reset-confirmation" name="confirm-password" type="password" autoComplete="new-password" required />
        </div>
      </div>
    </> : <div className="form-field">
      <label htmlFor="recovery-email">University email</label>
      <div className="input-wrap">
        <span className="field-icon"><PortalIcon name="email" /></span>
        <input id="recovery-email" name="email" type="email" autoComplete="username" placeholder="name@zppsu.edu.ph"
          maxLength={254} autoFocus required defaultValue={email} onChange={(event) => onEmailChange(event.target.value)} />
      </div>
    </div>}
    <button className="submit-button" type="submit" disabled={Boolean(pendingAction)}>
      {resetting ? (pendingAction === 'reset' ? 'Saving…' : 'Save new password') : (pendingAction ? 'Requesting…' : 'Send code')}
    </button>
    <button className="back-button" type="button" onClick={onBack} disabled={Boolean(pendingAction)}>
      <span aria-hidden="true">←</span> Back to sign in
    </button>
  </form>;
}
