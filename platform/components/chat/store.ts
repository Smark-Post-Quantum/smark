"use client";
// Chat history lives only in this browser (IndexedDB). Nothing here is sent to the server except the chat being answered.

export type Msg = { id: string; role: "user" | "assistant"; content: string; reasoning?: string; model?: string; error?: string };
export type Chat = { id: string; title: string; model: string; messages: Msg[]; updatedAt: number };

const DB = "smark-chat", STORE = "chats";
let dbp: Promise<IDBDatabase> | null = null;
function open() {
  return (dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
}
async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await open();
  return new Promise((res, rej) => {
    const q = f(db.transaction(STORE, mode).objectStore(STORE));
    q.onsuccess = () => res(q.result as T);
    q.onerror = () => rej(q.error);
  });
}

export const listChats = () => run<Chat[]>("readonly", (s) => s.getAll()).then((a) => a.sort((x, y) => y.updatedAt - x.updatedAt));
export const putChat = (c: Chat) => run("readwrite", (s) => s.put(c));
export const deleteChat = (id: string) => run("readwrite", (s) => s.delete(id));
export const wipeChats = () => run("readwrite", (s) => s.clear());

// randomUUID needs a secure context; plain-http LAN access falls back to Math.random (ids only need to be unique locally)
export const uid = () => crypto.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
