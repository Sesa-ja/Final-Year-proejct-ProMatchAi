import { useEffect, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { supabase } from '../utils/supabase/client';
import { toast } from './ui/toast';

interface ResetPasswordProps {
  onComplete: (portal: 'student' | 'employer' | 'admin') => void;
  onBack: () => void;
}

const getPortalFromState = (): 'student' | 'employer' | 'admin' => {
  const params = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const next = params.get('portal') || hashParams.get('portal') || localStorage.getItem('promatchai_password_reset_portal');
  return next === 'admin' || next === 'employer' ? next : 'student';
};

export default function ResetPassword({ onComplete, onBack }: ResetPasswordProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const [portal] = useState(getPortalFromState);

  useEffect(() => {
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const errorDescription = hashParams.get('error_description');
    if (errorDescription) {
      const message = decodeURIComponent(errorDescription.replace(/\+/g, ' '));
      setError(message);
      toast.error('Recovery link expired. Please request a new password reset email.', 'Reset Link Expired');
    }

    supabase.auth.getSession().then(({ data }) => {
      setReady(Boolean(data.session));
    });

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || session) {
        setReady(true);
      }
    });

    return () => data.subscription.unsubscribe();
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');

    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      toast.warning('Password must be at least 8 characters.', 'Password Too Short');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      toast.warning('Passwords do not match.', 'Check Password');
      return;
    }

    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);

    if (error) {
      setError(error.message);
      toast.error(error.message, 'Password Update Failed');
      return;
    }

    localStorage.removeItem('promatchai_password_reset_portal');
    toast.success('Your password has been updated. Please sign in again.', 'Password Updated');
    await supabase.auth.signOut();
    onComplete(portal);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[linear-gradient(180deg,#ffffff_0%,#f4f8ff_52%,#eef6ff_100%)]">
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

      <div className="flex flex-1 items-center justify-center px-6 py-10">
        <div className="w-full max-w-md">
          <div className="mb-8 text-center">
            <div className="relative mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-[28px] bg-[linear-gradient(135deg,#3b82f6_0%,#7c3aed_100%)] shadow-[0_18px_40px_rgba(59,130,246,0.22)]">
              <ShieldCheck className="h-9 w-9 text-white" />
              <div className="absolute -bottom-1 -right-1 h-6 w-6 rounded-full border-4 border-white bg-emerald-400" />
            </div>
            <h1 className="text-[2rem] font-semibold tracking-tight text-slate-700">Reset password</h1>
            <p className="mt-2 text-sm text-slate-500">Create a new password for your account.</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-3">
                <p className="text-sm text-red-600">{error}</p>
                <p className="mt-2 text-xs text-red-500">Request a fresh reset email if the link is expired or already used.</p>
              </div>
            )}

            {!ready && !error && (
              <div className="rounded-2xl border border-blue-200 bg-blue-50 p-3">
                <p className="text-sm text-blue-700">Checking your recovery link...</p>
              </div>
            )}

            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">New password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <Input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="At least 8 characters"
                  className="h-12 rounded-2xl border-slate-200 bg-slate-50/80 pl-10 pr-10 shadow-none focus-visible:ring-blue-200"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Confirm password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <Input
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Re-enter password"
                  className="h-12 rounded-2xl border-slate-200 bg-slate-50/80 pl-10 shadow-none focus-visible:ring-blue-200"
                  required
                />
              </div>
            </div>

            <Button
              type="submit"
              disabled={loading || (!ready && !error)}
              className="h-12 w-full rounded-2xl bg-[linear-gradient(135deg,#ef5b2f_0%,#db2777_100%)] text-white shadow-[0_16px_30px_rgba(219,39,119,0.24)] hover:opacity-95 disabled:opacity-60"
            >
              {loading ? 'Updating password...' : 'Update password'}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
