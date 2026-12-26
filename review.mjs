import assert from 'node:assert/strict';
import {copyFileSync, existsSync, mkdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {here, json, save, scratch, verifyAndCite, readSpan, retrieve} from './local.mjs';
import {decision, evidenceKey, rowText} from './evidence.mjs';
import {checkFixture} from './verify.mjs';
import {quote} from './tariff.mjs';

const snapshot = process.argv.includes('--snapshot');
const exhaustive = process.argv.includes('--all');
const pack = join(here, 'pack');
const evidence = join(here, 'evidence');
const tray = (qty, fee = 0) => quote('TRAY', qty, fee);
const a = tray(16), b = tray(17), tie = tray(17, 2285);
const example = [a,b,tie];
if (snapshot) {
  for (const dir of [pack,evidence]) assert.ok(!existsSync(dir), 'Snapshot only writes completely new directories');
}

const rows = checkFixture();
await scratch(async ({build,mount,cli,folder}) => {
  const {image,policy,pin} = build(rows);
  console.log('Clean files-only export with no findings:', pin.chunks, 'chunks,', pin.bytes, 'bytes');
  console.log('sha256',pin.sha256,'\nstateRoot',pin.stateRoot);
  const shippedImage = join(pack, 'files.v5');
  if (!snapshot) {
    assert.deepEqual(pin, json(join(pack,'pin.json')));
    assert.ok(readFileSync(image).equals(readFileSync(shippedImage)), 'Rebuild differs from checked-in bytes');
    assert.deepEqual(json(policy),json(join(pack,'policy.json')));
    console.log('Rebuilt and shipped images are byte-identical.');
  }

  const generated = folder('new-evidence');
  const saved = [];
  const replay = async (root, dataFile, call, request, freshHit) => {
    const key = evidenceKey(request);
    const path = join(root,key + '.receipt.json');
    const proof = verifyAndCite(cli, path, dataFile, pin);
    const receipt = json(path).receipt;
    assert.equal(receipt.query,key);
    assert.equal(receipt.hitCount,1);
    assert.equal(receipt.returned.length,1);
    const [span] = receipt.returned;
    if (freshHit) {
      assert.equal(receipt.receiptId,freshHit.receiptId);
      for (const k of ['objectId','start','end']) assert.equal(span[k],freshHit[k]);
    }
    const content = await readSpan(call,span,pin);
    const result = decision(request,receipt,content);
    assert.ok(result.use,key);
    assert.equal(result.fen,request.mixed);
    const outputs = join(root,key + '.output.json');
    if (freshHit) save(outputs,proof);
    else assert.deepEqual(proof,json(outputs));
    return {receipt,content,result};
  };

  if (!snapshot) {
    await mount(shippedImage,join(pack,'policy.json'),pin,async call => {
      for (const r of example) saved.push(await replay(evidence,shippedImage,call,r));
    });
    console.log('All three shipped receipts verified and cited. Re-read their exact spans.');
  }

  // Rebuild in scratch, start a second server and collect genuinely new receipts.
  const fresh = [];
  await mount(image,policy,pin,async (call,config) => {
    for (const r of example) {
      const key = evidenceKey(r);
      const {hit} = await retrieve(call,key,pin);
      const tempFile = join(generated,key + '.receipt.json');
      cli('export',hit.receiptId,'--config',config,'--redact','--out',tempFile);
      fresh.push(await replay(generated,image,call,r,hit));
    }
    const more = exhaustive ? rows : [rows[0],quote('CLIP',136),quote('CUP',13),quote('CUP',12),rows.at(-1)];
    for (const r of [...more,tray(17,2284),tray(17,2286)]) {
      const key = evidenceKey(r);
      const {content} = await retrieve(call,key,pin);
      assert.ok(content.split(/\r?\n/).includes(rowText(r)),key);
    }
    console.log('Additional exact MCP search/get checks:',more.length + 2);
  });

  function changedRequest([old,updated,withFee]) {
    assert.equal(decision(b,old.receipt,old.content).use,false);
    assert.equal(decision(tie,updated.receipt,updated.content).use,false);
    assert.equal(decision(quote('CUP',17),updated.receipt,updated.content).use,false);
    assert.equal(decision(a,old.receipt,'').use,false);
    assert.equal(decision(b,updated.receipt,old.content).use,false);
    assert.equal(decision(tie,withFee.receipt,withFee.content + '\n' + rowText(tie)).use,false);
    assert.equal(updated.result.fen-old.result.fen,1135);
    assert.equal(withFee.result.cartons,2);
    assert.equal(withFee.result.fen,17820);
  }
  changedRequest(fresh);
  if (!snapshot) {
    changedRequest(saved);
    for (const [i,r] of fresh.entries()) {
      assert.notEqual(r.receipt.receiptId,saved[i].receipt.receiptId);
      assert.deepEqual(r.result,saved[i].result);
    }
  }
  for (const r of fresh) console.log('Fresh replay + cite PASS',JSON.stringify(r.result));
  console.log('TRAY016 receipt still verifies. For 17 units:',decision(b,fresh[0].receipt,fresh[0].content));
  console.log('TRAY017 receipt still verifies. With 2285 fen/carton:',decision(tie,fresh[1].receipt,fresh[1].content));

  if (snapshot) {
    mkdirSync(pack);
    mkdirSync(evidence);
    copyFileSync(image,shippedImage);
    copyFileSync(policy,join(pack,'policy.json'));
    save(join(pack,'pin.json'),pin);
    for (const r of example) for (const extension of ['.receipt.json','.output.json']) {
      const name = evidenceKey(r) + extension;
      copyFileSync(join(generated,name),join(evidence,name));
    }
  }
});
