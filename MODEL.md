# Model and limits

This is a fixed test fixture. All dimensions, items and prices are invented. No carrier, customer or product catalog is represented. All order totals and handling charges are in integer CNY fen, 100 per yuan. The objective is the sum of the modeled parcel fees. Break ties with fewer parcels. There may be more than one equally good loading plan.

## What fits

A carton holds copies of one item in an axis-aligned grid. All items within it have the same orientation. An upright item may spin about the vertical axis. Other items may take any axis permutation. For a pose, multiply the three inside-to-item dimension quotients rounded down separately. Take the largest such product and cap it at floor((gross limit − tare) / unit weight). No mixed orientations, void fill, nesting, irregular shapes or mixed SKUs.

|SKU|cm|g|Upright|
|---|---|---:|---|
|CLIP|12 × 8 × 7|115|yes|
|CUP|8 × 8 × 21|365|yes|
|TRAY|24 × 16 × 10|280|no|

|Family|Inside cm|Outside cm|Tare g|Gross limit g|Material fen|
|---|---|---|---:|---:|---:|
|S|26 × 18 × 15|27 × 19 × 16|180|8000|160|
|M|38 × 26 × 22|39 × 27 × 23|350|15000|280|
|L|50 × 34 × 30|51 × 35 × 31|580|20000|450|

## What a carton costs

Charge 325 fen for each started half-kilogram. Dimensional weight in kg is outside volume in cm³ divided by 6000. For a nonempty feasible load use the larger of the two integer step counts.

```text
steps = max(ceil(outside volume / 3000), ceil((tare + load × unit grams) / 500))
carton total = 325 × steps + material + handling
```

|SKU|S, load → price|M, load → price|L, load → price|
|---|---|---|---|
|CLIP|1–8 → 1135|1–27 → 3205|1–64 → 6625|
|CUP|cannot fit|1–11 → 3205, 12 → 3530|1–24 → 6625|
|TRAY|1 → 1135|1–4 → 3205|1–12 → 6625|

Prices in the table include materials and assume zero extra handling. Handling is a flat extra charge per carton. No tax, minimum order fee, stacking or other surcharge applies.

## Three independently named results

- **single** minimizes over all loads using one family for the entire order. Several partly filled cartons are allowed.
- **tail** picks a main family, fills as many of its cartons as possible and sends the remainder in the cheapest fitting carton whose capacity is at most that of the main family. Minimize over main families.
- **mixed** allows any feasible combination including a single family. **boxes** counts cartons in a minimum-cost mixed witness. `L12+M4` means twelve pieces in one L and four in one M.

For 13 cups, two M cartons carrying 11 and 2 pieces cost 6410. Filling the first M with 12 instead would cost 6735 for the pair. A single L costs 6625. For 136 clips, two L loads of 64 and one S load of 8 cost 14385, saving 4845 against the one-family solution. The main-and-tail rule also costs 14385, so the advantage against that rule is zero.

## Verification by independent routes

`oracle.py` inverts the weight steps to derive purchasable capacity bands from the dimensions and masses. A minimum-cost capacity cover can be trimmed to the exact number of items without increasing cost. A cover with a whole removable carton cannot be optimal at positive prices. This generates `orders.csv`, 300 quantities for each SKU.

`tariff.mjs` starts with the fixed, published load table above. For every quantity it enumerates every possible exact last load and extends the cheapest smaller order. Any optimal arrangement has some last load, and replacing its prefix with a cheaper one would contradict optimality. The same argument applies to the fewest-cartons tie break. `verify.mjs` checks both baselines, mixed cost, carton count and each reconstructed witness.

## One extra tray

At 16 trays two cartons suffice. At 17 the two-carton solution must use two L cartons because L and M together hold 16. The three-carton solution L12+M4+S1 costs 10965 before handling. It is already globally cheapest at zero handling, so any solution with more cartons cannot overtake it at a positive handling fee.

```text
two cartons   = 13250 + 2h
three cartons = 10965 + 3h
tie at h      = 2285 fen per carton
```

At 2284 the third carton saves one fen. At 2285 both totals are 17820 and fewer cartons win. At 2286 two cartons save one fen. The sensitivity test checks every whole-fen charge from 0 through 3000. The evidence pack includes the zero-handling rows plus only the three extra boundary rows. Never infer that other fees have a receipt.

## Scope of evidence

The CLI replays the recorded search over the mounted image. The host then reads that exact returned span, checks its key and unique row, and recomputes all fields. It will decline an old quantity or handling charge even when the earlier receipt remains valid. The tests also reject a different SKU, missing data and duplicate rows. A local check cannot establish a real-world tariff, that goods fit in a physical carton, or that an agent actually used a result in a business decision.
