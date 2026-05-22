import { useState } from 'react';
import { Eye, EyeOff, Mail, Lock, ArrowLeft, Sparkles } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import type { OAuthProvider } from '../App';

interface RefugeeLoginProps {
  onLogin: (email: string, password: string) => void;
  onSocialAuth: (provider: OAuthProvider) => Promise<void> | void;
  onSignup: () => void;
  onBack: () => void;
  onPasswordReset: (email: string, portal: 'student') => Promise<void> | void;
  onResendVerification: (email: string, portal: 'student') => Promise<void> | void;
}

export default function RefugeeLogin({
  onLogin,
  onSocialAuth,
  onSignup,
  onBack,
  onPasswordReset,
  onResendVerification,
}: RefugeeLoginProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetLoading, setResetLoading] = useState(false);
  const [socialLoading, setSocialLoading] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [verificationSent, setVerificationSent] = useState(false);
  const [verificationLoading, setVerificationLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setVerificationSent(false);
    setLoading(true);
    try {
      await onLogin(email, password);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Invalid credentials. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError('');
    setResetLoading(true);
    try {
      await onPasswordReset(resetEmail, 'student');
      setResetSent(true);
    } catch (error) {
      setResetError(error instanceof Error ? error.message : 'Could not send password reset email.');
    } finally {
      setResetLoading(false);
    }
  };

  const handleSocialLogin = async (provider: OAuthProvider) => {
    setError('');
    setSocialLoading(provider);
    try {
      await onSocialAuth(provider);
    } catch (error) {
      setError(error instanceof Error ? error.message : `Could not start ${provider} sign-in.`);
    } finally {
      setSocialLoading(null);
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
      await onResendVerification(email.trim(), 'student');
      setVerificationSent(true);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not send verification email.');
    } finally {
      setVerificationLoading(false);
    }
  };

  // Forgot Password Screen
  if (showForgotPassword) {
    if (resetSent) {
      return (
        <div className="min-h-screen bg-[linear-gradient(180deg,#ffffff_0%,#f4f8ff_52%,#eef6ff_100%)] flex flex-col">
          <div className="p-4">
            <button onClick={() => { setShowForgotPassword(false); setResetSent(false); }} className="inline-flex items-center gap-2 rounded-full border border-blue-100 bg-white/85 px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:border-blue-200 hover:text-blue-700">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[linear-gradient(135deg,#60a5fa_0%,#8b5cf6_100%)] text-white">
                <ArrowLeft className="h-4 w-4" />
              </span>
              <span>Back to login</span>
            </button>
          </div>

          <div className="flex-1 flex flex-col items-center justify-center px-6 -mt-16">
            <div className="relative mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-[28px] bg-[linear-gradient(135deg,#3b82f6_0%,#7c3aed_100%)] shadow-[0_18px_40px_rgba(59,130,246,0.22)]">
              <svg className="w-8 h-8 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              <div className="absolute -bottom-1 -right-1 h-6 w-6 rounded-full border-4 border-white bg-emerald-400" />
            </div>
            <h1 className="text-[2rem] font-semibold tracking-tight text-slate-700 mb-3 text-center">Email sent successfully</h1>
            <p className="text-slate-500 text-center mb-8 max-w-sm">
              We've sent a password reset link to <span className="font-medium">{resetEmail}</span>
            </p>
            <p className="text-sm text-gray-500 text-center mb-8">
              Didn't receive the email? Check your spam folder or try again.
            </p>
            <Button
              onClick={() => { setShowForgotPassword(false); setResetSent(false); }}
              className="w-full max-w-sm h-12 rounded-2xl bg-[linear-gradient(135deg,#ef5b2f_0%,#db2777_100%)] text-white shadow-[0_16px_30px_rgba(219,39,119,0.24)] hover:opacity-95"
            >
              Back to login
            </Button>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-[linear-gradient(180deg,#ffffff_0%,#f4f8ff_52%,#eef6ff_100%)] flex flex-col">
        <div className="p-4">
          <button onClick={() => setShowForgotPassword(false)} className="inline-flex items-center gap-2 rounded-full border border-blue-100 bg-white/85 px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:border-blue-200 hover:text-blue-700">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[linear-gradient(135deg,#60a5fa_0%,#8b5cf6_100%)] text-white">
              <ArrowLeft className="h-4 w-4" />
            </span>
            <span>Back</span>
          </button>
        </div>

        <div className="flex-1 flex flex-col px-6 py-8">
          <div className="mx-auto w-full max-w-md">
          <div className="mb-8 text-center">
            <div className="relative mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-[28px] bg-[linear-gradient(135deg,#3b82f6_0%,#7c3aed_100%)] shadow-[0_18px_40px_rgba(59,130,246,0.22)]">
              <Sparkles className="h-9 w-9 text-white" />
              <div className="absolute -bottom-1 -right-1 h-6 w-6 rounded-full border-4 border-white bg-emerald-400" />
            </div>
            <h1 className="mt-4 text-[2rem] font-semibold tracking-tight text-slate-700">Forgot password?</h1>
            <p className="mt-2 text-sm text-slate-500">
              No worries! Enter your email address and we'll send you a link to reset your password.
            </p>
          </div>

          <form onSubmit={handleForgotPassword} className="space-y-4">
            {resetError && (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-3">
                <p className="text-sm text-red-600">{resetError}</p>
              </div>
            )}
            <div className="mb-6">
              <label className="mb-2 block text-sm font-medium text-slate-700">Email</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <Input
                  type="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="your.email@example.com"
                  className="h-12 rounded-2xl border-slate-200 bg-slate-50/80 pl-10 shadow-none focus-visible:ring-blue-200"
                  required
                />
              </div>
            </div>

            <Button
              type="submit"
              disabled={resetLoading}
              className="w-full h-12 rounded-2xl bg-[linear-gradient(135deg,#ef5b2f_0%,#db2777_100%)] text-white shadow-[0_16px_30px_rgba(219,39,119,0.24)] hover:opacity-95 disabled:opacity-60"
            >
              {resetLoading ? 'Sending reset link...' : 'Send reset link'}
            </Button>
          </form>
          </div>
        </div>
      </div>
    );
  }

  // Login Screen
  return (
    <div className="min-h-screen bg-[linear-gradient(180deg,#ffffff_0%,#f4f8ff_52%,#eef6ff_100%)] flex flex-col">
      {/* Header */}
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

      {/* Content */}
      <div className="flex-1 flex flex-col px-6 py-8">
        {/* Logo/Title */}
        <div className="text-center mb-8">
          <div className="relative mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-[28px] bg-[linear-gradient(135deg,#3b82f6_0%,#7c3aed_100%)] shadow-[0_18px_40px_rgba(59,130,246,0.22)]">
            <Sparkles className="h-9 w-9 text-white" />
            <div className="absolute -bottom-1 -right-1 h-6 w-6 rounded-full border-4 border-white bg-emerald-400" />
          </div>
          <h1 className="mt-4 text-[2rem] font-semibold tracking-tight text-slate-700">Welcome back</h1>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex-1 flex flex-col">
          {error && (
            <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 p-3">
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
          {verificationSent && (
            <div className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-3">
              <p className="text-sm text-emerald-700">Verification email sent. Check your inbox and spam folder.</p>
            </div>
          )}
          <div className="mb-6 space-y-4">
            {/* Email Input */}
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Email</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="your.email@example.com"
                  className="h-12 rounded-2xl border-slate-200 bg-slate-50/80 pl-10 shadow-none focus-visible:ring-blue-200"
                  required
                />
              </div>
            </div>

            {/* Password Input */}
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <Input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="h-12 rounded-2xl border-slate-200 bg-slate-50/80 pl-10 pr-10 shadow-none focus-visible:ring-blue-200"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            {/* Forgot Password Link */}
            <div className="text-right">
              <button
                type="button"
                onClick={handleResendVerification}
                disabled={verificationLoading}
                className="mr-4 text-sm font-medium text-violet-600 disabled:opacity-60"
              >
                {verificationLoading ? 'Sending...' : 'Resend verification'}
              </button>
              <button
                type="button"
                onClick={() => setShowForgotPassword(true)}
                className="text-sm font-medium text-violet-600"
              >
                Forgot password?
              </button>
            </div>
          </div>

          {/* Sign In Button */}
          <Button
            type="submit"
            disabled={loading}
            className="mb-4 h-12 w-full rounded-2xl bg-[linear-gradient(135deg,#ef5b2f_0%,#db2777_100%)] text-white shadow-[0_16px_30px_rgba(219,39,119,0.24)] hover:opacity-95"
          >
            {loading ? 'Signing in...' : 'Sign in'}
          </Button>

          {/* Divider */}
          <div className="flex items-center my-6">
            <div className="flex-1 border-t border-gray-300"></div>
            <span className="px-4 text-sm text-gray-500">OR</span>
            <div className="flex-1 border-t border-gray-300"></div>
          </div>

          {/* Google Sign In */}
          <button
            type="button"
            onClick={() => handleSocialLogin('google')}
            disabled={Boolean(socialLoading)}
            className="mb-4 flex h-12 w-full items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
            <span className="font-medium text-slate-700">
              {socialLoading === 'google' ? 'Connecting...' : 'Continue with Google'}
            </span>
          </button>

          <div className="mb-8">
            <p className="mb-4 text-center text-sm text-slate-500">Sign in with social networks</p>
            <div className="flex items-center justify-center gap-4">
              {[
                { provider: 'facebook' as const, label: 'f', title: 'Facebook', className: 'text-[#1877F2]' },
                { provider: 'twitter' as const, label: 'X', title: 'X', className: 'text-slate-900' },
                { provider: 'linkedin_oidc' as const, label: 'in', title: 'LinkedIn', className: 'text-[#0A66C2]' },
                { provider: 'apple' as const, label: 'A', title: 'Apple', className: 'text-slate-900' },
              ].map((item) => (
                <button
                  key={item.provider}
                  type="button"
                  onClick={() => handleSocialLogin(item.provider)}
                  disabled={Boolean(socialLoading)}
                  className={`flex h-12 w-12 items-center justify-center rounded-full border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md disabled:opacity-60 ${item.className}`}
                  aria-label={`Continue with ${item.title}`}
                  title={`Continue with ${item.title}`}
                >
                  <span className="text-base font-semibold">{socialLoading === item.provider ? '...' : item.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Sign Up Link */}
          <div className="text-center">
            <span className="text-gray-600">Don't have an account? </span>
            <button
              type="button"
              onClick={onSignup}
              className="font-medium text-violet-600"
            >
              Sign up
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
