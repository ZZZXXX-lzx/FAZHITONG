"""Deterministic parser, retry and schedule tests. Never call a publisher or a database."""
import io
import unittest
import zipfile
from contextlib import redirect_stdout, redirect_stderr
from unittest.mock import Mock, patch
from xml.sax.saxutils import escape

import research_sync as worker
from library_sync import cases, laws, sources


def document(*lines):
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, 'w') as docx:
        paragraphs = ''.join('<p><r><t>' + escape(s) + '</t></r></p>' for s in lines)
        docx.writestr('word/document.xml', '<document><body>' + paragraphs + '</body></document>')
    return stream.getvalue()


def body(*paragraphs):
    return '<div id="zoom">' + ''.join('<p>' + escape(p) + '</p>' for p in paragraphs) + '</div>'


def listing(*ids):
    return '\n'.join(f'<a title="测试典型案例" href="/zixun/xiangqing/{i}.html">题名</a>'
                     '<i class="date">2026-01-01</i>' for i in ids)


def sample(prefix):
    return [prefix + '合同纠纷测试案', '【基本案情】', prefix + '方与对方协商，记录用于测试材料解析。' * 4,
            '【裁判结果】', '测试文本用于确认结果可以被单独读出。', '【典型意义】', '测试内容用于确认不同案件之间没有串段。' * 3]


class CaseSources(unittest.TestCase):
    url = cases.COURT + '/zixun/xiangqing/1.html'

    def test_batch_is_separated_and_provenance_preserved(self):
        raw = body(*sample('甲'), *sample('乙'))
        result = cases.parse_batch(raw, self.url, '典型案例', '2026-01-01', 'court')
        self.assertEqual(len(result), 2)
        self.assertIn('甲合同', result[0]['abstract'])
        self.assertNotIn('乙合同', result[0]['full_text'])
        self.assertEqual(result[1]['case_year'], '2026')
        self.assertNotEqual(cases.identity(result[0]), cases.identity(result[1]))
        self.assertTrue(result[0]['source'].startswith(self.url + '#case-'))
        self.assertFalse(cases.parse_batch(raw, self.url, '一批指导性案例', '2026-01-01', 'court'))
        client = Mock()
        client.text.side_effect = [listing(1, 2), raw, raw]
        data = sources.collect(client, 'court', set(), {})
        self.assertEqual((len(data.cases), len(data.items), data.failed), (2, 2, 0))

    def test_known_links_skipped_and_notices_verified(self):
        client = Mock()
        client.text.return_value = listing(1)
        data = sources.collect(client, 'court', {self.url}, {})
        self.assertEqual((len(data.items), client.text.call_count, data.failed), (0, 1, 0))
        self.assertEqual(cases.retired_cases(body('第12号、34号和56号指导性案例不再参照。')), {12, 34, 56})
        self.assertFalse(cases.retired_cases(body('第12号指导性案例。')))
        with patch.object(sources, 'headlines', return_value=[(self.url, '不再参照', '2025-01-01')]):
            client.text.return_value = body('第12号指导案例不再参照。自2099年1月1日起施行。')
            data = sources.collect(client, 'notices', set(), {12: self.url})
            self.assertFalse(data.items or data.states)
            client.text.return_value = body('第12号指导案例不再参照。自2020年1月1日起施行。')
            data = sources.collect(client, 'notices', set(), {12: self.url})
            self.assertEqual(data.states[0]['state'], 'retired')

    def test_retry_keeps_successful_items_only(self):
        client = Mock()
        client.text.side_effect = [listing(1, 2, 3), body(*sample('甲')), body('无法明确拆分'), '<div>请稍后再试</div>']
        data = sources.collect(client, 'court', set(), {})
        self.assertEqual((len(data.cases), data.failed), (1, 1))
        self.assertEqual([v['state'] for v in data.items.values()], ['ok', 'review'])
        self.assertNotIn(self.url.replace('/1.html', '/3.html'), data.items)
        client.text.side_effect = ['错误页']
        self.assertEqual(sources.collect(client, 'court', set(), {}).failed, 1)

    def test_resume_past_a_page_of_already_imported_cases(self):
        urls = [cases.COURT + f'/zixun/xiangqing/{n}.html' for n in range(1, 13)]
        seen = set(urls[:8] + [urls[-1]])
        client = Mock()
        client.text.side_effect = [listing(*range(1, 11)), body(*sample('甲')), body(*sample('乙')),
                                   listing(11, 12), body(*sample('丙'))]
        result = sources.collect(client, 'court', seen, {}, pending={urls[8]})
        self.assertEqual(len(result.cases), 3)
        self.assertEqual(set(result.items), set(urls[8:11]))
        client.text.side_effect = [listing(*range(1, 11)), listing(11, 12), body(*sample('丙'))]
        result = sources.collect(client, 'court', seen.union(urls[:10]), {}, pending={urls[10]})
        self.assertEqual(set(result.items), {urls[10]})

    def test_safety_and_page_limit(self):
        for url in ('https://www.court.gov.cn.other.example/a', 'http://www.court.gov.cn/',
                    'https://user@www.spp.gov.cn/', self.url + '#fake'):
            with self.assertRaises(sources.Unavailable):
                sources.allowed(url)
        sources.allowed(self.url)
        client = Mock()
        client.text.side_effect = [listing(1, 2), body(*sample('甲'))]
        with patch.object(sources, 'MAX_DETAILS', 1):
            data = sources.collect(client, 'court', set(), {})
        self.assertTrue(data.more)
        self.assertEqual(len(data.cases), 1)
        self.assertEqual(data.items[self.url.replace('/1.html', '/2.html')]['state'], 'pending')


