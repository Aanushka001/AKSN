import { useEffect, useState } from 'react';
import { getProfile, updateProfile } from '../lib/api';

export default function ProfilePage() {
  const [profile, setProfile] = useState(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    getProfile()
      .then((p) => {
        setProfile(p);
        setFullName(p.fullName || '');
        setPhone(p.phone || '');
      })
      .catch((err) => setError(err.message));
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      const updated = await updateProfile({ fullName: fullName.trim(), phone: phone.trim() });
      setProfile(updated);
      setSaved(true);
    } catch (err) {
      const fieldError = err.details?.[0]?.message;
      setError(fieldError || err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!profile) return error ? <div className="alert error">{error}</div> : <p className="muted center">Loading…</p>;

  return (
    <div className="narrow">
      <h1>Profile</h1>
      <form className="card stack" onSubmit={handleSubmit}>
        <label>
          Email
          <input value={profile.email} disabled />
        </label>
        <label>
          Full name
          <input value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={100} />
        </label>
        <label>
          Phone
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" inputMode="tel" />
        </label>
        {error && <div className="alert error" role="alert">{error}</div>}
        {saved && <div className="alert success" role="status">Saved.</div>}
        <button type="submit" className="button" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
      </form>
    </div>
  );
}
