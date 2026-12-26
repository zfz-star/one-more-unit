// A receipt identifies a retrieval. Acceptance of a quote is a separate application decision.
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {quote} from './tariff.mjs';

export const evidenceKey = r => r.key + (r.handling ? 'H' + r.handling : '');
export const rowText = r => [
  evidenceKey(r), ...['sku','qty','handling','single','tail','mixed','boxes','plan'].map(k => k + '=' + r[k])
].join(' ');

export function decision(request, receipt, retrievedContent) {
  const expected = quote(request.sku, request.qty, request.handling);
  const key = evidenceKey(expected);
  if (receipt.query !== key) return {use:false, reason:'different request', required:key};
  const matching = retrievedContent.split(/\r?\n/).filter(s => s.startsWith(key + ' '));
  if (matching.length !== 1 || matching[0] !== rowText(expected)) {
    return {use:false, reason:'need one exact, repriced row', required:key};
  }
  return {use:true, key, fen:expected.mixed, cartons:expected.boxes, plan:expected.plan};
}

// Source directories contain only generated, explicitly selected public text.
export function writeSources(dir, rows) {
  const put = (file, lines) => writeFileSync(join(dir, file + '.md'), lines.join('\n') + '\n');
  const heading = '# Synthetic single-SKU parcel quote | amounts in CNY fen';
  const legend = 'handling is per carton and included in all prices. mixed is the least cost. The plan gives carton family and load.';
  for (let i = 0; i < rows.length; i += 4) {
    const group = rows.slice(i, i + 4);
    put('orders-' + String(1 + i / 4).padStart(3, '0'), [heading, legend, '', ...group.map(rowText)]);
  }
  for (const h of [2284, 2285, 2286]) {
    const atFee = quote('TRAY', 17, h);
    put('handling-' + h, [heading, legend, '', rowText(atFee)]);
  }
  put('how-to-ask', [
    '# Reprice a changed order | synthetic data',
    'A key is uppercase SKU plus a three-digit quantity, 001 through 300. The default extra handling fee is zero.',
    'For 17 TRAY items you may also append H and one of 2284, 2285, 2286 for a per-carton handling fee in fen.',
    'Search the exact key. Read the returned span and check SKU, units, quantity, handling and price before quoting.',
    'If the request changes, get new evidence. Never present an absent row, nearest quantity or previous receipt as a quote.',
    'Single means one family, partial loads allowed. Tail means full main cartons plus at most one no-larger tail.',
    'Mixed means any eligible loads, ties broken by fewest cartons. Every price is in CNY fen (100 per yuan).',
  ]);
  put('tariff', [
    '# Published fixture prices | synthetic loads | CNY fen per carton before extra handling',
    'CLIP  S loads 1-8 cost 1135. M 1-27 cost 3205. L 1-64 cost 6625.',
    'CUP   M loads 1-11 cost 3205. M 12 costs 3530. L 1-24 cost 6625. S does not fit.',
    'TRAY  S load 1 costs 1135. M 1-4 cost 3205. L 1-12 cost 6625.',
    'Plan syntax uses carton letters followed by their nonempty load, joined by plus signs.',
    'Prices include materials and rounded weight. Per-carton handling is added after this table. No tax, labor or service guarantee.',
  ]);
  put('extra-unit', [
    '# One extra tray | marginal cost versus savings',
    'At zero extra handling, 16 trays fit in L12+M4 for 9830 fen. The 17th tray adds S1 for 1135 fen.',
    'At 17 the total is 10965 fen. Two L cartons cost 13250 fen. Savings versus two L are 2285 fen.',
    'These are different questions. Never subtract an earlier quote from a different quantity to measure savings.',
    'The two totals at handling h are 10965+3h and 13250+2h. At h=2285 both cost 17820, so choose two cartons.',
    'Only the quantity and the per-carton handling fee may change here. All orders and rates are simulated.',
  ]);
  put('counterexamples', [
    '# When a shortcut changes the answer',
    'CUP quantity 13 at zero handling: M11+M2 costs 6410. M12+M1 costs 6735 because filling the first M crosses a weight step.',
    'A single L costs 6625. Splitting between partly filled M cartons beats that by 215. It uses just one family.',
    'CLIP quantity 136 at zero handling: L64+L64+S8 costs 14385, beating single-family 19230 by 4845.',
    'The full-cartons-plus-tail rule also gets 14385. Reporting an advantage over that shortcut would be wrong.',
  ]);
}
