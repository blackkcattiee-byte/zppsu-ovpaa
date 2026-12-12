import { useEffect, useRef, useState } from 'react';
import AccountAvatar from './AccountAvatar.jsx';

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO_BYTES = 4 * 1024 * 1024;

const PASSWORD_FIELDS = [
  { name: 'current_password', label: 'Current Password', autoComplete: 'current-password' },
  { name: 'new_password', label: 'New Password', autoComplete: 'new-password' },
  { name: 'confirm_password', label: 'Confirm New Password', autoComplete: 'new-password' },
];

function AccountPhotoForm({ profile, endpoint, onSaved }) {
  const input = useRef(null);
  const [selection, setSelection] = useState(null);
  const [previewReady, setPreviewReady] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const previewUrl = selection?.url;
  const savedUrl = profile.photo_version && `${endpoint}?v=${profile.photo_version}`;

  useEffect(() => {
    if (previewUrl) return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  function selectPhoto(event) {
    const file = event.currentTarget.files?.[0];
    setSelection(null);
    setPreviewReady(false);
    setError('');
    setSaved(false);
    if (!file) return;
    if ((file.type && !PHOTO_TYPES.includes(file.type)) || file.size === 0 || file.size > MAX_PHOTO_BYTES) {
      event.currentTarget.value = '';
      setError(file.size > MAX_PHOTO_BYTES ? 'Choose a picture that is 4 MB or smaller.' : 'Choose a valid JPEG, PNG, or WebP picture.');
      return;
    }
    setSelection({ file, url: URL.createObjectURL(file) });
  }

  function clearSelection() {
    if (input.current) input.current.value = '';
    setSelection(null);
    setPreviewReady(false);
    setError('');
  }

  async function savePhoto(event) {
    event.preventDefault();
    if (!previewReady || !selection || saving) return;
    setError('');
    setSaving(true);
    try {
      const response = await fetch(endpoint, {
        method: 'PATCH',
        credentials: 'include',
        body: selection.file,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.photo_version) throw new Error(data.error || 'Could not save your profile picture.');
      onSaved(data.photo_version);
      clearSelection();
      setSaved(true);
    } catch (failure) {
      setError(failure instanceof TypeError ? 'Could not connect to save your profile picture.' : failure.message);
    } finally {
      setSaving(false);
    }
  }

  return <form className="account-photo-form" onSubmit={savePhoto}>
    <AccountAvatar className="account-photo-preview" name={profile.display_name} src={previewUrl || savedUrl}
      onLoad={previewUrl ? () => setPreviewReady(true) : undefined}
      onError={previewUrl ? () => {
        clearSelection();
        setError('Choose a picture that can be opened.');
      } : undefined} />
    <div className="account-photo-controls">
      <label htmlFor="account-photo">Profile picture</label>
      <p id="account-photo-hint" className="account-field-feedback">JPEG, PNG, or WebP, up to 4 MB.</p>
      <input id="account-photo" type="file" accept={PHOTO_TYPES.join(',')} ref={input}
        disabled={saving} aria-describedby={error ? 'account-photo-hint account-photo-error' : 'account-photo-hint'}
        onChange={selectPhoto} />
      <div className="account-photo-actions">
        <button type="submit" className="submit-button" disabled={!previewReady || saving}>{saving ? 'Saving picture…' : 'Save picture'}</button>
        {selection && <button type="button" className="outline-button" onClick={clearSelection} disabled={saving}>Cancel</button>}
      </div>
      {error && <p id="account-photo-error" className="account-field-feedback" role="alert">{error}</p>}
      {saved && <p className="account-success" role="status">Your profile picture has been updated.</p>}
    </div>
  </form>;
}

export default function MyAccount({ endpoint, photoEndpoint, onPhotoSaved }) {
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
      <AccountPhotoForm profile={profile} endpoint={photoEndpoint} onSaved={(version) => {
        setAccount((current) => ({ ...current, profile: { ...current.profile, photo_version: version } }));
        onPhotoSaved(version);
      }} />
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
        {saved && <p className="account-success" role="status">Your password has been changed.</p>}
        <button type="submit" className="submit-button" disabled={saving}>{saving ? 'Changing password…' : 'Change Password'}</button>
      </form>
    </section>
  </div>;
}
