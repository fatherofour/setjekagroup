const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  // For file uploads. When set, `body` is ignored and no Content-Type is
  // sent — the browser fills in the multipart boundary itself.
  formData?: FormData;
  accessToken?: string | null;
  /** With formData: told how much of the file has been sent (0-1). Uses
   * XMLHttpRequest, since fetch can't report upload progress. */
  onUploadProgress?: (fraction: number) => void;
}

function message(status: number, payload: { message?: unknown } | null, statusText: string) {
  // nginx answers too many sign-in attempts with a plain 429 (M-03).
  const m = payload?.message ?? (status === 429 ? 'Too many attempts. Wait a minute and try again.' : status === 413 ? 'The file is too large to upload.' : statusText);
  return Array.isArray(m) ? m.join(', ') : String(m);
}

function xhrUpload<T>(path: string, options: RequestOptions): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(options.method ?? 'POST', `${API_URL}${path}`);
    if (options.accessToken) xhr.setRequestHeader('Authorization', `Bearer ${options.accessToken}`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) options.onUploadProgress?.(e.loaded / e.total);
    };
    xhr.upload.onload = () => options.onUploadProgress?.(1);
    xhr.onerror = () => reject(new ApiError(0, 'The upload was interrupted. Check the connection and try again.'));
    xhr.onload = () => {
      let payload: unknown = null;
      try {
        payload = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        payload = null;
      }
      if (xhr.status < 200 || xhr.status >= 300) return reject(new ApiError(xhr.status, message(xhr.status, payload as { message?: unknown } | null, xhr.statusText)));
      resolve((xhr.status === 204 ? undefined : payload) as T);
    };
    xhr.send(options.formData ?? null);
  });
}

export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (options.formData && options.onUploadProgress) return xhrUpload<T>(path, options);
  const res = await fetch(`${API_URL}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      ...(options.formData ? {} : { 'Content-Type': 'application/json' }),
      ...(options.accessToken ? { Authorization: `Bearer ${options.accessToken}` } : {}),
    },
    body: options.formData ?? (options.body ? JSON.stringify(options.body) : undefined),
  });

  if (!res.ok) {
    const payload = await res.json().catch(() => null);
    throw new ApiError(res.status, message(res.status, payload, res.statusText));
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

/** A file behind auth, downloaded with progress (5 Dec 2026): onProgress
 * gets the share received, 0 to 1, when the server sends the size. Returns
 * an object URL the caller revokes. */
export function apiDownloadWithProgress(path: string, accessToken: string | null | undefined, onProgress: (share: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', `${API_URL}${path}`);
    xhr.responseType = 'blob';
    if (accessToken) xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    xhr.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(1);
        resolve(URL.createObjectURL(xhr.response as Blob));
      } else reject(new ApiError(xhr.status, xhr.statusText || 'The download failed'));
    };
    xhr.onerror = () => reject(new ApiError(0, 'The download failed: check the connection'));
    xhr.send();
  });
}

// For downloading a file behind auth (a plain <a href> can't carry the
// Authorization header) — fetches the bytes and hands back an object URL
// the caller is responsible for revoking after use.
export async function apiFetchBlobUrl(path: string, accessToken?: string | null): Promise<string> {
  const res = await fetch(`${API_URL}${path}`, {
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  });
  if (!res.ok) {
    const payload = await res.json().catch(() => null);
    throw new ApiError(res.status, payload?.message ?? res.statusText);
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}