class LawSources(unittest.TestCase):
    entry = dict(bbbs='a' * 32, title='测试条例', gbrq='2026-01-02', sxrq='2026-04-01', flxz='行政法规',
                 sxx=3, zdjgName='示例机关')
    detail = dict(entry, ossFile=dict(ossWordPath='example.docx'))
    url = laws.DETAIL + entry['bbbs']

    def test_docx_title_numbering_and_chapters(self):
        raw = document('测试条例', '第一章 总则', '第一条　示例第一段。', '后续段落。', '第一条之一 测试款。',
                       '第二章 范围', '第二条 第二条正文。', '附件：', '附表文字。')
        record = laws.parse_document(self.entry, self.detail, raw)
        self.assertEqual(record['source_url'], self.url)
        self.assertEqual(record['articles'], [['第一条', '示例第一段。\n后续段落。'],
                                              ['第一条之一', '测试款。'], ['第二条', '第二条正文。']])
        for lines in [('其他标题', '第一条 正文。'), ('测试条例', '第一条 正文。', '第三条 缺号。'),
                      ('测试条例', '第一条　正文。', '第一条 重复。'), ('测试条例', '第一条')]:
            with self.assertRaises(ValueError):
                laws.parse_document(self.entry, self.detail, document(*lines))
        with self.assertRaises(ValueError):
            laws.parse_document(self.entry, dict(self.detail, bbbs='b' * 32), raw)

    def test_unnumbered_text_and_unsupported_documents(self):
        record = laws.parse_document(self.entry, self.detail, document('测试条例', '本段文字用于测试未分条的完整批复。' * 8))
        self.assertFalse(record['articles'])
        self.assertIn('完整批复', record['content'])
        client = Mock()
        client.api.side_effect = [dict(total=1, rows=[self.entry]), dict(data=self.entry)]
        data = sources.collect(client, 'national', set(), {})
        self.assertEqual(data.items[self.url]['state'], 'review')
        self.assertFalse(data.laws)
        client.read.assert_not_called()

    def test_document_source_and_repeated_check(self):
        client = Mock()
        catalog = dict(total=1, rows=[self.entry])
        client.api.side_effect = [catalog, dict(data=self.detail),
                                  dict(data=dict(url='https://flkoss.obs-bj2.cucloud.cn/a.docx')), catalog]
        client.read.return_value = document('测试条例', '第一条 正文内容。')
        result = sources.collect(client, 'national', set(), {})
        self.assertEqual(len(result.laws), 1)
        self.assertEqual(result.items[self.url]['state'], 'ok')
        again = sources.collect(client, 'national', set(result.items), {})
        self.assertFalse(again.laws or again.items or again.failed)
        self.assertEqual(client.read.call_count, 1)

    def test_law_list_resume_and_pending_marker(self):
        rows = [dict(self.entry, bbbs=f'{i:032x}') for i in range(101)]
        urls = [laws.DETAIL + r['bbbs'] for r in rows]
        client = Mock()
        client.api.side_effect = [dict(total=101, rows=rows[:100]), dict(total=101, rows=[rows[100]])]
        data = list(sources.catalog_rows(client, 'national', set(urls[:100]), {urls[-1]}))
        self.assertEqual(data, [(rows[-1], urls[-1])])
        with patch.object(sources, 'MAX_DETAILS', 0):
            client.api.side_effect = [dict(total=101, rows=rows[:100])]
            data = sources.collect(client, 'national', set(), {})
            self.assertTrue(data.more)
            self.assertEqual(data.items[urls[0]]['state'], 'pending')

    def test_require_verified_edition_for_a_status_change(self):
        client = Mock()
        for status in (1, 2, 3, 4):
            client.api.return_value = dict(data=dict(self.detail, sxx=status))
            data = sources.Changes()
            sources.recheck_editions(client, 'national', [(self.url, '测试条例', 'ok')], data)
            self.assertEqual(data.states[0]['state'], 'changed' if status in (1, 2) else 'ok')
        client.api.return_value = dict(data=dict(self.detail, title='其他法规', sxx=1))
        data = sources.Changes()
        with self.assertRaises(sources.Unavailable):
            sources.recheck_editions(client, 'national', [(self.url, '测试条例', 'ok')], data)
        self.assertFalse(data.states)

    def test_rules_and_treaty_metadata(self):
        rule = body('国家示例机关', '令第1号', '测试管理办法', '自2026年5月1日起施行。', '第一条 测试条文。')
        parsed = laws.parse_rule(rule, 'https://www.cac.gov.cn/2026-02/01/c_1.htm', '测试管理办法', '2026-02-01')
        self.assertEqual(parsed['effective_date'], '2026-05-01')
        cells = ['条约通过时间：', '2020.11.01', '领域：', '文化', '对我国生效时间：', '2022.01.01']
        header = '<p class="neirongp">测试协定</p><a>中文本</a><a href="/tykfiles/2020/a.pdf">原文</a>'
        page = header + ''.join('<td>' + x + '</td>' for x in cells)
        with self.assertRaises(ValueError):
            laws.parse_treaty(page.replace('中文本', '外文本'), '', '测试协定', '')
        item = laws.parse_treaty(page, 'https://treaty.mfa.gov.cn/web/detail1.jsp?objid=1', '测试协定', '')
        self.assertEqual((item['status'], item['effective_date'], item['articles']), ('条约索引', '2022-01-01', []))
        with self.assertRaises(ValueError):
            laws.parse_treaty(page.replace('2020.11.01', ''), '', '测试协定', '')


