"""Timeline API checks on disposable MySQL only."""
import unittest

from database import Database
from integration_test import ENV, TAG, call


@unittest.skipUnless(ENV.get('FZT_TEST_MODE') == 'isolated' and ENV.get('DB_HOST') == '127.0.0.1'
                     and ENV.get('DB_NAME', '').endswith('_test'), 'requires isolated local test schema')
class TimelineTest(unittest.TestCase):
    def test_series(self):
        path = '/case/regulation/timeline'
        db = Database(ENV)
        call(path, expected=400)
        call(path, id=-1, expected=400)
        call(path, id=999999999, expected=404)
        title = '模拟条例' + TAG
        for issuer in ('甲机关','甲机关','乙机关','',''):
            db.execute("INSERT INTO regulation(title,law_type,issuing_authority,content) "
                       f"VALUES('{title}','地方性法规','{issuer}','测试文本')")
        results = call(path, keyword=title)
        self.assertEqual(4, len(results))
        for row in results:
            versions = call(path, id=row['id'])
            self.assertEqual(row['editions'], len(versions))
            self.assertEqual(1, len({r.get('issuingAuthority') for r in versions}))
            self.assertNotIn('content', versions[0])
        company = call(path, keyword='公司法')[0]
        self.assertEqual('中华人民共和国公司法', company['title'])
        versions = call(path, id=company['id'])
        self.assertEqual([266,218,218], [r['articleCount'] for r in versions])
        self.assertTrue(versions[0]['sourceUrl'])


if __name__ == '__main__':
    unittest.main()
