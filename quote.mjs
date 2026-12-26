import {join} from 'node:path';
import assert from 'node:assert/strict';
import {here, json, readSpan, retrieve, scratch, verifyAndCite} from './local.mjs';
import {quote} from './tariff.mjs';
import {decision, evidenceKey} from './evidence.mjs';

const [sku, units, fee = '0', ...rest] = process.argv.slice(2);
const int = x => /^(0|[1-9]\d*)$/.test(x) ? Number(x) : NaN;
let order;
try {
  if (rest.length) throw Error('Too many arguments');
  order = quote(sku, int(units), int(fee));
  if (order.handling && (sku !== 'TRAY' || order.qty !== 17 || ![2284,2285,2286].includes(order.handling))) {
    throw Error('No evidence for that handling fee. Nonzero fees exist only for TRAY 17 at 2284, 2285 and 2286.');
  }
} catch (e) {
  console.error(e.message, '\nUsage: npm run quote -- TRAY 17 [handling-in-fen]');
  process.exit(2);
}

const pin = json(join(here,'pack','pin.json'));
const pack = join(here,'pack','files.v5');
const policy = join(here,'pack','policy.json');
await scratch(async ({mount, cli, cwd}) => {
  await mount(pack, policy, pin, async (call, config) => {
    const key = evidenceKey(order);
    const {hit} = await retrieve(call,key,pin);
    const file = join(cwd, 'query.json');
    cli('export',hit.receiptId,'--config',config,'--redact','--out',file);
    const {verify, cite} = verifyAndCite(cli, file, pack, pin);
    const {receipt} = json(file);
    assert.equal(receipt.receiptId,hit.receiptId);
    assert.equal(receipt.returned.length,1);
    const text = await readSpan(call,receipt.returned[0],pin);
    const verdict = decision(order,receipt,text);
    assert.ok(verdict.use,'No exact evidence for this order');
    console.log(JSON.stringify({
      synthetic:true, currency:'CNY fen', ...order,
      replay:verify.integrity, citation:cite, exactRow:verdict.use,
    },null,2));
  });
});