class Worker(unittest.TestCase):
    def test_review_is_retryable_and_pending_is_not_success(self):
        db = Mock()
        db.execute.return_value = "a\tknown\nb\tpending\nc\tretry"
        self.assertEqual(worker.catalogue_state(db, 'court'), ({'a'}, {'b'}))

    def test_interval_and_opt_out(self):
        self.assertTrue(worker.enabled({}))
        self.assertFalse(worker.enabled({'LIBRARY_SYNC_ENABLED': 'false'}))
        self.assertEqual(worker.interval({}), 12)
        for k, v in [('bad', 12), ('-1', 1), ('4', 4), ('999', 168)]:
            self.assertEqual(worker.interval({'LIBRARY_SYNC_HOURS': k}), v)

    def test_no_write_during_unavailable_or_unleased_run(self):
        db = Mock()
        db.execute.return_value = '0'
        self.assertIsNone(worker.sync(db, Mock(), 'court', 12))
        self.assertEqual(db.execute.call_count, 1)
        for failure, minutes in [(sources.Changes(failed=1), 120), (SystemExit(1), 30)]:
            db.reset_mock()
            db.execute.side_effect = ['1', '', '1']
            with patch.object(worker, 'collect', side_effect=[failure]), redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
                self.assertEqual(worker.sync(db, Mock(), 'court', 12), 'error')
            sql = db.execute.call_args.args[0]
            self.assertIn(f'INTERVAL {minutes} MINUTE', sql)
            self.assertIn(',last_success)', sql)
            self.assertIn('lease_token=NULL', sql)


if __name__ == '__main__':
    unittest.main()
