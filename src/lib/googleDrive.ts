import type { BackupData } from '../types';
import { buildBackup, parseBackup } from './backup';

const clientIdKey = 'common-ground-drive-client-id';
const backupFileName = 'common-ground-cafe-pos-backup.json';
const driveScope = 'https://www.googleapis.com/auth/drive.appdata';
let cachedToken: string | undefined;

export function getSavedDriveClientId(): string {
  return localStorage.getItem(clientIdKey) ?? '';
}

export function saveDriveClientId(value: string): void {
  localStorage.setItem(clientIdKey, value.trim());
}

function loadIdentityScript(): Promise<void> {
  if (window.google?.accounts.oauth2) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-google-identity]');
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Could not load Google sign-in. Check your connection.')), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.googleIdentity = 'true';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Could not load Google sign-in. Check your connection.'));
    document.head.append(script);
  });
}

async function requestAccessToken(clientId: string): Promise<string> {
  if (!clientId.trim()) throw new Error('Add your Google OAuth Client ID first.');
  await loadIdentityScript();

  return new Promise((resolve, reject) => {
    const client = window.google?.accounts.oauth2.initTokenClient({
      client_id: clientId.trim(),
      scope: driveScope,
      callback: (response) => {
        if (response.error || !response.access_token) {
          reject(new Error(response.error_description || response.error || 'Google authorization was not completed.'));
          return;
        }
        cachedToken = response.access_token;
        resolve(response.access_token);
      },
      error_callback: (error) => reject(new Error(error.message || 'Google authorization could not be opened.'))
    });

    if (!client) {
      reject(new Error('Google sign-in is not available in this browser.'));
      return;
    }
    client.requestAccessToken({ prompt: cachedToken ? '' : 'consent' });
  });
}

async function driveRequest(url: string, token: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...init.headers }
  });
  if (!response.ok) {
    const details = await response.text().catch(() => '');
    throw new Error(`Google Drive request failed (${response.status}). ${details.slice(0, 180)}`);
  }
  return response;
}

async function findBackupFile(token: string): Promise<{ id: string; modifiedTime?: string } | undefined> {
  const query = new URLSearchParams({
    q: `name='${backupFileName}' and trashed=false`,
    spaces: 'appDataFolder',
    fields: 'files(id,name,modifiedTime)',
    orderBy: 'modifiedTime desc',
    pageSize: '1'
  });
  const response = await driveRequest(`https://www.googleapis.com/drive/v3/files?${query}`, token);
  const result = await response.json() as { files?: Array<{ id: string; modifiedTime?: string }> };
  return result.files?.[0];
}

export async function backupToGoogleDrive(clientId: string): Promise<void> {
  const token = await requestAccessToken(clientId);
  const backup = await buildBackup();
  const existing = await findBackupFile(token);
  const json = JSON.stringify(backup, null, 2);

  if (existing) {
    await driveRequest(`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existing.id)}?uploadType=media`, token, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: json
    });
    return;
  }

  const boundary = `cafe_pos_${crypto.randomUUID()}`;
  const metadata = JSON.stringify({ name: backupFileName, parents: ['appDataFolder'], mimeType: 'application/json' });
  const body = [
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}`,
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${json}`,
    `--${boundary}--`
  ].join('\r\n');

  await driveRequest('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', token, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body
  });
}

export async function restoreFromGoogleDrive(clientId: string): Promise<BackupData> {
  const token = await requestAccessToken(clientId);
  const file = await findBackupFile(token);
  if (!file) throw new Error('No Common Ground POS backup was found in this Google Drive account.');
  const response = await driveRequest(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`, token);
  return parseBackup(await response.text());
}
