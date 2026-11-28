/**
 * Native multipart image upload helper for Expo SDK 58+ / React Native 0.88+.
 *
 * Expo's WinterCG `fetch` throws `Unsupported FormDataPart implementation` when given
 * `{ uri, name, type }` objects in `FormData`. React Native's native `XMLHttpRequest`
 * delegates directly to RCTNetworking / NetworkingModule and streams local `file://`
 * URIs reliably on both iOS and Android.
 */
export interface MultipartUploadResult {
  ok: boolean;
  status: number;
  data: any;
  errorMessage?: string;
}

export function normalizeImageFileMeta(uri: string, fallbackName = 'photo.jpg') {
  const rawName = uri.split('/').pop() || fallbackName;
  const extMatch = /\.([a-zA-Z0-9]+)(?:\?.*)?$/.exec(rawName);
  const ext = (extMatch?.[1] || 'jpg').toLowerCase();
  const type =
    ext === 'png'
      ? 'image/png'
      : ext === 'webp'
      ? 'image/webp'
      : 'image/jpeg';
  const name =
    ext === 'png' || ext === 'webp'
      ? rawName
      : `${rawName.replace(/\.[^.]+$/, '')}.jpg`;
  return { name, type };
}

export function uploadFileMultipart(
  url: string,
  token: string | null | undefined,
  uri: string | null | undefined,
  fieldName = 'file',
  fallbackName = 'photo.jpg',
  extraFields?: Record<string, string>
): Promise<MultipartUploadResult> {
  return new Promise((resolve) => {
    try {
      const formData = new FormData();
      if (extraFields) {
        Object.entries(extraFields).forEach(([k, v]) => {
          formData.append(k, v);
        });
      }
      if (uri) {
        const { name, type } = normalizeImageFileMeta(uri, fallbackName);
        formData.append(fieldName, {
          uri,
          name,
          type,
        } as any);
      }

      const xhr = new XMLHttpRequest();
      xhr.open('POST', url);
      xhr.timeout = 45000;
      if (token) {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      }
      xhr.setRequestHeader('Accept', 'application/json');

      xhr.onload = () => {
        const status = xhr.status;
        let parsed: any = null;
        try {
          parsed = xhr.responseText ? JSON.parse(xhr.responseText) : null;
        } catch {
          parsed = xhr.responseText || null;
        }
        const ok = status >= 200 && status < 300;
        resolve({
          ok,
          status,
          data: parsed,
          errorMessage: ok
            ? undefined
            : parsed?.message || `HTTP ${status}`,
        });
      };

      xhr.onerror = () => {
        resolve({
          ok: false,
          status: 0,
          data: null,
          errorMessage: 'Ağ bağlantısı hatası',
        });
      };

      xhr.ontimeout = () => {
        resolve({
          ok: false,
          status: 0,
          data: null,
          errorMessage: 'Yükleme zaman aşımına uğradı',
        });
      };

      xhr.send(formData);
    } catch (err: any) {
      resolve({
        ok: false,
        status: 0,
        data: null,
        errorMessage: err?.message || 'Bilinmeyen yükleme hatası',
      });
    }
  });
}
