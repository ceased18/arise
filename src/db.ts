// Photos live in IndexedDB on the phone (localStorage is too small for images).
export interface Photo { id: string; date: string; kind: 'progress' | 'avatar'; data: string } // data = JPEG data URL

const open = () => new Promise<IDBDatabase>((res, rej) => {
  const r = indexedDB.open('arise', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('photos', { keyPath: 'id' })
  r.onsuccess = () => res(r.result)
  r.onerror = () => rej(r.error)
})
const tx = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest) => {
  const db = await open()
  return new Promise<T>((res, rej) => {
    const req = fn(db.transaction('photos', mode).objectStore('photos'))
    req.onsuccess = () => res(req.result as T)
    req.onerror = () => rej(req.error)
  })
}
export const allPhotos = () => tx<Photo[]>('readonly', s => s.getAll())
export const putPhoto = (p: Photo) => tx('readwrite', s => s.put(p))
export const deletePhoto = (id: string) => tx('readwrite', s => s.delete(id))
