// Exercise the production schema and transactions without an Android bridge.
export function open() {
  const conn = new (jest.requireActual('node:sqlite').DatabaseSync)(':memory:');
  return {
    executeSync(sql: string, args: unknown[] = []) {
      const stmt = conn.prepare(sql);
      if (stmt.columns().length) return {rows: stmt.all(...args)};
      return {rows: [], insertId: Number(stmt.run(...args).lastInsertRowid)};
    },
  };
}
