# One More Unit

**A verified receipt can answer yesterday's question perfectly.** A customer adds one tray. The old search still replays, but the order needs different evidence. This local Knolo fixture makes that mistake reproducible, then changes the handling fee by one fen to test an independent constraint.

|Exact request|Fee per carton|Best load|Total CNY|What changed|
|---|---:|---|---:|---|
|[TRAY016](evidence/TRAY016.output.json)|0.00|L12 + M4|98.30|Original order|
|[TRAY017](evidence/TRAY017.output.json)|0.00|L12 + M4 + S1|109.65|Another unit adds 11.35|
|TRAY017H2284|22.84|L12 + M4 + S1|178.17|Three cartons win by 0.01|
|[TRAY017H2285](evidence/TRAY017H2285.output.json)|22.85|L12 + L5|178.20|Same cost, fewer cartons|
|TRAY017H2286|22.86|L12 + L5|178.22|Two cartons win by 0.01|

All data is synthetic. At 17 units and zero handling, choosing three cartons saves **22.85 vs two cartons at 17 units**. Increasing the order from 16 to 17 costs **11.35 more**. Those comparisons answer different questions.

## Run locally

Use Node 20+ and npm. Tested with Node 22 on Linux and Node 24 on Windows. Install once. Tests run locally using the released Knolo packages, isolated scratch directories and no service account.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run quote -- TRAY 17 2285
npm run quote -- CUP 13
```

`npm test` independently reprices 900 rows, checks 3,001 handling fees, rebuilds the files-only image and compares its bytes. It replays three shipped receipts and obtains three new redacted receipts through a separate stdio MCP process. Each must pass both CLI checks. The host reads each returned span and checks the exact request, unique row, price and loading plan. A changed request must decline the earlier evidence. The shipped files stay untouched.

- `npm run quote -- SKU QUANTITY [HANDLING_IN_FEN]` queries **CLIP, CUP, TRAY**, quantities 1–300, zero fee by default. The only nonzero cases are the three in the table. An unsupported fee stops the command.
- `npm test -- --all` also retrieves every baseline row and both neighboring fee rows over MCP. This takes longer.
- `node verify.mjs` checks the arithmetic with no dependencies. Optional Python 3.10+ can reproduce [orders.csv](orders.csv) using `python3 oracle.py`. See [model and limits](MODEL.md) for dimensions, independent methods and counterexamples.

## Replay one shipped receipt

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify evidence/TRAY017.receipt.json --pack pack/files.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite evidence/TRAY017.receipt.json --pack pack/files.v5
```

[Pin](pack/pin.json) for the files-only image

```text
sha256     af6d993f94789e23eb92388ededd9494562e21a344753aff65445afc639f7e9b
stateRoot  sha256-cc5d98173ffb81b6801de8da5c1a610457799a2638af6f31cac29fa3fd864b16
```

[Recorded output](evidence/TRAY017.output.json) shows `ok=true`, `integrity=record-and-replay`, `decision=allow` and `redactedCaller=true`. The citation is `knolo-verified-answer-v1`. Fresh receipt IDs and citation bundle digests vary. The image pin and business decision must agree.

## Reuse in an agent host

Use [the pack](pack/files.v5) with [its policy](pack/policy.json) and the pinned local mount in [local.mjs](local.mjs). Build a key with [evidence.mjs](evidence.mjs), query that key with `knolo_search`, export the redacted receipt and run `verify` and `cite`. Read the reported span using `knolo_get` and compare one complete row against the current request. The receipt covers retrieval integrity. Real carrier rates, physical fit and the correctness of the business conclusion require separate checks.

The [upstream sharing](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/pack-share-mount.md), [receipt](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md) and [citation](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/verified-answer.md) guides explain the portable workflow.

Original synthetic fixture, code and documentation developed and tested with AI assistance. Released under [Apache-2.0](LICENSE). Dependencies retain their respective licenses.
