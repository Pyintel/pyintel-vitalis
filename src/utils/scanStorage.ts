const DB_NAME = 'vitalis_scans_db';
const DB_VERSION = 1;
const STORE_NAME = 'scans';
const USER_INDEX = 'by_user';

interface StoredScanEntry {
  id: string;
  userSub: string;
  imageDataUrl: string;
}

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openScansDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error('IndexedDB is unavailable.'));
      return;
    }

    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex(USER_INDEX, 'userSub', { unique: false });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB.'));
  });
}

export async function saveScanImage(
  userSub: string,
  id: string,
  imageDataUrl: string
): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  try {
    const db = await openScansDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const entry: StoredScanEntry = { id, userSub, imageDataUrl };
      store.put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to save scan image.'));
      tx.onabort = () => reject(tx.error || new Error('Scan image write aborted.'));
    });
    db.close();
  } catch {
    // Gracefully no-op when storage is blocked or unavailable
  }
}

export async function getAllScanImagesForUser(userSub: string): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  if (!isIndexedDbAvailable() || !userSub) return result;
  try {
    const db = await openScansDb();
    const entries = await new Promise<StoredScanEntry[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index(USER_INDEX);
      const req = index.getAll(userSub);
      req.onsuccess = () => resolve((req.result as StoredScanEntry[]) || []);
      req.onerror = () => reject(req.error || new Error('Failed to read scan images.'));
    });
    db.close();
    for (const entry of entries) {
      if (entry && typeof entry.id === 'string' && typeof entry.imageDataUrl === 'string') {
        result[entry.id] = entry.imageDataUrl;
      }
    }
  } catch {
    // Gracefully return empty map when storage is blocked
  }
  return result;
}

export async function deleteScanImage(id: string): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  try {
    const db = await openScansDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to delete scan image.'));
      tx.onabort = () => reject(tx.error || new Error('Scan image delete aborted.'));
    });
    db.close();
  } catch {
    // Gracefully no-op
  }
}

export async function clearScanImagesForUser(userSub: string): Promise<void> {
  if (!isIndexedDbAvailable() || !userSub) return;
  try {
    const db = await openScansDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index(USER_INDEX);
      const req = index.getAllKeys(userSub);
      req.onsuccess = () => {
        const keys = req.result || [];
        for (const key of keys) {
          store.delete(key);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to clear scan images.'));
      tx.onabort = () => reject(tx.error || new Error('Scan image clear aborted.'));
    });
    db.close();
  } catch {
    // Gracefully no-op
  }
}
