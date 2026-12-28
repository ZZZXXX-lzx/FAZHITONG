"""Run against the disposable test library after its initial import."""
import unittest
from database import Database
from integration_test import ENV, TAG, call
from research_data import statements, CASE


@unittest.skipUnless(ENV.get('FZT_TEST_MODE') == 'isolated' and ENV.get('DB_HOST') == '127.0.0.1'
                     and ENV.get('DB_NAME', '').endswith('_test'), 'requires isolated local test schema')
class AnalyticsTest(unittest.TestCase):
    def test_snapshot(self):
        db = Database(ENV)
        def publish(idx, text):
            row = dict.fromkeys(CASE, '')
            row.update(source='https://example.org/'+TAG+str(idx), case_year='2024',
                       court_name='江苏省测试法院', abstract='样本'+TAG, cause_name=TAG,
                       judgment_result='维持原判。', full_text=text)
            return int(db.execute('\n'.join(statements([], [row], upgrade=False))).split()[3])
        text = ('模拟案例'+TAG)*25
        self.assertEqual(1, publish(1, text))
        self.assertEqual(0, publish(2, ' \n'.join(text)))
        self.assertEqual(1, publish(3, text+'补充'))
        path = '/case/analytics'
        data = call(path)
        self.assertEqual(data['total'], sum(data['region'].values()))
        self.assertEqual(data['total'], sum(data['year'].values()))
        self.assertEqual(data['total'], data['library'])
        selected = call(path, region='江苏', year='2024', court='江苏省测试法院', cause=TAG, label='维持原判或裁定')
        self.assertEqual(2, selected['total'])
        self.assertEqual(2, len(selected['items']))
        self.assertEqual(0, call(path, region='浙江', cause=TAG)['total'])


if __name__ == '__main__':
    unittest.main()
