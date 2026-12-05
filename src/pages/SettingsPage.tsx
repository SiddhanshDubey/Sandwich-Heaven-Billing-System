import { useEffect, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, ShieldCheck, UserRound, UserRoundX } from 'lucide-react';
import type { Role, Settings, User } from '../types';
import { Button, FormField, LoadingState, Modal, PageHeader, StatusPill } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ToastProvider';
import { createCredential } from '../lib/credentials';
import { db } from '../lib/database';

const defaultSettings: Settings = {
  id: 'primary',
  cafeName: '',
  address: '',
  phone: '',
  taxNumber: '',
  receiptFooter: '',
  currency: 'INR',
  defaultTaxRate: 5
};

export function SettingsPage() {
  const settings = useLiveQuery(() => db.settings.get('primary'), []);
  const users = useLiveQuery(() => db.users.toArray().then((accounts) => accounts.sort((a, b) => a.name.localeCompare(b.name))), []);
  const billCount = useLiveQuery(() => db.bills.count(), []);
  const { user: currentUser } = useAuth();
  const { showToast } = useToast();
  const [form, setForm] = useState<Settings>(defaultSettings);
  const [settingsError, setSettingsError] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<Role>('cashier');
  const [userError, setUserError] = useState('');
  const [savingUser, setSavingUser] = useState(false);

  useEffect(() => {
    if (settings) setForm(settings);
  }, [settings]);

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form.cafeName.trim()) {
      setSettingsError('Cafe name is required.');
      return;
    }
    if (!/^[A-Z]{3}$/.test(form.currency)) {
      setSettingsError('Choose a valid three-letter currency code.');
      return;
    }
    if (billCount && settings && form.currency !== settings.currency) {
      setSettingsError('Currency cannot be changed after the first completed bill, to protect historical totals.');
      const users = useLiveQuery(() => db.users.toArray().then((accounts) => accounts.sort((a, b) => a.name.localeCompare(b.name))), []);
    }
    const tax = Number(form.defaultTaxRate);
    if (!Number.isFinite(tax) || tax < 0 || tax > 100) {
      setSettingsError('Default tax must be between 0% and 100%.');
      return;
    }

    setSettingsError('');
    setSavingSettings(true);
    try {
      await db.settings.put({ ...form, cafeName: form.cafeName.trim(), defaultTaxRate: tax });
      showToast('Cafe settings saved locally.');
    } catch {
      showToast('Could not save settings.', 'error');
    } finally {
      setSavingSettings(false);
    }
  }

  async function addUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newName.trim();
    const username = newUsername.trim().toLowerCase();
    if (name.length < 2) { setUserError('Enter the team member’s name.'); return; }
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) { setUserError('Use 3–32 lowercase letters, numbers, dots, dashes or underscores.'); return; }
    if ((users ?? []).some((entry) => entry.username.toLowerCase() === username)) { setUserError('That username is already in use.'); return; }
    if (newPassword.length < 10) { setUserError('Use a password with at least 10 characters.'); return; }

    setSavingUser(true);
    try {
      const credential = await createCredential(newPassword);
      const newUser: User = {
        id: crypto.randomUUID(),
        username,
        name,
        role: newRole,
        ...credential,
        active: true,
        createdAt: new Date().toISOString()
      };
      await db.users.add(newUser);
      showToast(`${name} can now sign in as ${newRole}.`);
      setNewName('');
      setNewUsername('');
      setNewPassword('');
      setNewRole('cashier');
      setUserModalOpen(false);
    } catch {
      setUserError('Could not add this account. Please try again.');
    } finally {
      setSavingUser(false);
    }
  }

  async function toggleUser(account: User) {
    if (account.active && account.id === currentUser?.id) {
      showToast('You cannot deactivate the account you are currently using.', 'error');
      return;
    }
    if (account.active && account.role === 'admin') {
      const activeAdmins = (users ?? []).filter((entry) => entry.active && entry.role === 'admin');
      if (activeAdmins.length <= 1) {
        showToast('Keep at least one active administrator account.', 'error');
        return;
      }
    }
    if (account.active && !window.confirm(`Deactivate ${account.name} (${account.username})? They will no longer be able to sign in. You can reactivate the account later.`)) return;
    await db.users.update(account.id, { active: !account.active });
    showToast(account.active ? 'Account deactivated.' : 'Account reactivated.');
  }

  if (!settings || !users || billCount === undefined) return <LoadingState label="Loading cafe settings…" />;
  const activeAccounts = users.filter((account) => account.active).length;

  return (
    <>
      <PageHeader title="Settings" description="Cafe details, tax defaults and the people who can access this register." />

      <div className="settings-layout">
        <form className="surface-panel settings-card" onSubmit={saveSettings}>
          <div className="settings-card-heading"><div className="settings-section-icon"><ShieldCheck size={19} /></div><div><h3>Cafe & receipt details</h3><p>Shown on your printed receipts.</p></div></div>
          <div className="settings-form-grid">
            <FormField label="Cafe name"><input className="text-input" value={form.cafeName} onChange={(event) => setForm({ ...form, cafeName: event.target.value })} required /></FormField>
            <FormField label="Phone number"><input className="text-input" type="tel" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} placeholder="+91 80 0000 0000" /></FormField>
            <FormField label="Address"><textarea className="text-input textarea-input" rows={3} value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} placeholder="Street, city, postal code" /></FormField>
            <FormField label="Tax registration number"><input className="text-input" value={form.taxNumber} onChange={(event) => setForm({ ...form, taxNumber: event.target.value })} placeholder="Optional" /></FormField>
            <FormField label="Receipt footer"><textarea className="text-input textarea-input" rows={3} value={form.receiptFooter} onChange={(event) => setForm({ ...form, receiptFooter: event.target.value })} placeholder="A friendly note for your guests" /></FormField>
          </div>
          <div className="settings-divider" />
          <div className="settings-subsection-title"><div><h4>Regional defaults</h4><p>Used for new items and bill totals.</p></div></div>
          <div className="settings-inline-fields">
            <FormField label="Currency" hint={billCount > 0 ? 'Locked after the first bill to protect historical totals.' : 'Set this before your first bill.'}><select className="text-input" value={form.currency} onChange={(event) => { setForm({ ...form, currency: event.target.value }); setSettingsError(''); }}><option value="INR">INR · Indian rupee (₹)</option><option value="USD">USD · US dollar ($)</option><option value="EUR">EUR · Euro (€)</option><option value="GBP">GBP · British pound (£)</option><option value="AUD">AUD · Australian dollar (A$)</option><option value="CAD">CAD · Canadian dollar (CA$)</option><option value="SGD">SGD · Singapore dollar (S$)</option></select></FormField>
            <FormField label="Default tax rate (%)" hint="Applied to new menu items. Existing items keep their own rate."><input className="text-input" type="number" min="0" max="100" step="0.1" value={form.defaultTaxRate} onChange={(event) => setForm({ ...form, defaultTaxRate: Number(event.target.value) })} /></FormField>
          </div>
          {settingsError && <div className="form-alert" role="alert">{settingsError}</div>}
          <div className="settings-save-row"><span>Saved only in this browser</span><Button type="submit" disabled={savingSettings}>{savingSettings ? 'Saving…' : 'Save settings'}</Button></div>
        </form>

        <section className="surface-panel users-card">
          <div className="settings-card-heading"><div className="settings-section-icon"><UserRound size={19} /></div><div><h3>Team access</h3><p>{activeAccounts} active account{activeAccounts === 1 ? '' : 's'} on this device.</p></div><Button className="user-add-button" size="sm" onClick={() => { setUserError(''); setUserModalOpen(true); }}><Plus size={16} /> Add user</Button></div>
          <div className="user-list">
            {users.map((account) => (
              <div className={`user-row ${!account.active ? 'user-row-inactive' : ''}`} key={account.id}>
                <div className="user-avatar settings-user-avatar">{account.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</div>
                <div className="user-row-copy"><strong>{account.name}{account.id === currentUser?.id && <span className="you-label">YOU</span>}</strong><span>@{account.username}</span></div>
                <div className="user-row-role"><StatusPill tone={account.role === 'admin' ? 'accent' : 'neutral'}>{account.role}</StatusPill><StatusPill tone={account.active ? 'success' : 'warning'}>{account.active ? 'Active' : 'Inactive'}</StatusPill></div>
                <button type="button" className="icon-button table-action" onClick={() => toggleUser(account)} disabled={account.id === currentUser?.id} aria-label={account.active ? `Deactivate ${account.name}` : `Reactivate ${account.name}`} title={account.id === currentUser?.id ? 'Current account' : account.active ? 'Deactivate account' : 'Reactivate account'}>{account.active ? <UserRoundX size={16} /> : <UserRound size={16} />}</button>
              </div>
            ))}
          </div>
          <div className="local-security-callout"><ShieldCheck size={17} /><span>Passwords are stored as PBKDF2-SHA-256 salted hashes. Accounts are local to this browser; create regular backups.</span></div>
        </section>
      </div>

      <Modal open={userModalOpen} onClose={() => setUserModalOpen(false)} title="Add a team member" description="New account credentials are stored only in this browser.">
        <form className="modal-form" onSubmit={addUser}>
          <FormField label="Full name"><input className="text-input" value={newName} onChange={(event) => setNewName(event.target.value)} autoComplete="name" required /></FormField>
          <FormField label="Username" hint="3–32 characters: letters, numbers, dot, dash or underscore."><input className="text-input" value={newUsername} onChange={(event) => setNewUsername(event.target.value)} autoCapitalize="none" autoComplete="username" required /></FormField>
          <FormField label="Password" hint="Use at least 10 characters."><input className="text-input" type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" required /></FormField>
          <FormField label="Role"><select className="text-input" value={newRole} onChange={(event) => setNewRole(event.target.value as Role)}><option value="cashier">Cashier · billing and bill history</option><option value="admin">Administrator · full access</option></select></FormField>
          {userError && <div className="form-alert" role="alert">{userError}</div>}
          <div className="modal-actions"><Button variant="secondary" onClick={() => setUserModalOpen(false)}>Cancel</Button><Button type="submit" disabled={savingUser}>{savingUser ? 'Creating…' : 'Create account'}</Button></div>
        </form>
      </Modal>
    </>
  );
}
