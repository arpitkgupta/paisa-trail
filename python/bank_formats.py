"""The bank files we can read. All three banks are invented.

Each format says how its rows are laid out. A row reader gets one row as {column: text} and returns
(direction, amount text, time text, reference text). bank_file.py checks the values.
"""

from dataclasses import dataclass
from typing import Callable


class RowError(ValueError):
    """This row can't be used. The text says why, without repeating what was in the row."""


@dataclass(frozen=True)
class BankFormat:
    name: str
    columns: tuple[str, ...]
    delimiter: str
    time_format: str
    read_row: Callable[[dict[str, str]], tuple[str, str, str, str]]


def read_northfield(row):
    """Two money columns, and exactly one of them is filled."""
    taken, given = row["Withdrawal"], row["Deposit"]
    if taken and given:
        raise RowError("both Withdrawal and Deposit are filled")
    if not taken and not given:
        raise RowError("Withdrawal and Deposit are both empty")
    return ("debit" if taken else "credit"), taken or given, row["Date"], row["Ref No"]


def read_kestrel(row):
    """One amount. A minus sign, in front or behind, or brackets mean that money left the account."""
    text = row["Amount"].replace("\u2212", "-")
    if text.startswith("(") and text.endswith(")"):
        direction, amount = "debit", text[1:-1]
    elif text.startswith("-"):
        direction, amount = "debit", text[1:]
    elif text.endswith("-"):
        direction, amount = "debit", text[:-1]
    else:
        direction, amount = "credit", text.removeprefix("+")
    return direction, amount, row["Txn Time"], row["UTR"]


def read_bluewater(row):
    """The direction has its own column: DR or CR."""
    direction = {"DR": "debit", "CR": "credit"}.get(row["Dr/Cr"].rstrip(".").upper())
    if direction is None:
        raise RowError("Dr/Cr must be DR or CR")
    return direction, row["Amount (INR)"], row["Posted On"], row["Reference"]


FORMATS = (
    BankFormat("northfield", ("Date", "Narration", "Ref No", "Withdrawal", "Deposit"), ",",
               "%d/%m/%Y %H:%M:%S", read_northfield),
    BankFormat("kestrel", ("Txn Time", "Details", "Amount", "UTR"), ";",
               "%Y-%m-%d %H:%M:%S", read_kestrel),
    BankFormat("bluewater", ("Posted On", "Amount (INR)", "Dr/Cr", "Reference", "Remarks"), "\t",
               "%d-%b-%Y %I:%M:%S %p", read_bluewater),
)
