import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  CloudUpload,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  LogOut,
  Palette,
  Presentation,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { ColorMode } from '../shared/types';
import { apiUrl, safeReadJson } from '../utils/api';
import {
  type DriveFileItem,
  downloadDriveFileAsBrowserFile,
  getDriveAccessToken,
  googleDriveLogout,
  googleDriveSignIn,
  initDriveAuth,
  isGoogleWorkspaceExportMime,
  listDriveFiles,
  trashDriveFile,
  uploadFileToGoogleDriveResumable,
} from '../utils/googleDriveAuth';

const MAX_PRINT_BYTES = 1024 * 1024 * 1024; // 1 GB
const SERVER_STREAM_THRESHOLD_BYTES = 25 * 1024 * 1024; // Stream >25MB directly server-side from Drive

export interface ImportedDriveFileResult {
  file?: File;
  stagedUpload?: {
    stagedUploadId: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
  };
  targetColorMode: ColorMode;
}

interface GoogleDriveModalProps {
  open: boolean;
  defaultTargetMode: ColorMode;
  onClose: () => void;
  onImportComplete: (imported: ImportedDriveFileResult) => void;
}

function formatFileSize(bytesStr?: string): string {
  const bytes = Number(bytesStr || 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return 'Google Doc (exports to PDF)';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export const GoogleDriveModal: React.FC<GoogleDriveModalProps> = ({
  open,
  defaultTargetMode,
  onClose,
  onImportComplete,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(getDriveAccessToken());
  const [needsAuth, setNeedsAuth] = useState<boolean>(!getDriveAccessToken());
  const [signingIn, setSigningIn] = useState(false);

  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>(undefined);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'pdf' | 'office' | 'images'>('all');
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [importingId, setImportingId] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [pendingUploadFile, setPendingUploadFile] = useState<File | null>(null);
  const [pendingTrashFile, setPendingTrashFile] = useState<DriveFileItem | null>(null);
  const [mutatingBusy, setMutatingBusy] = useState(false);

  const driveUploadInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const unsub = initDriveAuth(
      (authedUser, activeToken) => {
        setUser(authedUser);
        setToken(activeToken);
        setNeedsAuth(false);
      },
      () => {
        setToken(null);
        setNeedsAuth(true);
      }
    );
    return () => unsub();
  }, []);

  const fetchFiles = useCallback(
    async (activeToken: string, pageToken?: string, append = false) => {
      setLoadingFiles(true);
      setError(null);
      try {
        const res = await listDriveFiles(activeToken, {
          search: searchQuery,
          filter,
          pageToken,
        });
        setFiles((prev) => (append ? [...prev, ...res.files] : res.files));
        setNextPageToken(res.nextPageToken);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to load Google Drive files.';
        setError(msg);
        if (msg.toLowerCase().includes('expired')) {
          setToken(null);
          setNeedsAuth(true);
        }
      } finally {
        setLoadingFiles(false);
      }
    },
    [searchQuery, filter]
  );

  useEffect(() => {
    if (open && token) {
      fetchFiles(token);
    }
  }, [open, token, fetchFiles]);

  if (!open) return null;

  const handleSignIn = async () => {
    setSigningIn(true);
    setError(null);
    try {
      const result = await googleDriveSignIn();
      setUser(result.user);
      setToken(result.accessToken);
      setNeedsAuth(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await googleDriveLogout();
    setUser(null);
    setToken(null);
    setFiles([]);
    setNeedsAuth(true);
    setStatusMessage(null);
  };

  const handleImportFile = async (driveFile: DriveFileItem, targetColorMode: ColorMode) => {
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    const sizeNum = Number(driveFile.size || 0);
    if (sizeNum > MAX_PRINT_BYTES) {
      setError(`"${driveFile.name}" exceeds the 1 GB maximum print upload size.`);
      return;
    }

    setImportingId(driveFile.id);
    setError(null);
    setStatusMessage(null);
    try {
      // Large files (>25 MB, up to 1 GB) stream directly from Google Drive to the backend disk
      // so mobile phones & browsers never run out of RAM.
      if (sizeNum > SERVER_STREAM_THRESHOLD_BYTES) {
        const res = await fetch(apiUrl('/api/drive/import'), {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            fileId: driveFile.id,
            fileName: driveFile.name,
            mimeType: driveFile.mimeType,
          }),
        });
        const data = await safeReadJson<{
          stagedUploadId?: string;
          originalName?: string;
          mimeType?: string;
          sizeBytes?: number;
          error?: string;
        }>(res);
        if (!res.ok || !data.stagedUploadId) {
          throw new Error(data.error || 'Could not import large file from Google Drive.');
        }
        onImportComplete({
          stagedUpload: {
            stagedUploadId: data.stagedUploadId,
            originalName: data.originalName || driveFile.name,
            mimeType: data.mimeType || driveFile.mimeType,
            sizeBytes: data.sizeBytes || sizeNum,
          },
          targetColorMode,
        });
        onClose();
        return;
      }

      // Standard files (<=25 MB or Google Docs/Sheets/Slides exported as PDF): download for live page count & preview
      const localFile = await downloadDriveFileAsBrowserFile(token, driveFile);
      onImportComplete({
        file: localFile,
        targetColorMode,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import Google Drive file.');
    } finally {
      setImportingId(null);
    }
  };

  const handleConfirmUploadToDrive = async () => {
    if (!pendingUploadFile || !token) return;
    setMutatingBusy(true);
    setError(null);
    setStatusMessage(null);
    setUploadProgress(1);
    try {
      const uploaded = await uploadFileToGoogleDriveResumable(token, pendingUploadFile, (pct) => {
        setUploadProgress(pct);
      });
      setStatusMessage(`Uploaded "${uploaded.name}" to your Google Drive.`);
      setPendingUploadFile(null);
      setUploadProgress(null);
      await fetchFiles(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload to Google Drive failed.');
      setUploadProgress(null);
    } finally {
      setMutatingBusy(false);
    }
  };

  const handleConfirmTrashFile = async () => {
    if (!pendingTrashFile || !token) return;
    setMutatingBusy(true);
    setError(null);
    setStatusMessage(null);
    try {
      await trashDriveFile(token, pendingTrashFile.id);
      setStatusMessage(`Moved "${pendingTrashFile.name}" to your Google Drive Trash.`);
      setFiles((prev) => prev.filter((f) => f.id !== pendingTrashFile.id));
      setPendingTrashFile(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not move file to Trash.');
    } finally {
      setMutatingBusy(false);
    }
  };

  const renderFileIcon = (mime: string) => {
    if (mime.startsWith('image/')) return <ImageIcon className="w-4 h-4 text-fuchsia-600" />;
    if (mime.includes('spreadsheet') || mime.includes('excel'))
      return <FileSpreadsheet className="w-4 h-4 text-emerald-600" />;
    if (mime.includes('presentation') || mime.includes('powerpoint'))
      return <Presentation className="w-4 h-4 text-amber-600" />;
    return <FileText className="w-4 h-4 text-blue-600" />;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Import from Google Drive"
    >
      <div className="relative w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 bg-slate-50">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <FolderOpen className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate">
                Google Drive — Import Files (Up to 1 GB)
              </h2>
              <p className="text-xs text-slate-600 truncate">
                Pick PDFs, Google Docs, Sheets, Slides, Office files, or photos directly into Black
                &amp; White or Colour printing
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-200 hover:text-slate-900 transition-colors"
            aria-label="Close Google Drive picker"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {statusMessage && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}

          {needsAuth || !token ? (
            <div className="py-10 px-4 text-center space-y-5">
              <div className="mx-auto w-14 h-14 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center">
                <FolderOpen className="w-7 h-7 text-blue-600" />
              </div>
              <div className="max-w-md mx-auto space-y-1.5">
                <h3 className="text-base font-bold text-slate-900">
                  Connect Your Google Drive
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Sign in with Google to browse your Drive files, auto-export Google Docs, Sheets
                  &amp; Slides as PDF, and import large documents up to <strong>1 GB</strong> into
                  KB Smart Print.
                </p>
              </div>

              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={handleSignIn}
                  disabled={signingIn}
                  className="inline-flex items-center gap-3 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 shadow-xs hover:bg-slate-50 active:bg-slate-100 transition-colors disabled:opacity-60 cursor-pointer min-h-[44px]"
                >
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    className="w-5 h-5 block shrink-0"
                    aria-hidden="true"
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                  <span>{signingIn ? 'Signing in...' : 'Sign in with Google'}</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Account Bar + Upload to Drive */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  {user?.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'Google account'}
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 rounded-full border border-slate-200"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center">
                      {(user?.email || 'G')[0].toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {user?.displayName || 'Google Drive Connected'}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">{user?.email || ''}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={driveUploadInputRef}
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        if (f.size > MAX_PRINT_BYTES) {
                          setError('Maximum upload size is 1 GB.');
                        } else {
                          setPendingUploadFile(f);
                        }
                      }
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => driveUploadInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 transition-colors"
                  >
                    <CloudUpload className="w-3.5 h-3.5" />
                    Upload to My Drive (1 GB)
                  </button>
                  <button
                    type="button"
                    onClick={() => fetchFiles(token)}
                    disabled={loadingFiles}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingFiles ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-red-700 hover:border-red-200"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign out
                  </button>
                </div>
              </div>

              {/* Search & Type Filter */}
              <div className="flex flex-col sm:flex-row gap-2.5">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    fetchFiles(token);
                  }}
                  className="flex-1 flex gap-2"
                >
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search your Google Drive files..."
                      className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    Search
                  </button>
                </form>

                <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                  {(
                    [
                      ['all', 'All'],
                      ['pdf', 'PDF'],
                      ['office', 'Docs/Office'],
                      ['images', 'Images'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setFilter(id)}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                        filter === id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* File List */}
              {loadingFiles && files.length === 0 ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                  <p className="text-xs font-medium">Loading files from Google Drive...</p>
                </div>
              ) : files.length === 0 ? (
                <div className="py-10 text-center rounded-xl border border-dashed border-slate-300 bg-slate-50">
                  <p className="text-sm font-semibold text-slate-700">No printable files found</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Try a different search term or upload a document to your Drive.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white overflow-hidden">
                  {files.map((item) => {
                    const busy = importingId === item.id;
                    const sizeNum = Number(item.size || 0);
                    const tooLarge = sizeNum > MAX_PRINT_BYTES;
                    return (
                      <div
                        key={item.id}
                        className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                            {renderFileIcon(item.mimeType)}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 truncate">{item.name}</p>
                            <p className="text-[11px] text-slate-500">
                              {formatFileSize(item.size)}
                              {isGoogleWorkspaceExportMime(item.mimeType)
                                ? ' · Auto-exported to PDF'
                                : ''}
                              {sizeNum > SERVER_STREAM_THRESHOLD_BYTES && !tooLarge
                                ? ' · Direct 1 GB Cloud Stream'
                                : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={Boolean(importingId) || tooLarge}
                            onClick={() => handleImportFile(item, 'bw')}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                              defaultTargetMode === 'bw'
                                ? 'bg-slate-900 text-white hover:bg-slate-800'
                                : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                            }`}
                          >
                            {busy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Printer className="w-3.5 h-3.5" />
                            )}
                            Print B&amp;W
                          </button>

                          <button
                            type="button"
                            disabled={Boolean(importingId) || tooLarge}
                            onClick={() => handleImportFile(item, 'color')}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                              defaultTargetMode === 'color'
                                ? 'bg-fuchsia-600 text-white hover:bg-fuchsia-700'
                                : 'border border-fuchsia-200 bg-fuchsia-50 text-fuchsia-800 hover:bg-fuchsia-100'
                            }`}
                          >
                            {busy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Palette className="w-3.5 h-3.5" />
                            )}
                            Print Colour
                          </button>

                          <button
                            type="button"
                            disabled={Boolean(importingId)}
                            onClick={() => setPendingTrashFile(item)}
                            title="Move file to Google Drive Trash"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {nextPageToken && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    disabled={loadingFiles}
                    onClick={() => fetchFiles(token, nextPageToken, true)}
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {loadingFiles ? 'Loading...' : 'Load More Files'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Mandatory Explicit Confirmation Modal: Upload to Google Drive */}
        {pendingUploadFile && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-5 shadow-xl space-y-4">
              <h3 className="text-sm font-bold text-slate-900">
                Upload File to Your Google Drive?
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                This will save <strong>{pendingUploadFile.name}</strong> (
                {formatFileSize(String(pendingUploadFile.size))}) into your Google Drive account.
              </p>
              {uploadProgress !== null && (
                <div className="space-y-1">
                  <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full bg-blue-600 transition-all"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                  <p className="text-[11px] font-mono text-slate-600">
                    Uploading to Google Drive: {uploadProgress}%
                  </p>
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={mutatingBusy}
                  onClick={() => setPendingUploadFile(null)}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={mutatingBusy}
                  onClick={handleConfirmUploadToDrive}
                  className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {mutatingBusy ? 'Uploading...' : 'Confirm Upload'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Mandatory Explicit Confirmation Modal: Move Google Drive File to Trash */}
        {pendingTrashFile && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-5 shadow-xl space-y-4">
              <h3 className="text-sm font-bold text-red-700">
                Move File to Google Drive Trash?
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Are you sure you want to move <strong>{pendingTrashFile.name}</strong> to Trash in
                your Google Drive? You can restore it later from Google Drive Trash before permanent
                deletion.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={mutatingBusy}
                  onClick={() => setPendingTrashFile(null)}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={mutatingBusy}
                  onClick={handleConfirmTrashFile}
                  className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  {mutatingBusy ? 'Moving...' : 'Confirm Move to Trash'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
