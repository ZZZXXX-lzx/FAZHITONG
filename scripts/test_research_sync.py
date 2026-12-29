"""Deterministic parser, retry and schedule tests. Never call a publisher or a database."""
import io
import unittest
import zipfile
from contextlib import redirect_stdout, redirect_stderr
from unittest.mock import Mock, patch
from xml.sax.saxutils import escape

import research_sync as worker
from library_sync import cases, laws, links, sources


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

    def test_wrapped_titles_and_docket_lines_never_cross_cases(self):
        raw = body('目录', '1.甲方申请某市中级人民法院赔偿案', '2.乙方申请某县人民法院赔偿案',
                   '甲方申请某市', '中级人民法院赔偿案', '【入选理由】', '本案的入选理由。', *sample('甲')[1:],
                   '乙方申请某县', '人民法院赔偿案', '一审：测试法院一号', *sample('乙')[1:])
        rows = cases.parse_batch(raw, self.url, '典型案例', '2026-01-01', 'court')
        self.assertEqual(len(rows), 2)
        self.assertTrue(rows[0]['abstract'].startswith('甲方申请某市中级人民法院赔偿案\n'))
        self.assertNotIn('乙方', rows[0]['full_text'])
        self.assertTrue(rows[1]['abstract'].startswith('乙方申请某县人民法院赔偿案\n'))
        self.assertIn('一审：测试法院一号', rows[1]['full_text'])

    def test_grouped_summaries_are_attributed_and_kept_separate(self):
        raw = body('一、第一组', '【法律要旨】测试甲组的要旨。', '案例一：甲方测试案。' + sample('甲')[2] * 3,
                   '案例二：乙方测试案', sample('乙')[2] * 3, '二、第二组', '【法律要旨】测试其他要旨。',
                   '案例三：丙方测试案', sample('丙')[2] * 3)
        rows = cases.parse_batch(raw, 'https://www.spp.gov.cn/', '典型案例', '2026-01-01', 'spp')
        self.assertEqual(len(rows), 3)
        self.assertIn('本组法律要旨', rows[0]['focus_points'])
        self.assertEqual(rows[0]['focus_points'], rows[1]['focus_points'])
        self.assertNotIn('甲组', rows[2]['focus_points'])
        self.assertNotIn('第二组', rows[1]['full_text'])
        self.assertFalse(rows[0]['judgment_result'])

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

    def test_numbered_spp_guidance_in_general_listing_keeps_its_own_category(self):
        title = '最高人民检察院第六十四批指导性案例'
        url = 'https://www.spp.gov.cn/xwfbh/wsfbt/202611/t20261121_741566.shtml'
        self.assertEqual(cases.batch_feed('spp', '  ' + title), 'procuratorial')
        self.assertEqual(cases.batch_feed('spp', title + '答记者问'), 'spp')
        self.assertEqual(cases.batch_feed('spp', '最高人民检察院第六批典型案例'), 'spp')
        self.assertEqual(cases.batch_feed('court', title), 'court')
        client = Mock()
        client.text.return_value = body('检例第262号', '测试文章')
        updates = sources.Changes()
        row = dict(source=url + '#procuratorial-' + 'a' * 32, abstract='索引案例\n测试正文')
        with patch.object(sources, 'headlines', return_value=[(url, title, '2026-11-21')]), \
                patch.object(cases, 'parse_batch', return_value=[row]) as parse:
            sources.collect_pages(client, 'spp', set(), updates, {})
        self.assertEqual(parse.call_args.args[-1], 'procuratorial')
        self.assertEqual(updates.items[url]['feed'], 'procuratorial')

    def test_official_batch_dates_respect_source_path_and_exclusions(self):
        published = '2026-01-01'
        ref = cases.reference('court', self.url, '典型案例', published)
        self.assertEqual(ref, dict(feed='court', source_url=self.url, title='典型案例', published_on=published))
        guide = cases.COURT + '/shenpan/xiangqing/1.html'
        self.assertIsNotNone(cases.reference('guidance', guide, '指导性案例290号', published))
        for n in cases.EXCLUDED_GUIDANCE:
            self.assertIsNone(cases.reference('guidance', guide, '指导案例%d号' % n, published))
        for feed, url, title, day in (
            ('court', guide, '典型案例', published), ('court', self.url, '第十批指导性案例', published),
            ('court', self.url + '?k=1', '典型案例', published), ('spp', self.url, '典型案例', published),
            ('court', self.url, '典型案例', '2026-02-29'), ('court', self.url, '典型案例', '20260101'),
            ('court', self.url, '典型案例', None), ('court', self.url, '错\ufffd', published),
            ('court', self.url.replace('.cn/', '.cn.invalid/'), '典型案例', published),
        ):
            self.assertIsNone(cases.reference(feed, url, title, day))

    def test_known_publication_can_gain_date_without_refetching_the_body(self):
        client = Mock()
        client.text.return_value = listing(1)
        change = sources.collect(client, 'court', {self.url}, {})
        self.assertEqual(change.references[self.url]['published_on'], '2026-01-01')
        self.assertFalse(change.items or change.cases or change.failed)
        client.text.assert_called_once()
        client.text.side_effect = [listing(1), body('不能明确拆分为独立案件')]
        change = sources.collect(client, 'court', set(), {})
        self.assertEqual(change.items[self.url]['review_reason'], 'CASE_SPLIT')
        self.assertFalse(change.cases)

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

    def test_known_page_does_not_hide_older_missing_case(self):
        client = Mock()
        tail = '<a href="/zixun/gengduo/104_2.html">尾页</a>'
        client.text.side_effect = [listing(1, 2, 3) + tail, listing(4), body(*sample('旧'))]
        seen = {cases.COURT + f'/zixun/xiangqing/{n}.html' for n in range(1, 4)}
        result = sources.collect(client, 'court', seen, {})
        self.assertEqual(len(result.cases), 1)
        self.assertEqual(result.resume_page, 1)
        self.assertFalse(result.failed)

    def test_resume_revisits_front_and_boundary(self):
        client = Mock()
        tail = '<a href="/zixun/gengduo/104_10.html">尾页</a>'
        client.text.side_effect = [listing(1) + tail, listing(1), sources.Unavailable()]
        result = sources.collect(client, 'court', {self.url}, {}, resume_page=6)
        self.assertEqual(result.failed, 1)
        self.assertEqual(result.resume_page, 6)
        self.assertEqual([c.args[0] for c in client.text.call_args_list],
                         [sources.page_url('court', n) for n in (1, 5, 6)])
        self.assertEqual(sources.last_page('spp', "createPageHTML('page_div',13, 1,'index','shtml',371)"), 13)
        self.assertIsNone(sources.last_page('spp', "createPageHTML('page_div',0, 1)"))

    def test_mediation_preserves_publisher_wording(self):
        raw = body('指导性案例290号', '关键词', '测试', '调解指引', '测试指引', '基本案情', '测试案情',
                   '调解经过', '测试经过', '调解结果', '测试结果', '相关法条', '测试条文')
        row, = cases.parse_guidance(raw, self.url, '指导性案例290号', '2026-01-01')
        self.assertIn('调解指引', row['full_text'])
        self.assertEqual('测试结果', row['judgment_result'])
        self.assertEqual('测试指引', row['focus_points'])
        self.assertFalse(cases.parse_guidance(raw.replace('调解经过', ''), self.url, '指导性案例290号', '2026-01-01'))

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


    def test_numbered_prose_requires_matching_directory(self):
        parts = ['目录', '1、甲监督案', '2、乙监督案']
        for n, name in [('一','甲'), ('二','乙')]:
            parts.extend(['案例'+n, name+'监督案', name+'事实。'*42, name+'处理经过。'*20])
        def parse():
            return cases.parse_batch(body(*parts), 'https://www.spp.gov.cn/spp/test', '监督典型案例', '2026-01-01', 'spp')
        self.assertEqual(len(parse()), 2)
        self.assertNotIn('乙', parse()[0]['full_text'])
        parts[1] = '1、其他案件'
        self.assertEqual(len(parse()), 1)

    def test_homepage_does_not_block_following_cases(self):
        client = Mock()
        client.text.side_effect = ['<title>中华人民共和国最高人民检察院 </title>', body(*sample('甲'))]
        urls = [f'https://www.spp.gov.cn/spp/202602/t20260202_{i}.shtml' for i in [1,2]]
        with patch.object(sources, 'headlines', return_value=[(u,'典型案例','2026-02-02') for u in urls]):
            result = sources.collect(client, 'spp', set(), {})
        self.assertEqual([result.items[u]['state'] for u in urls], ['review','ok'])
        self.assertEqual(result.items[urls[0]]['review_reason'], 'REDIRECT')
        self.assertEqual(len(result.cases), 1)

