import React, { useState } from 'react';
import { X, Mail, Lock, User, AtSign, AlertCircle, Loader2, Film } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const AuthModal: React.FC = () => {
  const {
    isAuthModalOpen,
    setAuthModalOpen,
    authError,
    clearAuthError,
    signInWithGoogle,
    signInWithEmailPassword,
    registerWithEmailPassword,
  } = useApp();

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [handle, setHandle] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isAuthModalOpen) return null;

  const handleClose = () => {
    clearAuthError();
    setAuthModalOpen(false);
  };

  const handleGoogleClick = async () => {
    clearAuthError();
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthError();
    setSubmitting(true);
    try {
      if (mode === 'signin') {
        await signInWithEmailPassword(email, password);
      } else {
        await registerWithEmailPassword(displayName, handle, email, password);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center sm:p-4 bg-black/90 backdrop-blur-xl animate-in fade-in duration-150">
      <div className="relative w-full sm:max-w-md bg-[#0A0A0C] border-t sm:border border-white/[0.14] rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08] bg-black/60">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#F5C518] text-black flex items-center justify-center">
              <Film className="w-4 h-4 fill-current" />
            </div>
            <div>
              <h2 className="text-base font-black text-white uppercase tracking-tight">
                {mode === 'signin' ? 'Sign In to CinePulse' : 'Create Account'}
              </h2>
              <p className="text-[11px] text-[#9BA1A6]">
                Sync diary logs, ratings, lists &amp; friends
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-[#F5C518] hover:text-black border border-white/15 text-white flex items-center justify-center transition-colors"
            aria-label="Close sign in dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          {/* Actionable Auth Error Alert */}
          {authError && (
            <div className="p-3.5 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-200 text-xs leading-relaxed flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </div>
          )}

          {/* Google OAuth Button */}
          <button
            type="button"
            onClick={handleGoogleClick}
            disabled={submitting}
            className="w-full py-3 px-4 rounded-xl bg-white hover:bg-neutral-200 disabled:opacity-60 text-black font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2.5 transition-all active:scale-[0.99]"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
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
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            <span>Continue with Google</span>
          </button>

          <div className="flex items-center gap-3 text-[11px] uppercase tracking-widest text-[#9BA1A6]">
            <span className="h-px flex-1 bg-white/[0.08]" />
            <span>or email</span>
            <span className="h-px flex-1 bg-white/[0.08]" />
          </div>

          {/* Mode Toggle */}
          <div className="grid grid-cols-2 p-1 bg-black border border-white/[0.08] rounded-xl">
            <button
              type="button"
              onClick={() => {
                clearAuthError();
                setMode('signin');
              }}
              className={`py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors ${
                mode === 'signin'
                  ? 'bg-[#F5C518] text-black'
                  : 'text-[#9BA1A6] hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                clearAuthError();
                setMode('signup');
              }}
              className={`py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors ${
                mode === 'signup'
                  ? 'bg-[#F5C518] text-black'
                  : 'text-[#9BA1A6] hover:text-white'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleEmailSubmit} className="space-y-3">
            {mode === 'signup' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#9BA1A6] mb-1">
                    Name
                  </label>
                  <div className="relative">
                    <User className="w-3.5 h-3.5 text-[#9BA1A6] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Alex Mercer"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-black border border-white/[0.12] text-xs text-white focus:outline-none focus:border-[#F5C518]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#9BA1A6] mb-1">
                    Username
                  </label>
                  <div className="relative">
                    <AtSign className="w-3.5 h-3.5 text-[#9BA1A6] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={handle}
                      onChange={(e) => setHandle(e.target.value)}
                      placeholder="alexmercer"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-black border border-white/[0.12] text-xs text-white focus:outline-none focus:border-[#F5C518]"
                    />
                  </div>
                </div>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#9BA1A6] mb-1">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-3.5 h-3.5 text-[#9BA1A6] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-black border border-white/[0.12] text-xs text-white focus:outline-none focus:border-[#F5C518]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#9BA1A6] mb-1">
                Password
              </label>
              <div className="relative">
                <Lock className="w-3.5 h-3.5 text-[#9BA1A6] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-black border border-white/[0.12] text-xs text-white focus:outline-none focus:border-[#F5C518]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-[#F5C518] hover:bg-amber-400 disabled:opacity-60 text-black font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-transform active:scale-[0.99]"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{mode === 'signin' ? 'Sign In with Email' : 'Create CinePulse Account'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
