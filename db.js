const dbPromise = new Promise((resolve, reject) => {
  const req = indexedDB.open('xp', 3);
  req.onupgradeneeded = () => {
    const db = req.result;
    for (const name of ['workouts', 'meals', 'cardio']) {
      if (!db.objectStoreNames.contains(name)) {
        db.createObjectStore(name, { keyPath: 'id', autoIncrement: true });
      }
    }
    if (!db.objectStoreNames.contains('settings')) {
      db.createObjectStore('settings', { keyPath: 'key' });
    }
  };
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

async function run(store, mode, action) {
  const db = await dbPromise;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = action(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error);
  });
}

const add = (store, item) => run(store, 'readwrite', s => s.add(item));
const put = (store, item) => run(store, 'readwrite', s => s.put(item));
const getAll = store => run(store, 'readonly', s => s.getAll());
const remove = (store, id) => run(store, 'readwrite', s => s.delete(id));
const clear = store => run(store, 'readwrite', s => s.clear());
const getSetting = async key => (await run('settings', 'readonly', s => s.get(key)))?.value;
const setSetting = (key, value) => put('settings', { key, value });