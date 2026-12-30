import unittest

from score import compare


def problem(code="DOUBLE_DEBIT", amount=100, order="ord_a", line="line_a"):
    return {"code": code, "amountPaise": amount, "orderIds": [order], "paymentIds": [], "refundIds": [], "lineIds": [line]}


class Compare(unittest.TestCase):
    def counts(self, planted, reported):
        result = compare(planted, reported)
        return tuple(result[name].total() for name in ("found", "missed", "false alarms"))

    def test_each_kind_of_mistake_is_seen(self):
        answer = problem()
        cases = {
            "right": ([answer], (1, 0, 0)),
            "missed": ([], (0, 1, 0)),
            "reported twice": ([answer, answer], (1, 0, 1)),
            "another amount": ([problem(amount=101)], (0, 1, 1)),
            "another bank line": ([problem(line="line_b")], (0, 1, 1)),
            "another code": ([problem(code="UNMATCHED")], (0, 1, 1)),
        }
        for name, (reported, expected) in cases.items():
            with self.subTest(name):
                self.assertEqual(self.counts([answer], reported), expected)

    def test_the_order_of_ids_does_not_matter(self):
        one, other = problem(), problem()
        one["paymentIds"], other["paymentIds"] = ["pay_a", "pay_b"], ["pay_b", "pay_a"]
        self.assertEqual(self.counts([one], [other]), (1, 0, 0))


if __name__ == "__main__":
    unittest.main()
