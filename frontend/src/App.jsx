import { useEffect, useState } from 'react';

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.PROD ? 'https://zppsu-api.onrender.com' : '')
).replace(/\/+$/, '');
const AUTH_API = `${API_BASE_URL}/api/auth.php`;

function Mark({ children }) {
  return <span className="field-icon" aria-hidden="true">{children}</span>;
}

export default function App() {
  const [view, setView] = useState('login');
  const [showPassword, setShowPassword] = useState(false);
  const [notice, setNotice] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [user, setUser] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch(AUTH_API, { credentials: 'include' })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => { if (data?.user) setUser(data.user); })
      .catch(() => {});
  }, []);

  async function handleLogin(event) {
    event.preventDefault();
    setNotice('');
    setSubmitting(true);
    try {
      const response = await fetch(AUTH_API, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Sign-in could not be completed.');
      setUser(data.user);
    } catch (error) {
      setNotice(error.message || 'Could not connect to the sign-in service.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    await fetch(AUTH_API, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'logout' }),
    });
    setUser(null);
    setPassword('');
    setNotice('You have signed out.');
  }

  function handleReset(event) {
    event.preventDefault();
    setNotice(`If an account exists for ${email}, password reset instructions will be sent.`);
  }

  function openLogin() {
    setView('login');
    setNotice('');
  }

  if (user) return <main className="login-page"><section className="portal-card" aria-label="VPAA portal">
    <div className="portal-brand"><img src="/zppsu-logo.png" alt="ZPPSU seal" /><div><strong>ZPPSU</strong><span>Academic Affairs Portal</span></div></div>
    <div className="portal-content"><span className="form-kicker">SIGNED IN · {user.role.replaceAll('_', ' ').toUpperCase()}</span>
      <h1>Welcome, {user.display_name}</h1>
      <p>You are signed in to the ZPPSU portal as <strong>{user.email}</strong>.</p>
      <div className="portal-notice"><strong>VPAA access</strong><span>Your account is ready. Student board exam records, faculty records, accreditation, and KPI request tools will appear here as those portal modules are connected.</span></div>
      <button className="submit-button portal-signout" type="button" onClick={handleLogout}>Sign out <span aria-hidden="true">→</span></button>
    </div>
    <footer className="portal-footer">© {new Date().getFullYear()} Zamboanga Peninsula Polytechnic State University</footer>
  </section></main>;

  return <main className="login-page">
    <section className="login-shell" aria-label="ZPPSU account access">
      <aside className="brand-panel">
        <div className="brand-pattern" />
        <div className="brand-content">
          <div className="university-lockup">
            <img className="university-logo" src="/zppsu-logo.png" alt="ZPPSU seal" />
            <div className="university-name">Zamboanga Peninsula<br />Polytechnic State University</div>
          </div>
          <div className="brand-message">
            <span className="brand-kicker">OFFICE OF THE VICE PRESIDENT FOR ACADEMIC AFFAIRS</span>
            <h1>Knowledge.<br />Integrity.<br /><em>Excellence.</em></h1>
            <p>Supporting the people and programs that move our university forward.</p>
          </div>
          <div className="brand-foot"><span className="seal-dot" /> ZAMBOANGA CITY, PHILIPPINES</div>
        </div>
      </aside>

      <div className="form-panel">
        <div className="mobile-brand"><img src="/zppsu-logo.png" alt="" /><span>ZPPSU</span></div>
        <div className="form-wrap">
          <div className="form-heading">
            <span className="form-kicker">{view === 'login' ? 'WELCOME BACK' : 'ACCOUNT RECOVERY'}</span>
            <h2>{view === 'login' ? 'Sign in to your account' : 'Reset your password'}</h2>
            <p>{view === 'login' ? 'Enter your university credentials to continue.' : 'We’ll send password reset instructions to your university email.'}</p>
          </div>

          {notice && <div className="notice" role="status"><span className="notice-mark">i</span>{notice}</div>}

          {view === 'login' ? <form className="auth-form" onSubmit={handleLogin}>
            <div className="form-field">
              <label htmlFor="email">University email</label>
              <div className="input-wrap"><Mark>✉</Mark><input id="email" type="email" autoComplete="username" placeholder="name@zppsu.edu.ph" required value={email} onChange={(event) => setEmail(event.target.value)} /></div>
            </div>
            <div className="form-field">
              <div className="label-row"><label htmlFor="password">Password</label><button className="text-button" type="button" onClick={() => { setView('forgot'); setNotice(''); }}>Forgot password?</button></div>
              <div className="input-wrap"><Mark>▣</Mark><input id="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" required value={password} onChange={(event) => setPassword(event.target.value)} /><button className="show-password" type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? 'HIDE' : 'SHOW'}</button></div>
            </div>
            <label className="remember"><input type="checkbox" /><span className="checkmark" /> Remember me</label>
            <button className="submit-button" type="submit" disabled={submitting}>{submitting ? 'Signing in…' : 'Sign in'} <span aria-hidden="true">→</span></button>
          </form> : <form className="auth-form" onSubmit={handleReset}>
            <div className="form-field">
              <label htmlFor="recovery-email">University email</label>
              <div className="input-wrap"><Mark>✉</Mark><input id="recovery-email" type="email" autoComplete="email" placeholder="name@zppsu.edu.ph" required value={email} onChange={(event) => setEmail(event.target.value)} /></div>
              <span className="field-hint">Use the email address associated with your account.</span>
            </div>
            <button className="submit-button" type="submit">Send reset instructions <span aria-hidden="true">→</span></button>
            <button className="back-button" type="button" onClick={openLogin}><span aria-hidden="true">←</span> Back to sign in</button>
          </form>}

          <div className="form-footer"><span className="footer-rule" /> <span>SECURE UNIVERSITY ACCESS</span> <span className="footer-rule" /></div>
        </div>
        <footer className="copyright">© {new Date().getFullYear()} Zamboanga Peninsula Polytechnic State University</footer>
      </div>
    </section>
  </main>;
}
