// Transactional reference adapter. The application uses SQLite.
const copy = x => (x == null ? x : JSON.parse(JSON.stringify(x)))
export class Memory {
  state = {}
  table(name) {
    return (this.state[name] ??= {})
  }
  get(name, id) {
    return copy(this.table(name)[id])
  }
  put(name, row) {
    this.table(name)[row.id] = copy(row)
  }
  drop(name, id) {
    delete this.table(name)[id]
  }
  list(name, filter = {}, { from, until, reverse, limit, offset = 0 } = {}) {
    const result = Object.values(this.table(name)).filter(
      row =>
        (!from || row.date >= from) &&
        (!until || row.date <= until) &&
        Object.entries(filter).every(([k, v]) => row[k] === v)
    )
    if (reverse) result.reverse()
    return copy(result.slice(offset, limit == null ? undefined : offset + limit))
  }
  next(key) {
    const n = (this.get('sequences', key)?.n || 0) + 1
    this.put('sequences', { id: key, n })
    return n
  }
  transaction(fn) {
    const before = copy(this.state)
    try {
      return fn()
    } catch (e) {
      this.state = before
      throw e
    }
  }
}
