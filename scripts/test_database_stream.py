"""Exercise the import pipe without a running MySQL instance or a local configuration."""
import sys
import unittest

from database import Database


def client(program):
    db = Database({"DB_NAME": "test_stream", "DB_PASSWORD": "unused"})
    db.command = [sys.executable, "-I", "-c", "import sys\n" + program]
    return db


class DatabaseStreamTest(unittest.TestCase):
    def test_multibyte_parts_in_order_with_one_connection(self):
        # Simulate more diagnostic output than a pipe can normally buffer before
        # the client starts reading the full document.
        db = client(
            "assert sys.argv[1:] == ['test_stream']\n"
            "sys.stdout.buffer.write(b' ' * 262144)\n"
            "sys.stdout.buffer.flush()\n"
            "sys.stdout.buffer.write(sys.stdin.buffer.read())"
        )
        parts = ["START TRANSACTION;", "SELECT '" + "附　则" * 50000 + "';", "COMMIT;"]
        self.assertEqual(db.execute_stream(iter(parts)), "\n".join(parts))

    def test_failed_client_does_not_return_partial_totals(self):
        db = client("sys.stdin.buffer.read()\nprint('42')\nsys.exit(1)")
        with self.assertRaisesRegex(SystemExit, "操作未完成"):
            db.execute_stream(["START TRANSACTION;", "SELECT 42;", "COMMIT;"])

    def test_early_disconnect_aborts_the_generator_before_commit(self):
        db = client("sys.stdin.buffer.readline()\nsys.exit(1)")

        def transaction():
            yield "START TRANSACTION;"
            for _ in range(8):
                yield "X" * 1048576
            self.fail("client disconnected but execution continued up to COMMIT")

        with self.assertRaisesRegex(SystemExit, "导入中断"):
            db.execute_stream(transaction())


if __name__ == "__main__":
    unittest.main()
