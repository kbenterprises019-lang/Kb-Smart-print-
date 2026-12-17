import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../worker/index.ts', import.meta.url), 'utf8');
const sql = name => {
  const match = source.match(new RegExp('const ' + name + ' = env\\.DB\\.prepare\\(`([\\s\\S]*?)`\\)'));
  assert.ok(match, name + ' SQL missing');
  return match[1];
};
test('actual payment SQL blocks reuse and releases only pending orders', () => {
  const db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE orders (id TEXT PRIMARY KEY, payment_status TEXT, print_status TEXT, updated_at TEXT, order_json TEXT); CREATE TABLE verified_payment_ledger (utr TEXT PRIMARY KEY, order_id TEXT NOT NULL, recorded_at TEXT NOT NULL)");
  for (const id of ['a','b','c']) db.prepare("INSERT INTO orders VALUES (?, 'AWAITING_PAYMENT', 'AWAITING_PAYMENT', '', '{}')").run(id);
  const reserve = db.prepare(sql('reservation'));
  const release = db.prepare(sql('release'));
  function pay(id, utr) {
    db.exec('BEGIN');
    try {
      reserve.run(utr,id,'now',id,id,utr);
      const result = release.run('VERIFIED','QUEUED','now',JSON.stringify({payment:{verifiedBankUtr:utr}}),id,utr,id,id,utr);
      db.exec('COMMIT');
      return Number(result.changes);
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  assert.equal(pay('a','123456789012'),1);
  assert.equal(pay('b','123456789012'),0);
  assert.equal(pay('a','123456789013'),0);
  assert.equal(pay('b','123456789014'),1);
  db.prepare("UPDATE orders SET print_status='FAILED' WHERE id='c'").run();
  assert.equal(pay('c','123456789015'),0);
  assert.equal(db.prepare('SELECT count(*) AS n FROM verified_payment_ledger').get().n,2);
  db.close();
});
