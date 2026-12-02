import { useEffect, useState } from 'react';

const PASSWORD_FIELDS = [
  { name: 'current_password', label: 'Current Password', autoComplete: 'current-password' },
  { name: 'new_password', label: 'New Password', autoComplete: 'new-password' },
  { name: 'confirm_password', label: 'Confirm New Password', autoComplete: 'new-password' },
];

export default function MyAccount({ endpoint }) {
  const [account, setAccount] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [fieldErrors, setFieldErrors] = useState({});
  const [saveError, setSaveError] = useState('');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const request = new AbortController();
    fetch(endpoint, { credentials: 'include', signal: request.signal })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.profile) throw new Error(data.error || 'Could not load your account.');
        if (!request.signal.aborted) setAccount(data);
      })
      .catch((error) => {
        if (!request.signal.aborted) {
          setLoadError(error instanceof TypeError ? 'Could not connect to load your account.' : error.message);
        }
      });
    return () => request.abort();
  }, [endpoint, loadAttempt]);

  async function changePassword(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const passwords = Object.fromEntries(new FormData(form));
    setFieldErrors({});
    setSaveError('');
    setSaved(false);
    setSaving(true);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(passwords),
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 422 && data.field_errors) {
        setFieldErrors(data.field_errors);
        return;
      }
      if (!response.ok || !data.ok) throw new Error(data.error || 'Could not change your password.');
      form.reset();
      setSaved(true);
    } catch (error) {
      setSaveError(error instanceof TypeError ? 'Could not connect to change your password.' : error.message);
    } finally {
      setSaving(false);
    }
  }

  if (!account) return <div className="dashboard-content my-account-page">
    {loadError ? <div className="dashboard-error load-error" role="alert">
      <span>{loadError}</span>
      <button type="button" className="outline-button" onClick={() => {
        setLoadError('');
        setLoadAttempt((attempt) => attempt + 1);
      }}>Try again</button>
    </div> : <p role="status">Loading your account…</p>}
  </div>;

  const { profile, minimum_password_length: minimumLength } = account;
  return <div className="dashboard-content my-account-page">
    <section className="scorecard-panel" aria-labelledby="account-profile-heading">
      <div className="panel-heading"><h2 id="account-profile-heading">Profile</h2></div>
      <dl className="account-details">
        <div><dt>Full Name</dt><dd>{profile.display_name}</dd></div>
        <div><dt>Username</dt><dd>{profile.username}</dd></div>
        {profile.email && <div><dt>Email Address</dt><dd>{profile.email}</dd></div>}
        <div><dt>Assigned Role or Office</dt><dd>{profile.role_label}</dd></div>
      </dl>
    </section>

    <section className="scorecard-panel" aria-labelledby="account-password-heading">
      <div className="panel-heading"><h2 id="account-password-heading">Change Password</h2></div>
      <form className="account-password-form" onSubmit={changePassword}>
        <fieldset className="workspace-fields" disabled={saving}>
          {PASSWORD_FIELDS.map(({ name, label, autoComplete }) => {
            const error = fieldErrors[name];
            const fieldId = `account-${name}`;
            const feedbackId = `${fieldId}-feedback`;
            const feedback = error || (name === 'new_password' ? `Use at least ${minimumLength} characters.` : '');
            return <div className="account-password-field" key={name}>
              <label htmlFor={fieldId}>{label}</label>
              <input type="password" id={fieldId} name={name} autoComplete={autoComplete} required
                aria-invalid={error ? true : undefined} aria-describedby={feedback ? feedbackId : undefined}
                onChange={() => {
                  if (error) setFieldErrors((previous) => ({ ...previous, [name]: undefined }));
                  if (saved) setSaved(false);
                }} />
              {feedback && <span id={feedbackId} className="account-field-feedback" role={error ? 'alert' : undefined}>{feedback}</span>}
            </div>;
          })}
        </fieldset>
        {saveError && <p className="dashboard-error" role="alert">{saveError}</p>}
        {saved && <p className="account-password-success" role="status">Your password has been changed.</p>}
        <button type="submit" className="submit-button" disabled={saving}>{saving ? 'Changing password…' : 'Change Password'}</button>
      </form>
    </section>
  </div>;
}
