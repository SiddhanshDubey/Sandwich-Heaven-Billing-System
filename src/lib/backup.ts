import type { BackupData, Bill, BillAdjustment, Category, MenuItem, Settings, User } from '../types';
import { db } from './database';

export async function buildBackup(): Promise<BackupData> {
  const [users, categories, menuItems, bills, adjustments, settings, meta] = await Promise.all([
    db.users.toArray(),
    db.categories.toArray(),
    db.menuItems.toArray(),
    db.bills.toArray(),
    db.adjustments.toArray(),
    db.settings.toArray(),
    db.meta.toArray()
  ]);

  return {
    app: 'common-ground-cafe-pos',
    version: 1,
    exportedAt: new Date().toISOString(),
    tables: { users, categories, menuItems, bills, adjustments, settings, meta }
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function parseBackup(text: string): BackupData {
  const parsed: unknown = JSON.parse(text);
  if (!isObject(parsed) || parsed.app !== 'common-ground-cafe-pos' || parsed.version !== 1 || !isObject(parsed.tables)) {
    throw new Error('This file is not a supported Common Ground POS backup.');
  }

  const tables = parsed.tables;
  const requiredTables = ['users', 'categories', 'menuItems', 'bills', 'adjustments', 'settings', 'meta'];
  if (!requiredTables.every((name) => Array.isArray(tables[name]))) {
    throw new Error('The backup is incomplete or has an invalid table structure.');
  }

  const backup = parsed as unknown as BackupData;
  if (!backup.tables.settings.some((setting) => setting?.id === 'primary')) {
    throw new Error('The backup does not include primary cafe settings.');
  }
  const hasActiveAdmin = backup.tables.users.some((user) =>
    user?.active && user.role === 'admin' && /^[0-9a-f]{32}$/i.test(user.passwordSalt) && /^[0-9a-f]{64}$/i.test(user.passwordHash)
  );
  if (!hasActiveAdmin) throw new Error('The backup must include an active administrator with a valid local credential.');
  return backup;
}

export async function restoreBackup(backup: BackupData): Promise<void> {
  await db.transaction(
    'rw',
    [db.users, db.categories, db.menuItems, db.bills, db.adjustments, db.settings, db.meta],
    async () => {
      await Promise.all([
        db.users.clear(),
        db.categories.clear(),
        db.menuItems.clear(),
        db.bills.clear(),
        db.adjustments.clear(),
        db.settings.clear(),
        db.meta.clear()
      ]);
      await Promise.all([
        backup.tables.users.length ? db.users.bulkPut(backup.tables.users as User[]) : Promise.resolve(),
        backup.tables.categories.length ? db.categories.bulkPut(backup.tables.categories as Category[]) : Promise.resolve(),
        backup.tables.menuItems.length ? db.menuItems.bulkPut(backup.tables.menuItems as MenuItem[]) : Promise.resolve(),
        backup.tables.bills.length ? db.bills.bulkPut(backup.tables.bills as Bill[]) : Promise.resolve(),
        backup.tables.adjustments.length ? db.adjustments.bulkPut(backup.tables.adjustments as BillAdjustment[]) : Promise.resolve(),
        db.settings.bulkPut(backup.tables.settings as Settings[]),
        backup.tables.meta.length ? db.meta.bulkPut(backup.tables.meta) : Promise.resolve()
      ]);
      if (!backup.tables.meta.some((entry) => entry.id === 'seeded' && entry.value === true)) {
        await db.meta.put({ id: 'seeded', value: true });
      }
    }
  );
}

export function downloadFile(fileName: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadJson(fileName: string, value: unknown): void {
  downloadFile(fileName, JSON.stringify(value, null, 2), 'application/json');
}
