import unittest
from pathlib import Path

from bank_file import BrokenFileError, read_amount, read_bank_file
from bank_formats import RowError

SAMPLES = Path(__file__).resolve().parent.parent / "samples"
HEADER = "Date,Narration,Ref No,Withdrawal,Deposit\n"


def northfield(*rows, closing=None):
    closing = f"Total lines,{len(rows)},,," if closing is None else closing
    return (HEADER + "\n".join([*rows, closing])).encode()


def movements(lines):
    return [(line["direction"], line["amountPaise"], line["bankReference"], line["postedAt"]) for line in lines]


class ThreeFormats(unittest.TestCase):
    expected = [
        ("debit", 12241018, "636312345678", "2026-12-28T09:14:30.000Z"),
        ("credit", 49900, "636312345679", "2026-12-28T09:32:10.000Z"),
        # Ten past midnight in India is still the day before in UTC.
        ("debit", 4950, None, "2026-12-28T18:40:00.000Z"),
    ]

    def test_the_three_banks_give_the_same_lines(self):
        for file, bank in (("northfield.csv", "northfield"), ("kestrel.csv", "kestrel"),
                           ("bluewater-with-mistakes.tsv", "bluewater")):
            with self.subTest(bank):
                name, lines, _ = read_bank_file((SAMPLES / file).read_bytes())
                self.assertEqual(name, bank)
                self.assertEqual(movements(lines)[:3], self.expected)

    def test_every_kind_of_minus_means_money_left(self):
        rows = ["-10.00", "\u221210.00", "10.00-", "(10.00)", "+10.00", "10.00"]
        text = "Txn Time;Details;Amount;UTR\n" + "".join(f"2026-12-28 10:00:00;x;{row};\n" for row in rows)
        _, lines, rejected = read_bank_file((text + "Total lines;6;;").encode())
        self.assertEqual(rejected, [])
        self.assertEqual([line["direction"] for line in lines], ["debit"] * 4 + ["credit"] * 2)

    def test_excels_utf16_and_a_byte_order_mark_are_read(self):
        content = northfield('28/12/2026 14:44:30,x,,"1,000.00",').decode()
        for encoding in ("utf-16", "utf-8-sig"):
            self.assertEqual(read_bank_file(content.encode(encoding))[1][0]["amountPaise"], 100000)


class LineIds(unittest.TestCase):
    row = "28/12/2026 14:44:30,x,636312345678,10.00,"

    def test_the_same_file_gives_the_same_ids(self):
        content = northfield(self.row)
        self.assertEqual(read_bank_file(content), read_bank_file(content))

    def test_two_equal_rows_are_both_kept(self):
        _, lines, _ = read_bank_file(northfield(self.row, self.row))
        self.assertEqual(len({line["lineId"] for line in lines}), 2)


class RejectedRows(unittest.TestCase):
    def test_a_bad_row_is_named_and_the_others_stay(self):
        cases = {
            "28/12/2026 14:44:30,x,,10.00,10.00": "both",
            "28/12/2026 14:44:30,x,,,": "both empty",
            "31/02/2026 14:44:30,x,,10.00,": "real date",
            "12/28/2026 14:44:30,x,,10.00,": "real date",
            "28/12/2026 14:44:30,x,5.56386E+11,10.00,": "spreadsheet",
            "28/12/2026 14:44:30,x,12345,10.00,": "12 digits",
            "28/12/2026 14:44:30,x,,ten,": "amount",
            "28/12/2026 14:44:30,x,,-10.00,": "amount",
            "28/12/2026 14:44:30,x,,0.00,": "zero",
            "28/12/2026 14:44:30,x,10.00": "columns",
        }
        for row, reason in cases.items():
            with self.subTest(row):
                _, lines, rejected = read_bank_file(northfield("28/12/2026 14:44:30,x,,10.00,", row))
                self.assertEqual(len(lines), 1)
                self.assertEqual([item.row for item in rejected], [3])
                self.assertIn(reason, rejected[0].reason)

    def test_amounts_are_exact_or_refused(self):
        for text, paise in (("1,23,456.50", 12345650), ("123,456.5", 12345650), ("₹0.29", 29), ("Rs. 1.15", 115)):
            self.assertEqual(read_amount(text), paise)
        for text in ("1.005", "1,2", "12,34", "1.234,50", "", "1e3", "NaN", "१०", "10000000.01"):
            with self.subTest(text), self.assertRaises(RowError):
                read_amount(text)


class BrokenFiles(unittest.TestCase):
    row = "28/12/2026 14:44:30,x,,10.00,"

    def test_nothing_comes_out_of_a_broken_file(self):
        whole = northfield(self.row, self.row)
        cases = {
            "cut off": whole[:-20],
            "a row lost on the way": northfield(self.row, closing="Total lines,2,,,"),
            "header only": HEADER.encode(),
            "no rows": northfield(),
            "unknown columns": b"When,What\n1,2\n",
            "not text": b"\x89PNG\r\n\x1a\n\xff\xfe\x00",
            "empty": b"",
            "open quote": (HEADER + '28/12/2026 14:44:30,"x,,10.00,\n' + "Total lines,1,,,").encode(),
        }
        for name, content in cases.items():
            with self.subTest(name), self.assertRaises(BrokenFileError):
                read_bank_file(content)

    def test_a_file_cut_at_any_byte_is_refused(self):
        whole = northfield(self.row, self.row)
        end_of_count = whole.rindex(b"2") + 1
        for length in range(end_of_count):
            with self.subTest(length), self.assertRaises(BrokenFileError):
                read_bank_file(whole[:length])


if __name__ == "__main__":
    unittest.main()
