// ============================================================
// IndexedDB 封裝層 (純前端儲存，無後端)
// ============================================================
import type { CollectionName } from './types';

const DB_NAME = 'production_mgmt_db';
const DB_VERSION = 2;

const STORES: CollectionName[] = [
  'bomDocuments',
  'bomComparisons',
  'materialConfirmations',
  'sopDocuments',
  'lineClearances',
  'dispatchOrders',
  'standardTimes',
  'laborPlans',
  'stationPassRecords',
  'serialScanRecords',
  'repairRecords',
  'workOrderSchedules',
  'yieldRecords',
  'outputTargets',
  'routingDocuments',
  'operators',
  'qualifications',
  'customFields',
];

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const store of STORES) {
        if (!db.objectStoreNames.contains(store)) {
          db.createObjectStore(store, { keyPath: 'id' });
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

export async function dbGetAll<T>(store: CollectionName): Promise<T[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

export async function dbGet<T>(store: CollectionName, id: string): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).get(id);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function dbPut<T extends { id: string }>(store: CollectionName, value: T): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function dbPutMany<T extends { id: string }>(store: CollectionName, values: T[]): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    const os = tx.objectStore(store);
    for (const v of values) os.put(v);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function dbDelete(store: CollectionName, id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function dbClear(store: CollectionName): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// Export the entire DB (all stores) as a JSON object - for backup/export
export async function dbExportAll(): Promise<Record<string, unknown[]>> {
  const result: Record<string, unknown[]> = {};
  for (const store of STORES) {
    result[store] = await dbGetAll(store);
  }
  return result;
}

// Import a full JSON backup back into the DB (overwrites matching ids)
export async function dbImportAll(data: Record<string, unknown[]>): Promise<void> {
  for (const store of STORES) {
    const rows = data[store];
    if (Array.isArray(rows) && rows.length > 0) {
      await dbPutMany(store as CollectionName, rows as { id: string }[]);
    }
  }
}

export { STORES };
