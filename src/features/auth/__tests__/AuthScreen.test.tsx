import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AuthScreen } from '../AuthScreen';

const signInWithOAuthMock = vi.fn().mockResolvedValue({ error: null });

vi.mock('../../../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      signInWithPassword: vi.fn().mockResolvedValue({
        error: { message: 'Invalid login credentials' },
      }),
      signUp: vi.fn().mockResolvedValue({ error: null }),
      signInWithOtp: vi.fn().mockResolvedValue({ error: null }),
      signInWithOAuth: (...args: unknown[]) => signInWithOAuthMock(...args),
    },
  },
}));

describe('AuthScreen', () => {
  it('validates email format and shows a generic message on failed sign-in', async () => {
    render(<AuthScreen />);

    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: 'not-an-email' },
    });
    fireEvent.change(screen.getByLabelText(/password/i), {
      target: { value: 'password123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(
      await screen.findByText(/enter a valid email address/i)
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: 'payer@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(
      await screen.findByText(/check your email and password and try again/i)
    ).toBeInTheDocument();
  });

  it('triggers Google OAuth sign-in when clicking Continue with Google', async () => {
    render(<AuthScreen />);

    fireEvent.click(
      screen.getByRole('button', { name: /continue with google/i })
    );

    expect(signInWithOAuthMock).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
  });
});
