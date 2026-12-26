// Deliberately small public fixture. Amounts are integer CNY fen, including materials.
// S/M/L offers are the per-load prices listed in MODEL.md. No carrier is implied.
export const goods = ['CLIP', 'CUP', 'TRAY'];
export const limit = 300;
const offers = {
  CLIP: { S: [8, 1135], M: [27, 3205], L: [64, 6625] },
  CUP:  { M: [12, 3205], L: [24, 6625] },
  TRAY: { S: [1, 1135], M: [4, 3205], L: [12, 6625] },
};

export function checkInput(sku, quantity, handling = 0) {
  if (!goods.includes(sku)) throw new RangeError('Expected CLIP, CUP or TRAY');
  const integer = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
  if (!integer(quantity, 1, limit)) throw new RangeError('Quantity must be an integer from 1 to 300');
  if (!integer(handling, 0, 1_000_000)) throw new RangeError('Handling must be 0..1000000 whole fen per carton');
}

export function keyOf(sku, n) {
  checkInput(sku, n);
  return sku + String(n).padStart(3, '0');
}

function cartonMenu(sku, handling) {
  return Object.entries(offers[sku]).map(([name, [size, base]]) =>
    Array.from({length: size}, (_, j) => ({
      name, load: j + 1,
      fee: base + (sku === 'CUP' && name === 'M' && j === 11 ? 325 : 0) + handling,
    }))
  );
}

// Enumerate exact last loads. In a tie keep fewer cartons. Equal-price,
// equal-count witnesses prefer the first smaller last load in S,M,L order.
function exactLoads(menu, end) {
  const rows = [{cost: 0, boxes: 0, plan: ''}];
  for (let n = 1; n <= end; n++) {
    let best;
    for (const {name, load, fee} of menu) {
      if (load > n) continue;
      const prev = rows[n - load];
      const cost = prev.cost + fee;
      const boxes = prev.boxes + 1;
      if (!best || cost < best.cost || (cost === best.cost && boxes < best.boxes)) {
        best = {cost, boxes, plan: (prev.plan ? prev.plan + '+' : '') + name + load};
      }
    }
    rows.push(best);
  }
  return rows;
}

function mainAndTail(n, families) {
  const costs = families.map(family => {
    const full = family.at(-1);
    const left = n % full.load;
    const allowed = families.filter(m => m.length <= full.load && m.length >= left);
    const tail = left ? Math.min(...allowed.map(m => m[left - 1].fee)) : 0;
    return Math.floor(n / full.load) * full.fee + tail;
  });
  return Math.min(...costs);
}

export function priceSheet(sku, end = limit, handling = 0) {
  checkInput(sku, end, handling);
  const families = cartonMenu(sku, handling);
  const any = exactLoads(families.flat(), end);
  const singles = families.map(m => exactLoads(m, end));
  return Array.from({length: end}, (_, i) => {
    const n = i + 1;
    const {cost, boxes, plan} = any[n];
    return {
      key: keyOf(sku, n), sku, qty: n, handling,
      single: Math.min(...singles.map(t => t[n].cost)),
      tail: mainAndTail(n, families), mixed: cost, boxes, plan,
    };
  });
}

export function quote(sku, qty, handling = 0) {
  return priceSheet(sku, qty, handling).at(-1);
}

// Check a witness directly without trusting the optimizer's backtracking.
export function auditPlan({sku, qty, handling, mixed, boxes, plan}) {
  checkInput(sku, qty, handling);
  let received = 0, price = 0;
  const pieces = plan.split('+');
  const menu = cartonMenu(sku, handling).flat();
  for (const text of pieces) {
    const entry = menu.find(m => m.name + m.load === text);
    if (!entry) return false;
    received += entry.load;
    price += entry.fee;
  }
  return received === qty && price === mixed && pieces.length === boxes;
}
