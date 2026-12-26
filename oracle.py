"""Independent price oracle for homogeneous orders. All prices are in fen."""

import csv
import sys
from dataclasses import dataclass
from itertools import permutations
from math import prod

Dims = tuple[int, int, int]
Rate = tuple[int, int]  # maximum pieces covered, price
Result = tuple[int, int]  # price, cartons
LIMIT = 300


@dataclass(frozen=True)
class Carton:
    inside: Dims
    outside: Dims
    tare: int
    gross_limit: int
    material: int


CARTONS = (
    Carton((26, 18, 15), (27, 19, 16), 180, 8_000, 160),
    Carton((38, 26, 22), (39, 27, 23), 350, 15_000, 280),
    Carton((50, 34, 30), (51, 35, 31), 580, 20_000, 450),
)
ITEMS = (
    ("CLIP", (12, 8, 7), 115, True),
    ("CUP", (8, 8, 21), 365, True),
    ("TRAY", (24, 16, 10), 280, False),
)


def rates(box: Carton, dims: Dims, grams: int, upright: bool) -> list[Rate]:
    """Invert the tariff to find the maximum payload at each half-kg price."""
    x, y, z = dims
    poses = ((x, y, z), (y, x, z)) if upright else permutations(dims)
    slots = max(
        prod(side // size for side, size in zip(box.inside, pose))
        for pose in poses
    )
    capacity = min(slots, (box.gross_limit - box.tare) // grams)
    if capacity == 0:
        return []

    # One half-kg covers 3,000 cubic centimetres or 500 grams.
    steps = (prod(box.outside) + 2999) // 3000
    bands = []
    while True:
        pieces = min(capacity, (500 * steps - box.tare) // grams)
        if pieces > 0 and (not bands or pieces > bands[-1][0]):
            bands.append((pieces, box.material + 325 * steps))
        if pieces == capacity:
            return bands
        steps += 1


def cover(options: list[Rate]) -> list[Result]:
    """Minimize (price, box count) for capacity at least equal to each order.

    Every real packing buys enough capacity. Conversely a cover can be
    unloaded to the requested count without raising its price. Empty boxes
    cannot be optimal because each box has a strictly positive price.
    """
    best = [(0, 0)]
    for qty in range(1, LIMIT + 1):
        candidates = []
        for pieces, price in options:
            cost, boxes = best[max(0, qty - pieces)]
            candidates.append((cost + price, boxes + 1))
        best.append(min(candidates))
    return best


def full_then_tail(qty: int, models: list[list[Rate]]) -> int:
    totals = []
    for main in models:
        capacity, full_price = main[-1]
        full, remainder = divmod(qty, capacity)
        tail_price = 0
        if remainder:
            tail_price = min(
                price
                for model in models if model[-1][0] <= capacity
                for pieces, price in model if pieces >= remainder
            )
        totals.append(full * full_price + tail_price)
    return min(totals)


def main() -> None:
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow(("sku", "qty", "single", "tail", "mixed", "boxes"))
    for sku, dims, grams, upright in ITEMS:
        models = [rates(box, dims, grams, upright) for box in CARTONS]
        models = [model for model in models if model]
        uniform = [cover(model) for model in models]
        mixed = cover([rate for model in models for rate in model])
        for qty in range(1, LIMIT + 1):
            single = min(table[qty][0] for table in uniform)
            tail = full_then_tail(qty, models)
            price, boxes = mixed[qty]
            writer.writerow((sku, qty, single, tail, price, boxes))


if __name__ == "__main__":
    main()
