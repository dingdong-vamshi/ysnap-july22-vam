import { Platform } from 'react-native';

const DB_NAME = 'ysnap-audio-cache';
const DB_VERSION = 1;
const STORE_NAME = 'audio';
const MIME_TYPE = 'audio/mpeg';

const safeKey = (key: string) => key.replace(/[^a-zA-Z0-9_-]/g, '_');

const openAudioDb = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open audio cache'));
  });

const getWebBlob = async (key: string) => {
  const db = await openAudioDb();
  return new Promise<Blob | null>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const request = tx.objectStore(STORE_NAME).get(key);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error || new Error('Could not read audio cache'));
    tx.oncomplete = () => db.close();
  });
};

const putWebBlob = async (key: string, blob: Blob) => {
  const db = await openAudioDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(blob, key);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Could not write audio cache'));
    };
  });
};

const getNativeFileUri = async (key: string) => {
  const FileSystem = await import('expo-file-system/legacy');
  const dir = `${FileSystem.cacheDirectory}ysnap-audio/`;
  return { FileSystem, dir, uri: `${dir}${safeKey(key)}.mp3` };
};

export async function getCachedAudioUri(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    if (typeof indexedDB === 'undefined') return null;
    const blob = await getWebBlob(key);
    return blob ? URL.createObjectURL(blob) : null;
  }

  const { FileSystem, uri } = await getNativeFileUri(key);
  const info = await FileSystem.getInfoAsync(uri);
  return info.exists ? uri : null;
}

export async function cacheAudioFromUrl(key: string, url: string): Promise<string> {
  if (Platform.OS === 'web') {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Audio cache download failed with status ${response.status}`);
    const blob = await response.blob();
    if (!blob.size) throw new Error('Downloaded audio file is empty');
    await putWebBlob(key, blob);
    return URL.createObjectURL(blob);
  }

  const { FileSystem, dir, uri } = await getNativeFileUri(key);
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  const existing = await FileSystem.getInfoAsync(uri);
  if (existing.exists) return uri;
  const result = await FileSystem.downloadAsync(url, uri);
  if (result.status < 200 || result.status >= 300) {
    throw new Error(`Audio cache download failed with status ${result.status}`);
  }
  return result.uri;
}

export async function downloadLocalAudio(uri: string, filename: string) {
  if (Platform.OS === 'web') {
    const anchor = document.createElement('a');
    anchor.href = uri;
    anchor.download = filename;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    return;
  }

  const Sharing = await import('expo-sharing');
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      mimeType: MIME_TYPE,
      dialogTitle: filename,
      UTI: 'public.mp3',
    });
  }
}
