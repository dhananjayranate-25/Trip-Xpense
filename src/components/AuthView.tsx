import React, { useState } from 'react';
import { Wallet, WifiOff } from 'lucide-react';
import { TripRepository } from '../data/tripRepository';
import {
  firebaseResetPassword,
  firebaseSignInEmail,
  firebaseSignInGoogle,
  firebaseSignUpEmail,
  isFirebaseConfigured,
} from '../services/firebaseSync';
import type { AppUser } from '../types/models';

export const AuthView: React.FC<{ onSignedIn: (user: AppUser) => void }> = ({ onSignedIn }) => {
  const [isSignUp, setIsSignUp] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const firebaseReady = isFirebaseConfigured();

  const handleOfflineContinue = async (customEmail?: string, customName?: string) => {
    const now = Date.now();
    const user: AppUser = {
      id: 'local-default-user',
      email: customEmail || 'local@tripxpense.app',
      displayName: customName || 'Local Traveler',
      defaultCurrency: 'INR',
      isFirebaseBacked: false,
      createdAt: now,
      updatedAt: now,
    };
    await TripRepository.saveUser(user);
    onSignedIn(user);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!firebaseReady) {
      await handleOfflineContinue(email.trim(), name.trim() || email.split('@')[0]);
      return;
    }
    setLoading(true);
    try {
      const cred = isSignUp
        ? await firebaseSignUpEmail(email.trim(), password)
        : await firebaseSignInEmail(email.trim(), password);
      const u = cred.user;
      const now = Date.now();
      const user: AppUser = {
        id: u.uid,
        email: u.email ?? email.trim(),
        displayName: u.displayName || name.trim() || 'Traveler',
        photoUrl: u.photoURL ?? undefined,
        defaultCurrency: 'INR',
        isFirebaseBacked: true,
        createdAt: now,
        updatedAt: now,
      };
      await TripRepository.saveUser(user);
      onSignedIn(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    if (!firebaseReady) {
      setError('Firebase env keys are not configured. Use Offline Local Mode below.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const cred = await firebaseSignInGoogle();
      const u = cred.user;
      const now = Date.now();
      const user: AppUser = {
        id: u.uid,
        email: u.email ?? '',
        displayName: u.displayName ?? 'Traveler',
        photoUrl: u.photoURL ?? undefined,
        defaultCurrency: 'INR',
        isFirebaseBacked: true,
        createdAt: now,
        updatedAt: now,
      };
      await TripRepository.saveUser(user);
      onSignedIn(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async () => {
    if (!firebaseReady) {
      setInfo('Password reset requires Firebase configuration.');
      return;
    }
    if (!email.includes('@')) {
      setError('Enter your email address first.');
      return;
    }
    await firebaseResetPassword(email.trim());
    setInfo(`Password reset email sent to ${email.trim()}`);
  };

  return (
    <div className="app-shell" style={{ justifyContent: 'center', padding: 20 }}>
      <div className="hero-card" style={{ textAlign: 'center' }}>
        <div
          style={{
            width: 60,
            height: 60,
            borderRadius: '50%',
            background: 'rgba(20, 184, 166, 0.2)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 10,
          }}
        >
          <Wallet size={30} color="#14B8A6" />
        </div>
        <h1 style={{ margin: '0 0 4px', fontSize: 26 }}>Trip Xpense</h1>
        <p style={{ margin: 0, fontSize: 13, color: '#CBD5E1' }}>
          Plan Together. Spend Smarter. Settle Easier.
        </p>
      </div>

      {!firebaseReady && (
        <div className="card" style={{ borderColor: '#0284C7', fontSize: 12 }}>
          Firebase environment keys are not configured. All offline IndexedDB features work
          immediately in <strong>Offline Local Mode</strong>.
        </div>
      )}

      {error && (
        <div className="card text-error" style={{ borderColor: 'var(--error)', fontSize: 13 }}>
          {error}
        </div>
      )}
      {info && (
        <div className="card text-teal" style={{ borderColor: 'var(--teal)', fontSize: 13 }}>
          {info}
        </div>
      )}

      <form className="card" onSubmit={handleSubmit}>
        {isSignUp && (
          <>
            <label className="label">Full Name</label>
            <input
              className="field"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Dhanu"
              required
            />
          </>
        )}
        <label className="label">Email Address</label>
        <input
          className="field"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          required
        />
        <label className="label">Password</label>
        <input
          className="field"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Minimum 6 characters"
          minLength={6}
          required
        />

        {!isSignUp && (
          <div style={{ textAlign: 'right', marginBottom: 10 }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleReset}
              style={{ border: 'none', color: 'var(--royal)' }}
            >
              Forgot Password?
            </button>
          </div>
        )}

        <button className="btn btn-primary" style={{ width: '100%', marginBottom: 10 }} disabled={loading}>
          {loading ? 'Please wait...' : isSignUp ? 'Create Account' : 'Sign In'}
        </button>

        <button
          type="button"
          className="btn btn-outline"
          style={{ width: '100%', marginBottom: 10 }}
          onClick={handleGoogle}
          disabled={loading}
        >
          Continue with Google
        </button>

        <button
          type="button"
          className="btn btn-outline"
          style={{ width: '100%', border: 'none' }}
          onClick={() => setIsSignUp(!isSignUp)}
        >
          {isSignUp ? 'Already have an account? Sign In' : 'New here? Create Account'}
        </button>
      </form>

      <button
        type="button"
        className="btn btn-teal"
        style={{ width: '100%' }}
        onClick={() => handleOfflineContinue()}
      >
        <WifiOff size={18} />
        Continue in Offline Local Mode
      </button>
      <footer className="app-footer">
        Trip Xpense &bull; Created by <strong>Dhananjay Ranate</strong>
      </footer>
    </div>
  );
};
