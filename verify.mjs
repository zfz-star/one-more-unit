import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {auditPlan, goods, priceSheet, quote} from './tariff.mjs';

export function checkFixture() {
  const rows = goods.flatMap(sku => priceSheet(sku));
  const data = readFileSync(new URL('orders.csv', import.meta.url), 'utf8').trimEnd().split(/\r?\n/);
  const names = ['sku', 'qty', 'single', 'tail', 'mixed', 'boxes'];
  assert.equal(data.shift(), names.join(','));
  assert.equal(data.length, 900);
  assert.equal(rows.length, data.length);
  for (const [i, row] of rows.entries()) {
    assert.equal(names.map(k => row[k]).join(','), data[i], 'oracle mismatch at ' + row.key);
    assert.ok(auditPlan(row), row.key);
    assert.ok(row.mixed <= Math.min(row.tail, row.single), row.key);
  }
  const wins = [
    rows.filter(x => x.mixed < x.single).length,
    rows.filter(x => x.mixed < x.tail).length,
    rows.filter(x => x.mixed < Math.min(x.single, x.tail)).length,
  ];
  assert.deepEqual(wins, [623, 489, 434]);
  const old = quote('TRAY', 16), current = quote('TRAY', 17);
  assert.equal(current.mixed - old.mixed, 1135);
  assert.equal(current.single - current.mixed, 2285);
  assert.equal(quote('CUP', 13).plan, 'M11+M2');
  assert.equal(quote('CLIP', 136).single - quote('CLIP', 136).mixed, 4845);
  for (const [handling, mixed, boxes] of [[2284,17817,3], [2285,17820,2], [2286,17822,2]]) {
    const r = quote('TRAY', 17, handling);
    assert.ok(auditPlan(r));
    assert.deepEqual([r.mixed, r.boxes], [mixed, boxes]);
  }
  // Two cartons and three cartons cross exactly once for this order.
  for (let h = 0; h <= 3000; h++) {
    const x = quote('TRAY', 17, h);
    assert.equal(x.mixed, Math.min(13250 + 2 * h, 10965 + 3 * h));
    assert.equal(x.boxes, h < 2285 ? 3 : 2);
  }
  for (const a of [['CUP',0],['CUP',-1],['CUP',1.2],['TRAY',301],['TRAY',17,-1],['CLIP',2,0.2],['OTHER',1]]) {
    assert.throws(() => quote(...a), RangeError);
  }
  assert.equal(auditPlan({...current, plan:'L13+M3+S1'}), false);
  assert.equal(auditPlan({...old, mixed:old.mixed + 1}), false);
  console.log('900 independent rows, 900 load witnesses, 3001 handling values passed.');
  console.log('Lower cost vs single / main+tail / both:', wins.join(' / '));
  return rows;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) checkFixture();
