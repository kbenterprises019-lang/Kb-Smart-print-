export interface DriveEnv {
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  GOOGLE_REFRESH_TOKEN: string;
  GOOGLE_DRIVE_FOLDER_ID: string;
}
export async function driveAccessToken(env: DriveEnv): Promise<string> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      refresh_token: env.GOOGLE_REFRESH_TOKEN,
      grant_type: "refresh_token"
    })
  });
  if (!response.ok) throw new Error("Google Drive authorization failed");
  const data = await response.json() as {access_token?: string};
  if (!data.access_token) throw new Error("Missing access token");
  return data.access_token;
}
export async function beginDriveUpload(env: DriveEnv, name: string, mime: string, size: number): Promise<string> {
  if (!Number.isSafeInteger(size) || size < 1 || size > 1073741824) throw new Error("Invalid upload size");
  const token = await driveAccessToken(env);
  const response = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,size", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
      "X-Upload-Content-Type": mime,
      "X-Upload-Content-Length": String(size)
    },
    body: JSON.stringify({name, parents: [env.GOOGLE_DRIVE_FOLDER_ID]})
  });
  const location = response.headers.get("Location");
  if (!response.ok || !location) throw new Error("Unable to initialize Drive upload");
  return location; // Store privately; never log or expose as a public URL.
}
export async function checkDriveFolder(env: DriveEnv): Promise<boolean> {
  const token = await driveAccessToken(env);
  const response = await fetch("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(env.GOOGLE_DRIVE_FOLDER_ID) + "?fields=id,mimeType,trashed", {headers:{Authorization:"Bearer "+token}});
  if (!response.ok) return false;
  const data = await response.json() as {mimeType?:string;trashed?:boolean};
  return data.mimeType === "application/vnd.google-apps.folder" && data.trashed === false;
}
