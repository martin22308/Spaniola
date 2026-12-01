"use client";

const DB_NAME = "lingua-offline";
const DB_VERSION = 1;
const STORES = ["lessons", "vocabulary", "translations", "outbox", "meta"] as const;
type StoreName = (typeof STORES)[number];

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const store of STORES) if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function tx<T>(store: StoreName, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, mode);
    const request = run(transaction.objectStore(store));
    let result: T;
    request.onsuccess = () => { result = request.result; };
    request.onerror = () => { db.close(); reject(request.error); };
    transaction.oncomplete = () => { db.close(); resolve(result); };
    transaction.onabort = () => { db.close(); reject(transaction.error ?? new Error("Offline transaction aborted")); };
    transaction.onerror = () => { db.close(); reject(transaction.error ?? new Error("Offline transaction failed")); };
  });
}

export const offline = {
  async put(store: StoreName, value: Record<string, unknown>) { return tx(store, "readwrite", (s) => s.put(value)); },
  async putMany(store: StoreName, values: Record<string, unknown>[]) {
    if (!values.length) return;
    const db = await openDb();
    return new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(store, "readwrite");
      const objectStore = transaction.objectStore(store);
      for (const value of values) objectStore.put(value);
      transaction.oncomplete = () => { db.close(); resolve(); };
      transaction.onabort = () => { db.close(); reject(transaction.error ?? new Error("Offline transaction aborted")); };
      transaction.onerror = () => { db.close(); reject(transaction.error ?? new Error("Offline transaction failed")); };
    });
  },
  async get<T>(store: StoreName, id: string): Promise<T | undefined> {
    return (await tx<T | undefined>(store, "readonly", (s) => s.get(id))) as T | undefined;
  },
  async all<T>(store: StoreName): Promise<T[]> { return (await tx<T[]>(store, "readonly", (s) => s.getAll())) as T[]; },
  async delete(store: StoreName, id: string) { return tx(store, "readwrite", (s) => s.delete(id)); },
  async clear(store: StoreName) { return tx(store, "readwrite", (s) => s.clear()); },
};

export async function cacheLesson(lesson: Record<string, unknown>) {
  await offline.put("lessons", { ...lesson, id: String(lesson.id), cachedAt: Date.now() });
}

export async function cachedLesson(id: string | number) { return offline.get<Record<string, unknown> & { cachedAt: number }>("lessons", String(id)); }

export async function queueEvent(entity: string, entityId: string, operation: string, payload: Record<string, unknown>, ownerUserId?: number) {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  await offline.put("outbox", { id, entity, entityId, operation, payload, ownerUserId: ownerUserId ?? null, deviceId: "web", createdAt: new Date().toISOString() });
  return id;
}

/** Pushes only this account's (or unclaimed guest) events. Keeps failed events for retry. */
export async function flushOutbox(userId?: number): Promise<number> {
  if (!navigator.onLine) return 0;
  const all = await offline.all<Record<string, unknown>>("outbox");
  const events = all.filter((event) => event.ownerUserId == null || event.ownerUserId === userId);
  if (!events.length) return 0;
  const response = await fetch("/api/sync", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ events }),
  });
  if (!response.ok) throw new Error("Sync failed");
  const result = (await response.json()) as { applied: string[] };
  for (const id of result.applied) await offline.delete("outbox", id);
  return result.applied.length;
}

export function registerServiceWorker() {
  if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
    const register = () => {
      navigator.serviceWorker
        .register("/sw.js")
        .then((reg) => reg.update().catch(() => undefined))
        .catch(() => undefined);
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }
}
