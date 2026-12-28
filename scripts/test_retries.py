import unittest
from unittest.mock import patch
from library_sync.sources import Client, LISTS, Unavailable


class RetryTests(unittest.TestCase):
    @patch('library_sync.sources.time.sleep')
    def test_recovery(self, sleep):
        client = Client()
        with patch.object(client.opener, 'open', side_effect=TimeoutError) as request:
            with self.assertRaises(Unavailable):
                client.read(LISTS['guidance'])
            self.assertEqual(request.call_count, 3)
            request.reset_mock()
            with self.assertRaises(Unavailable):
                client.read(LISTS['guidance'], {})
            request.assert_called_once()

    @patch('library_sync.sources.time.sleep')
    def test_second_attempt(self, sleep):
        client = Client()
        with patch.object(client, '_read_once') as request:
            request.side_effect = [self.timeout(), b'ok']
            self.assertEqual(client.read(LISTS['guidance']), b'ok')
            sleep.assert_called_once_with(2)

    def timeout(self):
        error = Unavailable()
        error.__cause__ = TimeoutError()
        return error
