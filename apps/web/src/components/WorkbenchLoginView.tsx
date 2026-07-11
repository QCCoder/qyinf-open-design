import { useState, type FormEvent } from 'react';

import type { SessionUser } from '@open-design/contracts';
import { login } from '../providers/workbench';
import { Icon } from './Icon';

interface Props {
  onAuthenticated: (user: SessionUser) => Promise<void> | void;
}

export function WorkbenchLoginView({ onAuthenticated }: Props) {
  const [email, setEmail] = useState('owner@example.com');
  const [password, setPassword] = useState('devpass123');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const user = await login(email.trim(), password);
      await onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="wb-login">
      <main className="wb-login__panel" aria-labelledby="wb-login-title">
        <section className="wb-login__intro">
          <span className="wb-login__mark" aria-hidden>
            <Icon name="sparkles" size={22} />
          </span>
          <p className="wb-login__eyebrow">CXIN</p>
          <h1 id="wb-login-title">CXIN OpenDesign Workbench</h1>
          <p>
            Sign in to choose a personal or team workspace, then continue into
            the OpenDesign chat workbench.
          </p>
        </section>
        <form className="wb-login__form" onSubmit={handleSubmit}>
          <label className="wb-login__field">
            <span>Email</span>
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          <label className="wb-login__field">
            <span>Password</span>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
          {error ? (
            <p className="wb-login__error" role="alert">{error}</p>
          ) : null}
          <button
            type="submit"
            className="wb-login__submit"
            disabled={submitting}
          >
            {submitting ? (
              <Icon name="spinner" size={16} className="icon-spin" />
            ) : (
              <Icon name="arrow-up" size={16} />
            )}
            <span>{submitting ? 'Signing in' : 'Sign in'}</span>
          </button>
        </form>
      </main>
    </div>
  );
}