class DirectorySources(unittest.TestCase):
    def test_links_only_and_strict_paths(self):
        client = Mock()
        client.text.return_value = ('<a href="/article/13.html"><div class="date">2026-02-06</div>'
                                    '<div class="title">测试&amp;标题</div></a>')
        data = sources.collect(client, 'jiangsu', set(), {})
        url = 'https://www.jsfy.gov.cn/article/13.html'
        self.assertEqual(data.items[url]['published_on'], '2026-02-06')
        self.assertEqual(data.items[url]['title'], '测试&标题')
        self.assertEqual(data.items[url]['state'], 'listed')
        self.assertFalse(data.cases or data.laws or data.failed)
        self.assertEqual(client.text.call_count, 1)
        self.assertFalse(sources.collect(client, 'jiangsu', {url}, {}).items)
        for bad in (url + '?target=other', url.replace('.cn/', '.cn.evil/'), url.replace('https:', 'http:')):
            with self.assertRaises(ValueError):
                links.validate('jiangsu', bad, '测试', '2026-02-06')
        with self.assertRaises(ValueError):
            links.validate('jiangsu', url, '测试', '2026-02-30')

    def test_partial_directory_prefix_does_not_hide_the_next_page(self):
        def link(i):
            return (f'<a href="/article/{i}.html"><div class="date">2026-02-10</div>'
                    f'<div class="title">标题{i}</div></a>')
        client = Mock()
        client.text.side_effect = [''.join(link(i) for i in range(1, 11)), link(11)]
        known = {f'https://www.jsfy.gov.cn/article/{i}.html' for i in range(1, 5)}
        data = sources.collect(client, 'jiangsu', known, {})
        self.assertEqual((data.failed, data.more, len(data.items)), (0, False, 7))
        self.assertIn('https://www.jsfy.gov.cn/article/11.html', data.items)

    def test_resume_long_directory_across_page_limit_and_interruption(self):
        def page(n):
            return ''.join(f'<a href="/article/{i}.html"><div class="date">2026-02-10</div>'
                           f'<div class="title">标题{i}</div></a>' for i in range(10*n, 10*n+10))
        client = Mock()
        client.text.side_effect = [page(i) for i in range(1, 5)]
        first = sources.collect(client, 'jiangsu', set(), {})
        self.assertEqual((first.more, first.resume_page, len(first.items)), (True, 5, 40))
        client.text.side_effect = [page(4), page(5), sources.Unavailable()]
        second = sources.collect(client, 'jiangsu', set(first.items), {}, resume_page=first.resume_page)
        self.assertEqual((second.failed, second.resume_page, len(second.items)), (1, 6, 10))
        client.text.side_effect = [page(5), page(6), page(7)]
        known = set(first.items) | set(second.items) | {f'https://www.jsfy.gov.cn/article/{i}.html' for i in range(70,80)}
        last = sources.collect(client, 'jiangsu', known, {}, resume_page=second.resume_page)
        self.assertEqual((last.more, last.resume_page, len(last.items)), (False, 1, 10))

    def test_ipc_small_pages_and_retry(self):
        client = Mock()
        def row(n):
            return (f'<a title="示例案件" target="_blank" href="/zh-cn/news/view-{n}.html">题名</a>'
                    '</span><span class="right">2026-02-06</span>')
        client.text.side_effect = [''.join(row(i) for i in range(5)), row(5)]
        data = sources.collect(client, 'ipc', set(), {})
        self.assertEqual((len(data.items), len(data.cases), data.failed), (6, 0, 0))
        self.assertTrue(client.text.call_args.args[0].endswith('?page=2'))
        client.text.side_effect = ['目录异常']
        self.assertEqual(sources.collect(client, 'ipc', set(), {}).failed, 1)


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

    def test_legacy_documents_do_not_block_the_next_release(self):
        client = Mock()
        next_entry = dict(self.entry, bbbs='b' * 32)
        link = dict(data=dict(url='https://flkoss.obs-bj2.cucloud.cn/a.docx'))
        client.api.side_effect = [dict(total=2, rows=[self.entry, next_entry]), dict(data=self.detail),
                                  link, dict(data=dict(self.detail, **next_entry)), link]
        client.read.side_effect = [b'\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1', document('测试条例', '第一条 正文内容。')]
        result = sources.collect(client, 'local', set(), {})
        self.assertEqual([v['state'] for v in result.items.values()], ['review', 'ok'])
        self.assertEqual((len(result.laws), result.failed), (1, 0))

    def test_rtf_word_downloads_go_to_review_without_blocking_docx(self):
        client = Mock()
        rows = [dict(self.entry, bbbs=c * 32) for c in 'abc']
        link = dict(data=dict(url='https://flkoss.obs-bj2.cucloud.cn/a.doc'))
        client.api.side_effect = [dict(total=len(rows), rows=rows)] + [
            response for row in rows for response in (dict(data=dict(self.detail, **row)), link)]
        client.read.side_effect = [br'{\rtf1 \ansi example}', br'{\rtf1\adeflang2052 example}',
                                   document('测试条例', '第一条 完整正文。')]
        result = sources.collect(client, 'local', set(), {}, pending={self.url})
        self.assertEqual([v['state'] for v in result.items.values()], ['review', 'review', 'ok'])
        self.assertEqual([r['source_url'] for r in result.laws], [laws.DETAIL + rows[-1]['bbbs']])
        self.assertEqual(result.failed, 0)

    def test_unrecognized_download_keeps_cursor_and_does_not_publish(self):
        client = Mock()
        client.api.side_effect = [dict(total=9000, rows=[self.entry]), dict(data=self.detail),
                                  dict(data=dict(url='https://flkoss.obs-bj2.cucloud.cn/a.doc'))]
        client.read.return_value = b'<html>Service unavailable</html>'
        result = sources.collect(client, 'local', set(), {}, resume_page=67)
        self.assertEqual((result.failed, result.resume_page), (1, 67))
        self.assertFalse(result.items or result.laws)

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

    def test_local_scan_crosses_known_pages_and_checks_newest_first(self):
        client = Mock()
        def page(i):
            return dict(total=1000, rows=[dict(self.entry, bbbs=f'{i:032x}')])
        changes = sources.Changes(resume_page=6)
        client.api.side_effect = list(map(page, [1, 2, 5, 6, 7]))
        known = {laws.DETAIL + f'{i:032x}' for i in (5, 6)}
        rows = list(sources.catalog_rows(client, 'local', known, changes=changes))
        self.assertEqual([int(r['bbbs'], 16) for r, _ in rows], [1, 2, 7])
        self.assertEqual([c.args[1]['pageNum'] for c in client.api.call_args_list], [1, 2, 5, 6, 7])
        self.assertEqual(changes.resume_page, 8)
        client.api.side_effect = [dict(total=101, rows=page(1)['rows']), dict(total=101, rows=page(2)['rows'])]
        list(sources.catalog_rows(client, 'local', known, changes=changes))
        self.assertEqual(changes.resume_page, 1)

    def test_tied_pages_recover_lost_edition_once_using_same_day(self):
        same = dict(self.entry, bbbs='b'*32)
        lost = dict(self.entry, bbbs='c'*32)
        client = Mock()
        client.api.side_effect = [dict(total=102, rows=[self.entry]), dict(total=102, rows=[self.entry, same]),
                                  dict(total=3, rows=[same, lost, self.entry])]
        changes = sources.Changes()
        result = list(sources.catalog_rows(client, 'local', {self.url}, changes=changes))
        self.assertEqual([record for record, url in result], [same, lost])
        self.assertEqual(client.api.call_count, 3)
        self.assertEqual(client.api.call_args.args[1]['gbrq'], [self.entry['gbrq']]*2)
        self.assertEqual(changes.resume_page, 1)

    def test_recovery_is_bounded_and_never_mixes_other_dates(self):
        client = Mock()
        page = dict(total=900, rows=[self.entry])
        client.api.return_value = page
        changes = sources.Changes(resume_page=74)
        list(sources.catalog_rows(client, 'local', {self.url}, changes=changes))
        extra = [c.args[1] for c in client.api.call_args_list if c.args[1]['gbrq']]
        self.assertEqual([row['pageNum'] for row in extra], [1, 2])
        client.api.side_effect = [page, page, dict(total=1, rows=[dict(self.entry, gbrq='2026-02-01')])]
        changes = sources.collect(client, 'local', {self.url}, {}, resume_page=7)
        self.assertEqual((changes.resume_page, changes.failed, changes.laws), (7, 1, []))
        self.assertFalse(changes.items)

    def test_local_known_prefix_does_not_hide_older_laws(self):
        rows = [dict(self.entry, bbbs=f'{i:032x}') for i in range(101)]
        client = Mock()
        client.api.side_effect = [dict(total=101, rows=rows[:100]), dict(total=101, rows=rows[100:])]
        known = {laws.DETAIL + r['bbbs'] for r in rows[:100]}
        self.assertEqual([r for r, _ in sources.catalog_rows(client, 'local', known)], rows[100:])

    def test_national_checks_past_known_prefix_and_resets_cursor(self):
        rows = [dict(self.entry, bbbs=f'{i:032x}') for i in range(501)]
        client = Mock()
        client.api.side_effect = lambda _, q: dict(total=501, rows=rows[(q['pageNum']-1)*100:q['pageNum']*100])
        known = {laws.DETAIL + row['bbbs'] for row in rows[:-1]}
        changes = sources.Changes()
        self.assertEqual(list(sources.catalog_rows(client, 'national', known, changes=changes)), [])
        self.assertEqual(changes.resume_page, 5)
        found = list(sources.catalog_rows(client, 'national', known, changes=changes))
        self.assertEqual([row for row, _ in found], rows[-1:])
        self.assertEqual(changes.resume_page, 1)

    def test_law_list_resume_and_pending_marker(self):
        rows = [dict(self.entry, bbbs=f'{i:032x}') for i in range(101)]
        urls = [laws.DETAIL + r['bbbs'] for r in rows]
        client = Mock()
        client.api.side_effect = [dict(total=101, rows=rows[:100]), dict(total=101, rows=[rows[100]])]
        data = list(sources.catalog_rows(client, 'national', set(urls[:100]), {urls[-1]}))
        self.assertEqual(data, [(rows[-1], urls[-1])])
        client.api.side_effect = [dict(total=101, rows=rows[:100]), dict(total=101, rows=[rows[100]])]
        remaining = list(sources.catalog_rows(client, 'national', set(urls[:97])))
        self.assertEqual([url for _, url in remaining], urls[97:])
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
        for invalid in ('', '2020.02.30'):
            with self.assertRaises(laws.ReviewError) as err:
                laws.parse_treaty(page.replace('2020.11.01', invalid), '', '测试协定', '')
            self.assertEqual(err.exception.reason, 'METADATA')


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

    def test_page_advances_only_after_publish_succeeds(self):
        for publish, status in [(SystemExit(1), 'error'), ((4, 0), 'success')]:
            db = Mock()
            db.execute.side_effect = ['1', '5', '', '1']
            changes = sources.Changes(resume_page=8, more=True)
            with patch.object(worker, 'collect', return_value=changes) as collect, \
                    patch.object(worker, 'publish', side_effect=[publish]), \
                    redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
                self.assertEqual(worker.sync(db, Mock(), 'jiangsu', 12), status)
            self.assertEqual(collect.call_args.args[-1], 5)
            sql = db.execute.call_args.args[0]
            if status == 'success':
                self.assertIn('resume_page=8,', sql)
                self.assertIn('INTERVAL 60 MINUTE', sql)
            else:
                self.assertNotIn('resume_page=', sql)

    def test_no_write_during_unavailable_or_unleased_run(self):
        db = Mock()
        db.execute.return_value = '0'
        self.assertIsNone(worker.sync(db, Mock(), 'court', 12))
        self.assertEqual(db.execute.call_count, 1)
        for failure, minutes in [(sources.Changes(failed=1), 120), (SystemExit(1), 30)]:
            db.reset_mock()
            db.execute.side_effect = ['1', '1', '', '1']
            with patch.object(worker, 'collect', side_effect=[failure]), redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
                self.assertEqual(worker.sync(db, Mock(), 'court', 12), 'error')
            sql = db.execute.call_args.args[0]
            self.assertIn(f'INTERVAL {minutes} MINUTE', sql)
            self.assertIn(',last_success)', sql)
            self.assertIn('lease_token=NULL', sql)


class NumberedBulletins(unittest.TestCase):
    def test_preserves_original_paragraph_boundaries(self):
        paragraphs = ['案例一：甲监督测试案', '第一案的事实材料仅用于测试解析。'*8, '这是第一案的最后一段，不应进入第二案。',
                      '案例二：乙监督测试案', '第二案的事实材料仅用于测试解析。'*8, '这是第二案的最后一段，不应进入第一案。']
        rows = cases.parse_batch(body(*paragraphs), 'https://www.spp.gov.cn/test', '典型案例', '2026-01-01', 'spp')
        self.assertEqual(len(rows), 2)
        self.assertTrue(rows[0]['focus_points'].endswith(paragraphs[2]))
        self.assertNotIn(paragraphs[4], rows[0]['full_text'])
        self.assertEqual(list(cases.numbered_prose(paragraphs + paragraphs)), [])
        self.assertEqual(len(list(cases.numbered_prose(paragraphs[:-1]))), 1)


if __name__ == '__main__':
    unittest.main()
