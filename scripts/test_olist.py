import csv
import io
import os
import sys
import unittest
import zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import olist


def make_zip(orders, customers, payments, reviews):
    buf = io.BytesIO()
    tables = {
        "olist_orders_dataset.csv": (
            ["order_id", "customer_id", "order_status", "order_purchase_timestamp",
             "order_delivered_customer_date", "order_estimated_delivery_date"],
            orders,
        ),
        "olist_customers_dataset.csv": (["customer_id", "customer_state"], customers),
        "olist_order_payments_dataset.csv": (["order_id", "payment_value"], payments),
        "olist_order_reviews_dataset.csv": (
            ["order_id", "review_score", "review_answer_timestamp"], reviews
        ),
    }
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, (header, rows) in tables.items():
            s = io.StringIO()
            w = csv.writer(s)
            w.writerow(header)
            w.writerows(rows)
            zf.writestr(name, s.getvalue())
    buf.seek(0)
    return buf


class TestOlist(unittest.TestCase):
    def test_split_payment_and_same_day_not_late(self):
        z = make_zip(
            [
                ["o1", "c1", "delivered", "2018-01-10 08:00:00", "2018-01-10 23:59:59", "2018-01-10 00:00:00"],
                ["o2", "c2", "delivered", "2018-01-10 22:00:00", "2018-01-12 01:00:00", "2018-01-11 00:00:00"],
            ],
            [["c1", "sp"], ["c2", "SP"]],
            [["o1", "10.10"], ["o1", "20.20"], ["o2", "0.00"], ["o2", "99.95"]],
            [["o1", "5", "2018-01-11 10:00:00"], ["o2", "2", "2018-01-13 09:00:00"]],
        )
        rows, total = olist.aggregate_zip(z)
        self.assertEqual(total, 2)
        self.assertEqual(rows, [{
            "month": "2018-01", "state": "SP", "orders": 2, "late": 1,
            "paid": 13025, "days": 2, "lateRated": 1, "lateStars": 2,
            "onTimeRated": 1, "onTimeStars": 5,
        }])
        self.assertEqual(
            olist.dump_json(rows),
            '[{"month":"2018-01","state":"SP","orders":2,"late":1,'
            '"paid":13025,"days":2,"lateRated":1,"lateStars":2,'
            '"onTimeRated":1,"onTimeStars":5}]',
        )

    def test_duplicate_reviews_latest_valid_wins(self):
        z = make_zip(
            [["o1", "c1", "delivered", "2018-02-01 10:00:00", "2018-02-05 10:00:00", "2018-02-04 00:00:00"]],
            [["c1", "RJ"]],
            [["o1", "50.00"]],
            [
                ["o1", "1", "2018-02-06 08:00:00"],
                ["o1", "4", "2018-02-07 09:00:00"],
                ["o1", "9", "2018-02-08 09:00:00"],
                ["o1", "5", "bad-date"],
                ["o1", "2", "2018-02-06 12:00:00"],
            ],
        )
        rows, total = olist.aggregate_zip(z)
        self.assertEqual(total, 1)
        self.assertEqual(rows[0]["lateRated"], 1)
        self.assertEqual(rows[0]["lateStars"], 4)
        self.assertEqual(rows[0]["onTimeRated"], 0)
        self.assertEqual(rows[0]["onTimeStars"], 0)

    def test_invalid_dates_and_order_filtering(self):
        z = make_zip(
            [
                ["ok_rj", "c_rj", "delivered", "2018-03-01 10:00:00", "2018-03-03 10:00:00", "2018-03-05 00:00:00"],
                ["ok_rj", "c_rj", "delivered", "2018-03-01 10:00:00", "2018-03-03 10:00:00", "2018-03-05 00:00:00"],
                ["ok_mg", "c_mg", "delivered", "2018-02-28 10:00:00", "2018-03-02 10:00:00", "2018-03-02 00:00:00"],
                ["shipped", "c_rj", "shipped", "2018-03-01 10:00:00", "2018-03-02 10:00:00", "2018-03-05 00:00:00"],
                ["no_deliv", "c_rj", "delivered", "2018-03-01 10:00:00", "", "2018-03-05 00:00:00"],
                ["bad_date", "c_rj", "delivered", "not-a-date", "2018-03-02 10:00:00", "2018-03-05 00:00:00"],
                ["before_p", "c_rj", "delivered", "2018-03-05 10:00:00", "2018-03-04 10:00:00", "2018-03-06 00:00:00"],
                ["bad_st", "c_xx", "delivered", "2018-03-01 10:00:00", "2018-03-02 10:00:00", "2018-03-05 00:00:00"],
                ["bad_pay", "c_rj", "delivered", "2018-03-01 10:00:00", "2018-03-02 10:00:00", "2018-03-05 00:00:00"],
                ["no_pay", "c_rj", "delivered", "2018-03-01 10:00:00", "2018-03-02 10:00:00", "2018-03-05 00:00:00"],
            ],
            [["c_rj", "RJ"], ["c_mg", "MG"], ["c_xx", "XX"]],
            [
                ["ok_rj", "12.34"], ["ok_mg", "56.78"], ["shipped", "10.00"],
                ["no_deliv", "10.00"], ["bad_date", "10.00"], ["before_p", "10.00"],
                ["bad_st", "10.00"], ["bad_pay", "10.00"], ["bad_pay", "-1.00"],
            ],
            [],
        )
        rows, total = olist.aggregate_zip(z)
        self.assertEqual(total, 2)
        self.assertEqual([(r["month"], r["state"]) for r in rows], [("2018-02", "MG"), ("2018-03", "RJ")])
        self.assertEqual(rows[0]["paid"], 5678)
        self.assertEqual(rows[0]["days"], 2)
        self.assertEqual(rows[1]["orders"], 1)
        self.assertEqual(rows[1]["paid"], 1234)


if __name__ == "__main__":
    unittest.main()
