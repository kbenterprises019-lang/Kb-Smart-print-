import { getApps, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  type User,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { safeReadJson } from './api';

export const SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.activity',
  'https://www.googleapis.com/auth/drive.activity.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.apps.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.install',
  'https://www.googleapis.com/auth/drive.meet.readonly',
  'https://www.googleapis.com/auth/drive.metadata',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/drive.photos.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.scripts',
];

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'select_account' });

let isSigningIn = false;
// Strictly in-memory OAuth access token cache (never stored in localStorage/sessionStorage)
let cachedAccessToken: string | null = null;

export const initDriveAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
};

export const googleDriveSignIn = async (): Promise<{ user: User; accessToken: string }> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google Drive access token was not returned. Please try signing in again.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getDriveAccessToken = (): string | null => cachedAccessToken;

export const googleDriveLogout = async (): Promise<void> => {
  await auth.signOut();
  cachedAccessToken = null;
};

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  iconLink?: string;
  webViewLink?: string;
}

export const PRINTABLE_DRIVE_MIMES = [
  'application/pdf',
  'application/vnd.google-apps.document',
  'application/vnd.google-apps.spreadsheet',
  'application/vnd.google-apps.presentation',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'image/jpeg',
  'image/png',
  'image/webp',
];

export function isGoogleWorkspaceExportMime(mimeType: string): boolean {
  return (
    mimeType === 'application/vnd.google-apps.document' ||
    mimeType === 'application/vnd.google-apps.spreadsheet' ||
    mimeType === 'application/vnd.google-apps.presentation'
  );
}

export async function listDriveFiles(
  accessToken: string,
  options: { search?: string; filter?: 'all' | 'pdf' | 'office' | 'images'; pageToken?: string } = {}
): Promise<{ files: DriveFileItem[]; nextPageToken?: string }> {
  const clauses: string[] = ['trashed = false'];

  if (options.filter === 'pdf') {
    clauses.push(`mimeType = 'application/pdf'`);
  } else if (options.filter === 'office') {
    clauses.push(
      `(` +
        [
          'application/vnd.google-apps.document',
          'application/vnd.google-apps.spreadsheet',
          'application/vnd.google-apps.presentation',
          'application/msword',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/vnd.ms-excel',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'application/vnd.ms-powerpoint',
          'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        ]
          .map((m) => `mimeType = '${m}'`)
          .join(' or ') +
        `)`
    );
  } else if (options.filter === 'images') {
    clauses.push(`(mimeType = 'image/jpeg' or mimeType = 'image/png' or mimeType = 'image/webp')`);
  } else {
    clauses.push(`(${PRINTABLE_DRIVE_MIMES.map((m) => `mimeType = '${m}'`).join(' or ')})`);
  }

  const trimmedSearch = (options.search || '').trim().replace(/'/g, "\\'");
  if (trimmedSearch) {
    clauses.push(`name contains '${trimmedSearch}'`);
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    pageSize: '25',
    orderBy: 'modifiedTime desc',
    fields: 'nextPageToken,files(id,name,mimeType,size,modifiedTime,iconLink,webViewLink)',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  if (options.pageToken) {
    params.set('pageToken', options.pageToken);
  }

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('Google Drive session expired. Please sign in with Google again.');
  }
  const data = await safeReadJson<{
    files?: DriveFileItem[];
    nextPageToken?: string;
    error?: { message?: string };
  }>(res);
  if (!res.ok) {
    throw new Error(data.error?.message || 'Unable to list files from Google Drive.');
  }
  return {
    files: data.files || [],
    nextPageToken: data.nextPageToken,
  };
}

export async function downloadDriveFileAsBrowserFile(
  accessToken: string,
  driveFile: DriveFileItem
): Promise<File> {
  const isWorkspaceDoc = isGoogleWorkspaceExportMime(driveFile.mimeType);
  const url = isWorkspaceDoc
    ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFile.id)}/export?mimeType=application/pdf`
    : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFile.id)}?alt=media&supportsAllDrives=true`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('Google Drive session expired. Please sign in again.');
  }
  if (!res.ok) {
    throw new Error(`Could not download "${driveFile.name}" from Google Drive (HTTP ${res.status}).`);
  }
  const blob = await res.blob();
  const finalName = isWorkspaceDoc
    ? driveFile.name.toLowerCase().endsWith('.pdf')
      ? driveFile.name
      : `${driveFile.name}.pdf`
    : driveFile.name;
  const finalMime = isWorkspaceDoc ? 'application/pdf' : driveFile.mimeType || blob.type;
  return new File([blob], finalName, { type: finalMime });
}

export async function uploadFileToGoogleDriveResumable(
  accessToken: string,
  file: File,
  onProgress?: (percent: number) => void
): Promise<DriveFileItem> {
  // Step 1: Initiate resumable upload session (supports up to 1 GB+)
  const initRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,size,modifiedTime,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': file.type || 'application/octet-stream',
        'X-Upload-Content-Length': String(file.size),
      },
      body: JSON.stringify({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
      }),
    }
  );
  if (!initRes.ok) {
    throw new Error(`Could not start Google Drive upload (HTTP ${initRes.status}).`);
  }
  const uploadUrl = initRes.headers.get('Location');
  if (!uploadUrl) {
    throw new Error('Google Drive did not return a resumable upload URL.');
  }

  // Step 2: Upload in 8 MB chunks (multiples of 256 KB required by Google Drive API)
  const chunkSize = 8 * 1024 * 1024;
  let offset = 0;
  let uploadedFile: DriveFileItem | null = null;

  while (offset < file.size) {
    const end = Math.min(offset + chunkSize, file.size);
    const slice = file.slice(offset, end);
    const putRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
        'Content-Range': `bytes ${offset}-${end - 1}/${file.size}`,
      },
      body: slice,
    });

    if (putRes.status === 308) {
      offset = end;
      onProgress?.(Math.min(99, Math.round((offset / file.size) * 100)));
      continue;
    }
    if (putRes.ok) {
      uploadedFile = await safeReadJson<DriveFileItem>(putRes);
      onProgress?.(100);
      break;
    }
    throw new Error(`Google Drive chunk upload failed (HTTP ${putRes.status}).`);
  }

  if (!uploadedFile) {
    throw new Error('Google Drive upload finished without file metadata.');
  }
  return uploadedFile;
}

export async function trashDriveFile(accessToken: string, fileId: string): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ trashed: true }),
    }
  );
  if (!res.ok) {
    throw new Error(`Could not move file to Google Drive Trash (HTTP ${res.status}).`);
  }
}
