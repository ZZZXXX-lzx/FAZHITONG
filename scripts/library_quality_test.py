"""Run against an isolated local database and gateway only."""
import unittest

from database import Database
from integration_test import ENV, call, isolated_admin, register


@unittest.skipUnless(ENV.get('FZT_TEST_MODE') == 'isolated' and ENV.get('DB_HOST') == '127.0.0.1'
                     and ENV.get('DB_NAME', '').endswith('_test'), 'requires isolated local test schema')
class QualityTest(unittest.TestCase):
    def test_access_and_duplicate_detection(self):
        db = Database(ENV)
        path = '/case/library/quality'
        call(path, expected=401)
        call(path, register('USER', 'quality'), expected=403)
        admin = isolated_admin()
        original = call(path, admin)
        ids = db.execute("INSERT INTO case_government(abstract,full_text,status) "
                         "VALUES ('质检甲','模拟重复质检正文',1),('质检乙','模拟重复质检正文',1);"
                         "SELECT LAST_INSERT_ID()")
        try:
            result = call(path, admin)
            self.assertEqual(original['counts']['activeCases'] + 2, result['counts']['activeCases'])
            reasons = {row['reason'] for row in result['issues']}
            self.assertIn('在架案例正文完全相同', reasons)
            self.assertIn('在架案例缺来源或正文', reasons)
            self.assertNotIn('模拟重复质检正文', str(result))
        finally:
            db.execute(f"DELETE FROM case_government WHERE id IN ({int(ids)},{int(ids)+1}) "
                       "AND full_text='模拟重复质检正文'")


if __name__ == '__main__':
    unittest.main()
