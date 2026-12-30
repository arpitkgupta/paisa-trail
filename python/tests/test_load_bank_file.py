"""Loads files into a small stand-in server, to see exactly what is sent and when."""

import contextlib
import hashlib
import hmac
import io
import json
import os
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from unittest.mock import patch

import load_bank_file

SAMPLES = Path(__file__).resolve().parent.parent / "samples"
SECRET = "only-for-tests-not-a-real-secret-at-all"
RUN = "run_5f0c1d9e7a3b48c2a6d4e8f01b2c3d4e"


class StandIn(BaseHTTPRequestHandler):
    def do_POST(self):
        body = self.rfile.read(int(self.headers["Content-Length"]))
        signature = "sha256=" + hmac.new(SECRET.encode(), body, hashlib.sha256).hexdigest()
        assert self.headers["X-Signature"] == signature
        self.server.requests.append((self.path, json.loads(body)))
        status = self.server.statuses.pop(0) if self.server.statuses else 200
        self.send_response(status)
        self.end_headers()
        self.wfile.write(b"{}")

    def log_message(self, *_):
        pass


class Loading(unittest.TestCase):
    def setUp(self):
        self.server = HTTPServer(("127.0.0.1", 0), StandIn)
        self.server.requests, self.server.statuses = [], []
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def load(self, file, *more):
        arguments = [str(file), "--run", RUN, "--url", f"http://127.0.0.1:{self.server.server_port}", *more]
        silent = contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO())
        with patch.dict(os.environ, WEBHOOK_SECRET=SECRET), patch("api.WAITS", (0,)), silent[0], silent[1]:
            return load_bank_file.main(arguments)

    def paths(self):
        return [path for path, _ in self.server.requests]

    def test_the_check_is_asked_for_after_all_the_lines(self):
        rows = "".join(f"28/12/2026 14:44:30,{i},,10.00,\n" for i in range(501))
        with tempfile.TemporaryDirectory() as folder:
            file = Path(folder) / "big.csv"
            file.write_text(f"Date,Narration,Ref No,Withdrawal,Deposit\n{rows}Total lines,501,,,", encoding="utf-8")
            self.assertEqual(self.load(file), 0)
        self.assertEqual(self.paths(), ["/feeds/bank-lines", "/feeds/bank-lines", "/feeds/check"])
        self.assertEqual([len(body["lines"]) for _, body in self.server.requests[:2]], [500, 1])

    def test_a_file_with_rejected_rows_sends_nothing_unless_told_to(self):
        file = SAMPLES / "bluewater-with-mistakes.tsv"
        self.assertEqual(self.load(file), 1)
        self.assertEqual(self.server.requests, [])
        self.assertEqual(self.load(file, "--skip-rejected"), 0)
        self.assertEqual(self.paths(), ["/feeds/bank-lines", "/feeds/check"])

    def test_a_refused_batch_stops_before_the_check(self):
        self.server.statuses = [404]
        self.assertEqual(self.load(SAMPLES / "northfield.csv"), 1)
        self.assertEqual(self.paths(), ["/feeds/bank-lines"])

    def test_the_same_lines_go_again_after_a_server_error(self):
        self.server.statuses = [503]
        self.assertEqual(self.load(SAMPLES / "northfield.csv"), 0)
        self.assertEqual(self.server.requests[0], self.server.requests[1])


if __name__ == "__main__":
    unittest.main()
