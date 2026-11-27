import { useState, type FormEvent } from 'react';
import { Lock, Mail } from 'lucide-react';
import { z } from 'zod';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

type AuthMode = 'signin' | 'signup' | 'magic';

const emailSchema = z.string().trim().email('Enter a valid email address.');
const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(128);

export function AuthScreen() {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);

    const parsedEmail = emailSchema.safeParse(email);
    if (!parsedEmail.success) {
      setError(parsedEmail.error.issues[0]?.message ?? 'Enter a valid email address.');
      return;
    }

    if (mode !== 'magic') {
      const parsedPassword = passwordSchema.safeParse(password);
      if (!parsedPassword.success) {
        setError(parsedPassword.error.issues[0]?.message ?? 'Invalid password.');
        return;
      }
    }

    if (!isSupabaseConfigured) {
      setError('Supabase environment variables are not configured yet.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'magic') {
        const { error: otpError } = await supabase.auth.signInWithOtp({
          email: parsedEmail.data,
          options: { emailRedirectTo: window.location.origin },
        });
        if (otpError) {
          setError('Could not send sign-in link. Try again shortly.');
          return;
        }
        setNotice('Check your inbox for a one-tap sign-in link.');
        return;
      }

      if (mode === 'signup') {
        const cleanName = fullName.trim();
        if (cleanName.length < 2) {
          setError('Enter your name so the other party can identify you.');
          return;
        }
        const { error: signUpError } = await supabase.auth.signUp({
          email: parsedEmail.data,
          password,
          options: {
            data: { full_name: cleanName },
          },
        });
        if (signUpError) {
          setError('Could not create account. Verify your details and try again.');
          return;
        }
        setNotice('Account created. Check your inbox if email confirmation is enabled.');
        return;
      }

      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: parsedEmail.data,
        password,
      });
      if (signInError) {
        setError('Check your email and password and try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-8">
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="mb-6">
          <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-slate-900 text-white">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Debt Tracker
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Clear repayment plans and verified payment proofs.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Authentication method"
          className="mb-5 grid grid-cols-3 rounded-lg bg-slate-100 p-1 text-xs font-medium"
        >
          {(
            [
              ['signin', 'Sign in'],
              ['signup', 'Create account'],
              ['magic', 'Email link'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={mode === value}
              onClick={() => {
                setMode(value);
                setError(null);
                setNotice(null);
              }}
              className={`min-h-[36px] rounded-md px-2 py-1.5 transition-colors ${
                mode === value
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {mode === 'signup' ? (
            <div>
              <label
                htmlFor="auth-full-name"
                className="mb-1 block text-sm font-medium text-slate-700"
              >
                Full name
              </label>
              <input
                id="auth-full-name"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Aarav Sharma"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-base text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>
          ) : null}

          <div>
            <label
              htmlFor="auth-email"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-base text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>

          {mode !== 'magic' ? (
            <div>
              <label
                htmlFor="auth-password"
                className="mb-1 block text-sm font-medium text-slate-700"
              >
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-base text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>
          ) : null}

          {error ? (
            <p
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"
            >
              {error}
            </p>
          ) : null}

          {notice ? (
            <p
              role="status"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
            >
              {notice}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {mode === 'magic' ? (
              <>
                <Mail className="h-4 w-4" aria-hidden="true" />
                {submitting ? 'Sending link...' : 'Send email link'}
              </>
            ) : mode === 'signup' ? (
              submitting ? 'Creating account...' : 'Create account'
            ) : submitting ? (
              'Signing in...'
            ) : (
              'Sign in'
            )}
          </button>
        </form>
      </div>
    </main>
  );
}
