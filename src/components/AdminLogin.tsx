import { useState } from 'react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { ArrowLeft, Building2, Eye, EyeOff, Lock, Mail } from 'lucide-react';

interface AdminLoginProps {
  onLogin: (email: string, password: string) => Promise<void> | void;
  onSocialAuth: (provider: 'google' | 'facebook' | 'twitter' | 'linkedin_oidc' | 'apple') => Promise<void> | void;
  onSignup: () => void;
  onBack?: () => void;
  portal?: 'employer' | 'admin';
  onPasswordReset: (email: string, portal: 'employer' | 'admin') => Promise<void> | void;
  onResendVerification: (email: string, portal: 'employer' | 'admin') => Promise<void> | void;
}

const GoogleIcon = () => (
  <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
  </svg>
);

export default function AdminLogin({
  onLogin,
  onSocialAuth,
  onSignup,
  onBack,
  portal = 'employer',
  onPasswordReset,
  onResendVerification,
}: AdminLoginProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [socialLoading, setSocialLoading] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [verificationLoading, setVerificationLoading] = useState(false);
  const isAdminPortal = portal === 'admin';
  const portalTitle = isAdminPortal ? 'Admin Portal' : 'Welcome back';
  const portalSubtitle = isAdminPortal
    ? 'Secure platform control for authorized administrators'
    : 'Manage opportunities for your organization';
  const emailPlaceholder = isAdminPortal ? 'admin@platform.com' : 'name@organization.com';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    try {
      await onLogin(email, password);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Invalid employer portal credentials.');
    }
  };

  const handleSocialAuth = async (provider: 'google' | 'facebook' | 'twitter' | 'linkedin_oidc' | 'apple') => {
    setError('');
    setSocialLoading(provider);
    try {
      await onSocialAuth(provider);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not start social sign in.');
      setSocialLoading(null);
    }
  };

  const handlePasswordReset = async () => {
    setError('');
    if (!email.trim()) {
      setError('Enter your email first, then request a password reset link.');
      return;
    }

    try {
      await onPasswordReset(email.trim(), portal);
      setResetSent(true);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not send password reset email.');
    }
  };

  const handleResendVerification = async () => {
    setError('');
    setVerificationSent(false);
    if (!email.trim()) {
      setError('Enter your email first, then request a verification email.');
      return;
    }

    setVerificationLoading(true);
    try {
      await onResendVerification(email.trim(), portal);
      setVerificationSent(true);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not send verification email.');
    } finally {
      setVerificationLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[linear-gradient(180deg,#ffffff_0%,#f4f8ff_52%,#eef6ff_100%)] flex flex-col">
      {onBack && (
        <div className="p-4">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-2 rounded-full border border-blue-100 bg-white/85 px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:border-blue-200 hover:text-blue-700"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[linear-gradient(135deg,#60a5fa_0%,#8b5cf6_100%)] text-white">
              <ArrowLeft className="h-4 w-4" />
            </span>
            <span>Back</span>
          </button>
        </div>
      )}

      <div className="flex-1 flex flex-col px-6 py-8">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-8 text-center">
            <div className="relative mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-[28px] bg-[linear-gradient(135deg,#3b82f6_0%,#7c3aed_100%)] shadow-[0_18px_40px_rgba(59,130,246,0.22)]">
              <Building2 className="h-9 w-9 text-white" />
              <div className="absolute -bottom-1 -right-1 h-6 w-6 rounded-full border-4 border-white bg-emerald-400" />
            </div>
            <h1 className="mt-4 text-[2rem] font-semibold tracking-tight text-slate-700">{portalTitle}</h1>
            <p className="mt-2 text-sm text-slate-500">{portalSubtitle}</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-3">
                <p className="text-sm text-red-600">{error}</p>
                <button
                  type="button"
                  onClick={handleResendVerification}
                  disabled={verificationLoading}
                  className="mt-2 text-sm font-medium text-red-700 underline-offset-4 hover:underline disabled:opacity-60"
                >
                  {verificationLoading ? 'Sending verification email...' : 'Resend verification email'}
                </button>
              </div>
            )}
            {resetSent && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3">
                <p className="text-sm text-emerald-700">Password reset email sent. Open the latest email and use the reset link.</p>
              </div>
            )}
            {verificationSent && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3">
                <p className="text-sm text-emerald-700">Verification email sent. Check your inbox and spam folder.</p>
              </div>
            )}

            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Email</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError('');
                  }}
                  placeholder={emailPlaceholder}
                  className="h-12 rounded-2xl border-slate-200 bg-slate-50/80 pl-10 shadow-none focus-visible:ring-blue-200"
                  required
                />
              </div>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <Input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError('');
                  }}
                  placeholder="Enter your password"
                  className="h-12 rounded-2xl border-slate-200 bg-slate-50/80 pl-10 pr-10 shadow-none focus-visible:ring-blue-200"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>

            <div className="text-right">
              <button type="button" onClick={handleResendVerification} className="mr-4 text-sm font-medium text-violet-600">
                Resend verification
              </button>
              <button type="button" onClick={handlePasswordReset} className="text-sm font-medium text-violet-600">
                Forgot password?
              </button>
            </div>

            <Button
              type="submit"
              className="h-12 w-full rounded-2xl bg-[linear-gradient(135deg,#ef5b2f_0%,#db2777_100%)] text-white shadow-[0_16px_30px_rgba(219,39,119,0.24)] hover:opacity-95"
            >
              Sign in
            </Button>

            <div className="my-6 flex items-center">
              <div className="flex-1 border-t border-gray-300" />
              <span className="px-4 text-sm text-gray-500">OR</span>
              <div className="flex-1 border-t border-gray-300" />
            </div>

            <button
              type="button"
              onClick={() => handleSocialAuth('google')}
              disabled={Boolean(socialLoading)}
              className="mb-4 flex h-12 w-full items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60"
            >
              <GoogleIcon />
              <span className="font-medium text-slate-700">
                {socialLoading === 'google' ? 'Connecting...' : isAdminPortal ? 'Continue with Google Admin SSO' : 'Continue with Google'}
              </span>
            </button>

            <p className="mb-4 text-center text-sm text-slate-500">
              {isAdminPortal ? 'Admin social login requires an existing admin role' : 'Sign in with social networks'}
            </p>
            <div className="mb-8 flex items-center justify-center gap-4">
              {[
                { provider: 'facebook' as const, label: 'f', className: 'text-[#1877F2]' },
                { provider: 'twitter' as const, label: 'X', className: 'text-slate-900' },
                { provider: 'linkedin_oidc' as const, label: 'in', className: 'text-[#0A66C2]' },
                { provider: 'apple' as const, label: 'A', className: 'text-slate-900' },
              ].map((item) => (
                <button
                  key={item.provider}
                  type="button"
                  onClick={() => handleSocialAuth(item.provider)}
                  disabled={Boolean(socialLoading)}
                  className={`flex h-12 w-12 items-center justify-center rounded-full border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md disabled:opacity-60 ${item.className}`}
                  aria-label={`Continue with ${item.provider}`}
                >
                  <span className="text-base font-semibold">{item.label}</span>
                </button>
              ))}
            </div>

            {!isAdminPortal && <div className="text-center">
              <span className="text-gray-600">New organization? </span>
              <button
                type="button"
                onClick={onSignup}
                className="font-medium text-violet-600"
              >
                Create organization account
              </button>
            </div>}
          </form>
        </div>
      </div>
    </div>
  );
}
