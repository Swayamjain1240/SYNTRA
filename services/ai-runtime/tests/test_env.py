import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.env import (  # noqa: E402
    EnvFileMissingError,
    EnvParseError,
    find_project_root,
    load_env,
    parse_env_file,
)


class ParseTests(unittest.TestCase):
    def test_parses_valid_lines(self):
        out = parse_env_file('# c\n\nAPP_NAME=SYNTRA\r\nQ="a b"\r\nE=\n')
        self.assertEqual(out, {"APP_NAME": "SYNTRA", "Q": "a b", "E": ""})

    def test_rejects_bad_line_and_key(self):
        with self.assertRaises(EnvParseError):
            parse_env_file("[TEMPLATE]\n")
        with self.assertRaises(EnvParseError):
            parse_env_file("1BAD=1\n")


class LoadTests(unittest.TestCase):
    def test_loads_and_respects_process_env(self):
        with tempfile.TemporaryDirectory() as tmp:
            Path(tmp, ".env").write_text("A=1\nB=2\n", encoding="utf-8")
            os.environ["A"] = "keep"
            try:
                loaded = load_env(Path(tmp))
                self.assertEqual(os.environ["A"], "keep")
                self.assertEqual(os.environ["B"], "2")
                self.assertEqual(list(loaded), ["B"])
            finally:
                os.environ.pop("A", None)
                os.environ.pop("B", None)

    def test_missing_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(EnvFileMissingError):
                load_env(Path(tmp))

    def test_finds_repository_root(self):
        root = find_project_root(Path(__file__))
        self.assertEqual(root.name, "SYNTRA")


if __name__ == "__main__":
    unittest.main()
