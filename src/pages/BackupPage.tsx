import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Archive, CheckCircle2, CloudDownload, CloudUpload, Download, FileDown, FileUp, HardDrive, ShieldAlert, Upload } from 'lucide-react';
import type { BackupData, MenuItem } from '../types';
import { Button, LoadingState, PageHeader, StatusPill } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ToastProvider';
import { buildBackup, downloadFile, downloadJson, parseBackup, restoreBackup } from '../lib/backup';
import { db } from '../lib/database';
import { parseCsv, toCsv } from '../lib/csv';
import { backupToGoogleDrive, getSavedDriveClientId, restoreFromGoogleDrive, saveDriveClientId } from '../lib/googleDrive';

interface BackupSummary {
  backup: BackupData;
  source: string;
}

export function BackupPage() {
  const counts = useLiveQuery(async () => {
    const [users, categories, menuItems, bills, adjustments] = await Promise.all([
      db.users.count(), db.categories.count(), db.menuItems.count(), db.bills.count(), db.adjustments.count()
    ]);
    return { users, categories, menuItems, bills, adjustments };
  }, []);
  const allMenuItems = useLiveQuery(() => db.menuItems.toArray(), []);
  const allCategories = useLiveQuery(() => db.categories.toArray(), []);
  const { logout } = useAuth();
  const { showToast } = useToast();
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const [backupSummary, setBackupSummary] = useState<BackupSummary | null>(null);
  const [driveClientId, setDriveClientId] = useState(getSavedDriveClientId());
  const [working, setWorking] = useState<'export' | 'restore' | 'drive-backup' | 'drive-restore' | 'csv' | null>(null);
  const [driveMessage, setDriveMessage] = useState('');

  async function exportJsonBackup() {
    setWorking('export');
    try {
      const backup = await buildBackup();
      const date = new Date().toISOString().slice(0, 10);
      downloadJson(`common-ground-pos-backup-${date}.json`, backup);
      showToast('A complete local backup has been downloaded.');
    } catch {
      showToast('Could not create the JSON backup.', 'error');
    } finally {
      setWorking(null);
    }
  }

  async function chooseJsonFile(file?: File) {
    if (!file) return;
    try {
      const backup = parseBackup(await file.text());
      setBackupSummary({ backup, source: file.name });
      showToast('Backup checked. Review its contents before restoring.');
    } catch (error) {
      setBackupSummary(null);
      showToast(error instanceof Error ? error.message : 'This backup file could not be read.', 'error');
    }
    if (jsonInputRef.current) jsonInputRef.current.value = '';
  }

  async function applyRestore() {
    if (!backupSummary) return;
    const detail = backupSummary.backup;
    const approved = window.confirm(
      `Replace all local cafe data with “${backupSummary.source}”? This replaces ${detail.tables.bills.length} bills, menu items, settings and user accounts on this device. The action cannot be undone. Export a backup first if needed.`
    );
    if (!approved) return;

    setWorking('restore');
    try {
      await restoreBackup(detail);
      setBackupSummary(null);
      showToast('Backup restored. Sign in again using an account in that backup.');
      logout();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'The backup could not be restored.', 'error');
    } finally {
      setWorking(null);
    }
  }

  async function exportMenuCsv() {
    if (!allMenuItems) return;
    const csv = toCsv(
      ['name', 'category', 'price', 'taxRate', 'available'],
      allMenuItems.map((item) => [item.name, item.category, item.price, item.taxRate, item.available])
    );
    downloadFile('cafe-menu.csv', csv, 'text/csv;charset=utf-8');
    showToast('Menu CSV exported.');
  }

  function downloadTemplate() {
    const csv = toCsv(['name', 'category', 'price', 'taxRate', 'available'], [
      ['Honey oat latte', 'Coffee', 230, 5, true],
      ['Lemon iced tea', 'Tea', 150, 5, true]
    ]);
    downloadFile('cafe-menu-template.csv', csv, 'text/csv;charset=utf-8');
  }

  async function importMenuCsv(file?: File) {
    if (!file || !allCategories || !allMenuItems) return;
    setWorking('csv');
    try {
      const rows = parseCsv(await file.text());
      if (rows.length < 2) throw new Error('The CSV is empty or has no item rows.');
      const headers = rows[0].map((header) => header.replace(/^﻿/, '').trim().toLowerCase().replace(/[\s_]/g, ''));
      const required = ['name', 'category', 'price', 'taxrate'];
      if (!required.every((header) => headers.includes(header))) throw new Error('CSV columns must include name, category, price and taxRate.');
      const column = (name: string) => headers.indexOf(name);
      const categoryNames = new Map(allCategories.map((category) => [category.name.toLowerCase(), category.name]));
      const existingNames = new Set(allMenuItems.map((item) => item.name.trim().toLowerCase()));
      const pendingNames = new Set<string>();
      const now = new Date().toISOString();
      const additions: Omit<MenuItem, 'id'>[] = [];
      const issues: string[] = [];

      rows.slice(1).forEach((row, index) => {
        const rowNumber = index + 2;
        const name = row[column('name')]?.trim() ?? '';
        const categoryInput = row[column('category')]?.trim() ?? '';
        const category = categoryNames.get(categoryInput.toLowerCase());
        const price = Number(row[column('price')]);
        const taxRate = Number(row[column('taxrate')]);
        const availableColumn = column('available');
        const availableValue = availableColumn === -1 ? 'true' : (row[availableColumn] ?? 'true').trim().toLowerCase();
        const available = !['false', 'no', '0', 'unavailable'].includes(availableValue);
        if (!name) { issues.push(`Row ${rowNumber}: missing item name.`); return; }
        if (!category) { issues.push(`Row ${rowNumber}: “${categoryInput || 'blank'}” is not an existing category.`); return; }
        if (!Number.isFinite(price) || price <= 0) { issues.push(`Row ${rowNumber}: price must be greater than zero.`); return; }
        if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) { issues.push(`Row ${rowNumber}: tax must be between 0 and 100.`); return; }
        const normalizedName = name.toLowerCase();
        if (existingNames.has(normalizedName) || pendingNames.has(normalizedName)) { issues.push(`Row ${rowNumber}: “${name}” already exists and was skipped.`); return; }
        pendingNames.add(normalizedName);
        additions.push({ name, category, price, taxRate, available, createdAt: now, updatedAt: now });
      });

      if (additions.length === 0) throw new Error(issues.slice(0, 3).join(' ') || 'No valid new menu items were found.');
      const warning = issues.length ? `\n\n${issues.length} row(s) will be skipped. First issue: ${issues[0]}` : '';
      if (!window.confirm(`Add ${additions.length} new menu item(s) from ${file.name}? Existing items will not be changed.${warning}`)) return;
      await db.menuItems.bulkAdd(additions);
      showToast(`${additions.length} menu item${additions.length === 1 ? '' : 's'} imported.${issues.length ? ` ${issues.length} row(s) skipped.` : ''}`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not import the menu CSV.', 'error');
    } finally {
      setWorking(null);
      if (csvInputRef.current) csvInputRef.current.value = '';
    }
  }

  async function backupToDrive() {
    saveDriveClientId(driveClientId);
    setWorking('drive-backup');
    setDriveMessage('Connecting securely to Google Drive…');
    try {
      await backupToGoogleDrive(driveClientId);
      setDriveMessage(`Backup updated in this Google account at ${new Intl.DateTimeFormat('en-IN', { timeStyle: 'short' }).format(new Date())}.`);
      showToast('Backup saved to Google Drive app data.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Google Drive backup failed.';
      setDriveMessage(message);
      showToast(message, 'error');
    } finally {
      setWorking(null);
    }
  }

  async function restoreFromDrive() {
    saveDriveClientId(driveClientId);
    setWorking('drive-restore');
    setDriveMessage('Looking for the latest cafe backup…');
    try {
      const backup = await restoreFromGoogleDrive(driveClientId);
      setBackupSummary({ backup, source: 'Google Drive · Common Ground cafe backup' });
      setDriveMessage(`Backup from ${new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(backup.exportedAt))} is ready to review.`);
      showToast('Drive backup downloaded. Review before restoring local data.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Google Drive restore failed.';
      setDriveMessage(message);
      showToast(message, 'error');
    } finally {
      setWorking(null);
    }
  }

  if (!counts || !allMenuItems || !allCategories) return <LoadingState label="Checking local backup contents…" />;

  const backup = backupSummary?.backup;
  return (
    <>
      <PageHeader title="Backup & restore" description="Keep a portable copy of your cafe data. Your browser database remains the primary source of truth." />

      <section className="backup-status-banner">
        <div className="backup-status-icon"><HardDrive size={20} /></div>
        <div><strong>Local database is active</strong><p>IndexedDB stores your menu, bills, team and settings on this device. No server is required.</p></div>
        <StatusPill tone="success"><span className="pill-dot" /> Primary storage</StatusPill>
      </section>

      <div className="backup-grid">
        <section className="surface-panel backup-card backup-primary-card">
          <div className="backup-card-icon"><Archive size={20} /></div>
          <span className="eyebrow">PORTABLE BACKUP</span>
          <h3>Export or restore JSON</h3>
          <p>Save a full snapshot of your local cafe data and restore it on this browser later.</p>
          <div className="backup-count-grid"><span><strong>{counts.menuItems}</strong> menu items</span><span><strong>{counts.bills}</strong> bills</span><span><strong>{counts.users}</strong> users</span><span><strong>{counts.adjustments}</strong> adjustments</span></div>
          <div className="backup-card-actions"><Button onClick={exportJsonBackup} disabled={working !== null}><Download size={16} />{working === 'export' ? 'Preparing…' : 'Download JSON backup'}</Button><Button variant="secondary" onClick={() => jsonInputRef.current?.click()} disabled={working !== null}><Upload size={16} /> Choose backup file</Button></div>
          <input ref={jsonInputRef} className="sr-only" type="file" accept=".json,application/json" onChange={(event) => chooseJsonFile(event.target.files?.[0])} />
          <div className="backup-security-note"><ShieldAlert size={15} /><span>JSON includes salted password hashes for account portability. Keep backup files private.</span></div>
        </section>

        <section className="surface-panel backup-card csv-card">
          <div className="backup-card-icon backup-card-icon-sage"><FileDown size={20} /></div>
          <span className="eyebrow">SPREADSHEET FRIENDLY</span>
          <h3>Menu CSV tools</h3>
          <p>Use CSV to make menu edits in a spreadsheet, then import only new rows. Existing items are never overwritten.</p>
          <div className="csv-format-preview"><span>name</span><span>category</span><span>price</span><span>taxRate</span><span>available</span></div>
          <div className="backup-card-actions"><Button variant="soft" onClick={exportMenuCsv}><Download size={16} /> Export menu CSV</Button><Button variant="secondary" onClick={() => csvInputRef.current?.click()} disabled={working !== null}><FileUp size={16} />{working === 'csv' ? 'Importing…' : 'Import new items'}</Button></div>
          <button type="button" className="text-link-button" onClick={downloadTemplate}>Download CSV sample template</button>
          <input ref={csvInputRef} className="sr-only" type="file" accept=".csv,text/csv" onChange={(event) => importMenuCsv(event.target.files?.[0])} />
        </section>

        <section className="surface-panel backup-card drive-card">
          <div className="backup-card-icon backup-card-icon-blue"><CloudUpload size={20} /></div>
          <span className="eyebrow">OPTIONAL · INTERNET REQUIRED</span>
          <h3>Google Drive backup</h3>
          <p>Store one encrypted-in-transit JSON snapshot in this Google account’s hidden app data folder. Local billing keeps working without Drive.</p>
          <label className="form-field drive-client-field"><span className="field-label">Google OAuth Client ID</span><input className="text-input" value={driveClientId} onChange={(event) => setDriveClientId(event.target.value)} placeholder="123…apps.googleusercontent.com" autoComplete="off" /><span className="field-hint">Configure OAuth for this app’s web origin and enable the Google Drive API.</span></label>
          <div className="drive-actions"><Button onClick={backupToDrive} disabled={working !== null || !driveClientId.trim()}><CloudUpload size={16} />{working === 'drive-backup' ? 'Backing up…' : 'Back up to Drive'}</Button><Button variant="secondary" onClick={restoreFromDrive} disabled={working !== null || !driveClientId.trim()}><CloudDownload size={16} />{working === 'drive-restore' ? 'Checking Drive…' : 'Find Drive backup'}</Button></div>
          {driveMessage && <p className="drive-status-message" role="status">{driveMessage}</p>}
        </section>
      </div>

      {backup && <section className="restore-preview surface-panel">
        <div className="restore-preview-heading"><div className="restore-preview-icon"><CheckCircle2 size={18} /></div><div><h3>Backup ready to restore</h3><p>{backupSummary?.source} · exported {new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(backup.exportedAt))}</p></div><Button variant="ghost" size="sm" onClick={() => setBackupSummary(null)}>Dismiss</Button></div>
        <div className="restore-summary"><span><strong>{backup.tables.menuItems.length}</strong> menu items</span><span><strong>{backup.tables.categories.length}</strong> categories</span><span><strong>{backup.tables.bills.length}</strong> bills</span><span><strong>{backup.tables.adjustments.length}</strong> adjustments</span><span><strong>{backup.tables.users.length}</strong> users</span></div>
        <div className="restore-danger-row"><p>This replaces all cafe data currently on this device, including users and completed bills.</p><Button variant="danger" onClick={applyRestore} disabled={working !== null}>{working === 'restore' ? 'Restoring…' : 'Restore this backup'}</Button></div>
      </section>}

      <div className="backup-help-row"><FileUp size={17} /><span>CSV import adds new menu items only. Use JSON for complete local restore and transfer. Bills are always preserved as immutable records.</span></div>
    </>
  );
}
