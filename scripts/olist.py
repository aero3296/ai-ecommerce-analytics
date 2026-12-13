import csv
import io
import json
import sys
import zipfile
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

STATES = frozenset({
    "AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO",
    "MA", "MG", "MS", "MT", "PA", "PB", "PE", "PI", "PR",
    "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO",
})
SCORES = frozenset({"1", "2", "3", "4", "5"})


def parse_ts(raw):
    s = (raw or "").strip()
    if len(s) < 10 or s[4:5] != "-" or s[7:8] != "-":
        return None
    try:
        dt = datetime.fromisoformat(s[:-1] + "+00:00" if s.endswith("Z") else s)
    except ValueError:
        return None
    if dt.tzinfo is not None:
        dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


def read_csv(zf, kind):
    targets = (f"olist_{kind}_dataset.csv", f"{kind}.csv")
    names = [n for n in zf.namelist() if not n.endswith("/") and "__MACOSX/" not in n]
    member = None
    for target in targets:
        for n in names:
            base = n.replace("\\", "/").rsplit("/", 1)[-1].lower()
            if not base.startswith("._") and base == target:
                member = n
                break
        if member:
            break
    if not member:
        raise FileNotFoundError(f"Missing {targets[0]} in zip")
    with zf.open(member, "r") as raw:
        with io.TextIOWrapper(raw, encoding="utf-8-sig", newline="") as text:
            yield from csv.DictReader(text)


def aggregate_zip(source):
    with zipfile.ZipFile(source, "r") as zf:
        customers = {}
        for row in read_csv(zf, "customers"):
            cid = (row.get("customer_id") or "").strip()
            st = (row.get("customer_state") or "").strip().upper()
            if cid and st in STATES:
                customers[cid] = st

        payments, bad_pay = {}, set()
        for row in read_csv(zf, "order_payments"):
            oid = (row.get("order_id") or "").strip()
            if not oid or oid in bad_pay:
                continue
            try:
                val = Decimal((row.get("payment_value") or "").strip())
            except InvalidOperation:
                bad_pay.add(oid)
                payments.pop(oid, None)
                continue
            if not val.is_finite() or val < 0:
                bad_pay.add(oid)
                payments.pop(oid, None)
                continue
            payments[oid] = payments.get(oid, Decimal(0)) + val

        reviews = {}
        for row in read_csv(zf, "order_reviews"):
            oid = (row.get("order_id") or "").strip()
            score_s = (row.get("review_score") or "").strip()
            ts = parse_ts(row.get("review_answer_timestamp"))
            if not oid or score_s not in SCORES or ts is None:
                continue
            prev = reviews.get(oid)
            if prev is None or ts >= prev[0]:
                reviews[oid] = (ts, int(score_s))

        agg, seen, total = {}, set(), 0
        for row in read_csv(zf, "orders"):
            oid = (row.get("order_id") or "").strip()
            if not oid or oid in seen:
                continue
            seen.add(oid)
            if (row.get("order_status") or "").strip().lower() != "delivered":
                continue
            state = customers.get((row.get("customer_id") or "").strip())
            pay = payments.get(oid)
            if not state or pay is None:
                continue
            cents = int((pay * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
            p_ts = parse_ts(row.get("order_purchase_timestamp"))
            d_ts = parse_ts(row.get("order_delivered_customer_date"))
            e_ts = parse_ts(row.get("order_estimated_delivery_date"))
            if not (p_ts and d_ts and e_ts):
                continue
            p_day, d_day, e_day = p_ts.date(), d_ts.date(), e_ts.date()
            if d_day < p_day:
                continue
            key = (f"{p_day.year:04d}-{p_day.month:02d}", state)
            rec = agg.setdefault(key, [0, 0, 0, 0, 0, 0, 0, 0])
            late = d_day > e_day
            rec[0] += 1
            rec[1] += int(late)
            rec[2] += cents
            rec[3] += (d_day - p_day).days
            rev = reviews.get(oid)
            if rev is not None:
                idx = 4 if late else 6
                rec[idx] += 1
                rec[idx + 1] += rev[1]
            total += 1

    rows = [
        {
            "month": m, "state": s, "orders": r[0], "late": r[1],
            "paid": r[2], "days": r[3], "lateRated": r[4],
            "lateStars": r[5], "onTimeRated": r[6], "onTimeStars": r[7],
        }
        for (m, s), r in sorted(agg.items())
    ]
    return rows, total


def dump_json(rows):
    return json.dumps(rows, separators=(",", ":"), ensure_ascii=True)


def main(argv=None):
    args = sys.argv[1:] if argv is None else argv
    if len(args) != 2:
        raise SystemExit("Usage: python -B scripts/olist.py input.zip output.json")
    rows, total = aggregate_zip(args[0])
    if not rows:
        raise ValueError("No eligible orders. Check input columns.")
    with open(args[1], "w", encoding="utf-8", newline="\n") as fh:
        fh.write(dump_json(rows))
    print(f"orders={total} rows={len(rows)}")


if __name__ == "__main__":
    main()
