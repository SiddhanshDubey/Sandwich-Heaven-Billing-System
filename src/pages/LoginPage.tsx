import { useState, type FormEvent } from 'react';
import { ArrowRight, Check, Eye, EyeOff, ShieldCheck, Sparkles } from 'lucide-react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function LoginPage() {
  const { user, login, ready } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const destination = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ?? '/pos';

  if (!ready) return <div className="login-loading"><span className="spinner" /> Checking your local session…</div>;
  if (user) return <Navigate to="/pos" replace />;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(username, password);
      navigate(destination, { replace: true });
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : 'Could not sign in. Try again.');
    } finally {
      setSubmitting(false);
    }
  }

  function chooseDemo(role: 'admin' | 'cashier') {
    setUsername(role);
    setPassword(role === 'admin' ? 'admin123' : 'cashier123');
    setError('');
  }

  return (
    <div className="login-screen">
      <section className="login-story" aria-label="Welcome">
        <div className="login-story-top">
          <div className="login-brand-mark"><span>cg</span></div>
          <div><strong>Common Ground</strong><span>CAFE POS</span></div>
        </div>
        <div className="login-story-copy">
          <div className="story-kicker"><Sparkles size={14} /> MADE FOR YOUR EVERYDAY</div>
          <h1>Good coffee.<br /><em>Good company.</em><br />Smooth service.</h1>
          <p>One calm, thoughtful workspace for the little things that make a cafe feel like home.</p>
          <div className="story-checks">
            <span><Check size={15} /> Built for the counter</span>
            <span><Check size={15} /> Works without internet</span>
          </div>
        </div>
        <div className="login-art" aria-hidden="true">
          <div className="art-sun" />
          <div className="art-steam art-steam-one" />
          <div className="art-steam art-steam-two" />
          <div className="art-cup"><div className="cup-coffee" /><div className="cup-handle" /><div className="cup-sleeve">cg</div></div>
          <div className="art-saucer" />
          <div className="art-leaf art-leaf-one" />
          <div className="art-leaf art-leaf-two" />
          <div className="art-caption">BREWED WITH A LITTLE MORE CARE</div>
        </div>
        <div className="login-story-footer"><span>© 2026 Common Ground</span><span>Local-first by design</span></div>
      </section>

      <section className="login-panel">
        <div className="login-panel-inner">
          <div className="mobile-login-brand"><div className="brand-mark">cg</div><span>Common Ground</span></div>
          <div className="login-welcome">
            <span className="welcome-label">WELCOME BACK</span>
            <h2>Sign in to your cafe</h2>
            <p>Your counter is ready when you are.</p>
          </div>

          <form className="login-form" onSubmit={handleSubmit}>
            <label className="form-field">
              <span className="field-label">Username</span>
              <input className="text-input" autoComplete="username" autoCapitalize="none" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="e.g. alex@yourcafe" required autoFocus />
            </label>
            <label className="form-field">
              <span className="field-label">Password</span>
              <span className="password-input-wrap">
                <input className="text-input" type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" required />
                <button className="password-toggle" type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button>
              </span>
            </label>
            {error && <div className="form-alert" role="alert">{error}</div>}
            <button className="button button-primary button-lg login-submit" type="submit" disabled={submitting}>
              {submitting ? <><span className="button-spinner" /> Verifying…</> : <>Sign in <ArrowRight size={17} /></>}
            </button>
          </form>

          <div className="login-demo">
            <div className="demo-heading"><span>TRY THE DEMO</span><span className="demo-divider" /></div>
            <div className="demo-account-row">
              <button type="button" className="demo-account" onClick={() => chooseDemo('admin')}>
                <span className="demo-avatar demo-avatar-admin">A</span>
                <span className="demo-account-copy"><strong>Admin</strong><small>admin / admin123</small></span>
                <ArrowRight size={15} />
              </button>
              <button type="button" className="demo-account" onClick={() => chooseDemo('cashier')}>
                <span className="demo-avatar demo-avatar-cashier">C</span>
                <span className="demo-account-copy"><strong>Cashier</strong><small>cashier / cashier123</small></span>
                <ArrowRight size={15} />
              </button>
            </div>
          </div>

          <div className="login-security-note"><ShieldCheck size={16} /><span>Account credentials are stored locally as salted, one-way hashes.</span></div>
          <div className="login-storage-note"><span className="online-dot" /> Local data stays in this browser on this device.</div>
        </div>
      </section>
    </div>
  );
}
