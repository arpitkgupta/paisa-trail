"""Turns a bank's CSV file into the bank lines the API takes (docs/api.md, POST /feeds/bank-lines)."""

import csv
import hashlib
import io
import re
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from bank_formats import FORMATS, RowError

INDIA = timezone(timedelta(hours=5, minutes=30))
MAX_AMOUNT_PAISE = 1_000_000_000
CLOSING_WORDS = "Total lines"

# 1,234.50 and 1,23,456.50 and 1234.5. A comma may only stand where a thousands or lakh comma does.
AMOUNT = re.compile(r"(\d+|\d{1,3}(?:,\d{2,3})*,\d{3})(?:\.(\d{1,2}))?")


class BrokenFileError(ValueError):
    """The file as a whole can't be trusted, so none of it is used."""


@dataclass(frozen=True)
class Rejected:
    row: int
    reason: str


def read_bank_file(content: bytes):
    """Returns (format name, bank lines, rejected rows), or raises BrokenFileError and returns nothing."""
    text = _decode(content)
    bank, header_row, rows = _find_table(text)
    rows = _without_closing_row(rows)

    lines, rejected, seen = [], [], Counter()
    for row_number, cells in rows:
        try:
            values = _read_values(bank, cells)
        except RowError as error:
            rejected.append(Rejected(row_number, str(error)))
            continue
        # Two equal rows are two real movements. The count keeps their ids apart.
        seen[values] += 1
        lines.append(_to_line(bank.name, values, seen[values]))
    if not lines and not rejected:
        raise BrokenFileError(f"there are no rows under the header in row {header_row}")
    return bank.name, lines, rejected


def _decode(content):
    encoding = "utf-16" if content[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-8-sig"
    try:
        return content.decode(encoding)
    except UnicodeDecodeError:
        raise BrokenFileError("the file isn't UTF-8 or UTF-16 text") from None


def _find_table(text):
    """Banks put an address or a title above the table, so look for the first row that is a known header."""
    for bank in FORMATS:
        reader = csv.reader(io.StringIO(text, newline=""), delimiter=bank.delimiter, strict=True)
        rows = []
        header_row = None
        try:
            for cells in reader:
                cells = [cell.strip() for cell in cells]
                if header_row is None:
                    if tuple(cells) == bank.columns:
                        header_row = reader.line_num
                elif any(cells):
                    rows.append((reader.line_num, cells))
        except csv.Error:
            # Text above another bank's table can look broken to this one. Past our own header it really is.
            if header_row is None:
                continue
            raise BrokenFileError(f"the table breaks off near row {reader.line_num}") from None
        if header_row is not None:
            return bank, header_row, rows
    raise BrokenFileError("no known header was found")


def _without_closing_row(rows):
    """The last row says how many lines there are. Without it, or with another number, part of the file is missing."""
    closing = [cell for cell in rows[-1][1] if cell] if rows else []
    if len(closing) != 2 or closing[0] != CLOSING_WORDS or not re.fullmatch(r"[0-9]+", closing[1]):
        raise BrokenFileError(f'the closing row "{CLOSING_WORDS}" is missing, so the file may be cut off')
    rows = rows[:-1]
    if int(closing[1]) != len(rows):
        raise BrokenFileError(f"the closing row says {closing[1]} lines, but the file has {len(rows)}")
    return rows


def _read_values(bank, cells):
    if len(cells) != len(bank.columns):
        raise RowError(f"has {len(cells)} columns instead of {len(bank.columns)}")
    direction, amount, time, reference = bank.read_row(dict(zip(bank.columns, cells)))
    return direction, read_amount(amount), read_time(time, bank.time_format), read_reference(reference)


def read_amount(text):
    """Rupees as text to whole paise. It never goes through a float, which can't hold every paisa."""
    text = re.sub(r"^(₹|Rs\.?|INR)\s*", "", text.strip(), flags=re.IGNORECASE)
    match = AMOUNT.fullmatch(text)
    if not match or not text.isascii():
        raise RowError("the amount isn't a number of rupees with at most two decimals")
    rupees, paise = match.groups()
    total = int(rupees.replace(",", "")) * 100 + int((paise or "").ljust(2, "0"))
    if not 1 <= total <= MAX_AMOUNT_PAISE:
        raise RowError("the amount is zero or too large")
    return total


def read_time(text, time_format):
    """Banks print Indian time. We keep UTC."""
    try:
        local = datetime.strptime(text, time_format).replace(tzinfo=INDIA)
        return local.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    except (ValueError, OverflowError):
        raise RowError("the date isn't a real date in this bank's format") from None


def read_reference(text):
    if text in ("", "-", "NA"):
        return None
    # Some banks put a ' in front, so that Excel keeps the number as text.
    text = text.removeprefix("'")
    if re.fullmatch(r"[0-9.]+E\+?[0-9]+", text, flags=re.IGNORECASE):
        raise RowError("the reference was shortened by a spreadsheet, like 5.56E+11")
    if not re.fullmatch(r"[0-9]{12}", text):
        raise RowError("the reference isn't 12 digits")
    return text


def _to_line(bank_name, values, count):
    direction, amount_paise, posted_at, reference = values
    # Made from the row itself, so loading the same file twice gives the same ids and adds nothing.
    key = "|".join([bank_name, direction, str(amount_paise), posted_at, reference or "", str(count)])
    return {
        "lineId": "line_" + hashlib.sha256(key.encode()).hexdigest()[:24],
        "direction": direction,
        "amountPaise": amount_paise,
        "bankReference": reference,
        "postedAt": posted_at,
    }
