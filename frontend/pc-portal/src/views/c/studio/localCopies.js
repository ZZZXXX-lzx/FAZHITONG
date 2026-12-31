// Store ciphertext only. A write succeeds only after the transaction commits.
export async function copyStore(owner) {
  const site = location.protocol === 'fzt:'
    ? await (await fetch('fzt://portal/archive-scope')).json()
    : localStorage.getItem('nativeGateway') || location.origin
  const scope = JSON.stringify([site, owner])
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('fzt-working-copies', 1)
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore('copies', { keyPath: 'id', autoIncrement: true })
      store.createIndex('scope', 'scope')
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  function run(mode, work) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction('copies', mode)
      let result, problem
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(problem || tx.error)
      work(tx.objectStore('copies'), value => { result = value }, message => {
        problem = Error(message)
        tx.abort()
      })
    })
  }
  return {
    close: () => db.close(),
    list: () => run('readonly', (store, done) => {
      const items = []
      const cursor = store.index('scope').openCursor(scope, 'prev')
      cursor.onsuccess = () => {
        const row = cursor.result
        if (!row) return done(items)
        const {id, time, bytes} = row.value
        items.push({id, time, size:bytes.byteLength})
        row.continue()
      }
    }),
    add: bytes => run('readwrite', (store, done, fail) => {
      const count = store.index('scope').count(scope)
      count.onsuccess = () => {
        if (count.result >= 10) return fail('已保存 10 份，请先清理旧副本。')
        const req = store.add({scope, time:Date.now(), bytes})
        req.onsuccess = () => done(req.result)
      }
    }),
    read: (id, remove = false) => run(remove ? 'readwrite' : 'readonly', (store, done, fail) => {
      const req = store.get(id)
      req.onsuccess = () => {
        if (req.result?.scope !== scope) return fail('副本不存在，请刷新列表。')
        if (remove) store.delete(id)
        else done(new Blob([req.result.bytes]))
      }
    }),
  }
}
