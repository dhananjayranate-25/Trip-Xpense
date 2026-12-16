import React, { useState } from 'react';
import { Lock, Unlock } from 'lucide-react';

interface AdminLockViewProps {
  onAdminLogin: (id: string, pass: string) => Promise<boolean>;
}

export const AdminLockView: React.FC<AdminLockViewProps> = ({ onAdminLogin }) => {
  const [adminId, setAdminId] = useState('');
  const [adminPass, setAdminPass] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const ok = await onAdminLogin(adminId, adminPass);
      if (!ok) {
        setError('Invalid Admin ID or Password.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="app-shell" style={{ justifyContent: 'center', padding: 20 }}>
      <div className="hero-card" style={{ textAlign: 'center' }}>
        <div
          style={{
            width: 56,
            height: 56,
            borderRadius: 16,
            background: 'rgba(255, 255, 255, 0.16)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 12,
          }}
        >
          <Lock size={28} />
        </div>
        <h1 style={{ margin: '0 0 6px', fontSize: 22 }}>Trip Xpense</h1>
        <p style={{ margin: 0, fontSize: 13, opacity: 0.9 }}>
          Admin Lock — Enter Admin ID &amp; Password to continue
        </p>
      </div>

      <div className="card">
        <form onSubmit={handleSubmit}>
          {error && <p className="text-error">{error}</p>}
          <label className="label">Admin ID</label>
          <input
            className="field"
            value={adminId}
            onChange={(e) => setAdminId(e.target.value)}
            placeholder="Enter Admin ID"
            autoComplete="username"
            autoFocus
            required
          />
          <label className="label">Password</label>
          <input
            className="field"
            type="password"
            value={adminPass}
            onChange={(e) => setAdminPass(e.target.value)}
            placeholder="Enter Password"
            autoComplete="current-password"
            required
          />
          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%' }}
            disabled={loading}
          >
            <Unlock size={16} /> {loading ? 'Verifying...' : 'Login as Admin'}
          </button>
        </form>
      </div>
    </div>
  );
};
