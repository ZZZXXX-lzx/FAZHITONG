"""Unit tests for v1.2.3 law and case parser improvements. No network or DB needed."""
import io
import unittest
import zipfile
from unittest.mock import patch

from library_sync import cases, laws


class LawParserV123Tests(unittest.TestCase):
    def test_title_matching_for_announcements_and_dated_constitutions(self):
        self.assertTrue(laws._title_matches(
            '最高人民法院、最高人民检察院关于执行《中华人民共和国刑法》确定罪名的补充规定（六）',
            ['中华人民共和国最高人民法院', '公告',
             '最高人民法院、最高人民检察院《关于执行〈中华人民共和国刑法〉确定罪名的补充规定（六）》'],
            '2015-10-30'))
        self.assertTrue(laws._title_matches(
            '中华人民共和国宪法（1982年）',
            ['中华人民共和国宪法', '（一九八二年十二月四日第五届全国人民代表大会第五次会议通过）'],
            '1982-12-04'))
        # Wrong enactment year must not match.
        self.assertFalse(laws._title_matches(
            '中华人民共和国宪法（1982年）',
            ['中华人民共和国宪法', '（2018年3月11日修正）'],
            '2018-03-11'))
        # Short or differing substantive title must not match.
        self.assertFalse(laws._title_matches('马鞍山优化营商环境条例', ['马鞍山市优化营商环境条例'], '2023-06-02'))

    def test_constitutional_amendment_keeps_quoted_articles_inside_article_52(self):
        lines = [
            '中华人民共和国宪法修正案',
            '（2018年3月11日第十三届全国人民代表大会第一次会议通过）',
        ] + [f'第{laws.cn(n)}条　修改内容{n}。' for n in range(32, 52)] + [
            '第五十二条　增加五条如下：',
            '第七节　监察委员会',
            '第一百二十三条　各级监察委员会是国家的监察机关。',
            '第一百二十四条　引用条文。',
            '第一百二十五条　引用条文。',
            '第一百二十六条　引用条文。',
            '第一百二十七条　监察机关依照法律规定独立行使监察权。',
        ]
        rec = laws.record('中华人民共和国宪法修正案（2018年）', '法律', '全国人民代表大会',
                          '2018-03-11', '', laws.DETAIL + '0' * 32, lines)
        self.assertEqual(len(rec['articles']), 21)
        self.assertEqual(rec['articles'][0][0], '第三十二条')
        self.assertEqual(rec['articles'][-1][0], '第五十二条')
        self.assertIn('第一百二十三条', rec['articles'][-1][1])

        for bad in (lines[:-1], lines + ['第五十三条　额外条文。']):
            with self.assertRaises(laws.ReviewError):
                laws.split_articles(bad, title=rec['title'], published='2018-03-11')

    def test_dated_captions_require_the_correct_edition(self):
        title = '中华人民共和国宪法修正案（2004年）'
        self.assertTrue(laws._title_matches(title, ['中华人民共和国宪法修正案', '二〇〇四年三月'], '2004-03-14'))
        self.assertFalse(laws._title_matches(title, [title], '2018-03-11'))
        self.assertFalse(laws._title_matches('示例法律规定（2004年）', ['示例法律规定', '2004年'], '2004-02-01'))

    def test_docx_explicit_chinese_counters_only(self):
        spec = '<w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>'
        ns = 'xmlns:w="' + laws.WORD[1:-1] + '"'
        doc = (f'<w:document {ns}><w:body><w:p>{spec}<w:r><w:t>甲段内容。</w:t></w:r></w:p>'
               f'<w:p>{spec}<w:r><w:t>乙段内容。</w:t></w:r></w:p></w:body></w:document>')
        rules = (f'<w:numbering {ns}><w:abstractNum w:abstractNumId="4"><w:lvl w:ilvl="0">'
                 '<w:start w:val="3"/><w:numFmt w:val="chineseCounting"/><w:lvlText w:val="第%1条"/>'
                 '</w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="4"/></w:num></w:numbering>')
        def read(numbering, body=doc):
            stream = io.BytesIO()
            with zipfile.ZipFile(stream, 'w') as archive:
                archive.writestr('word/document.xml', body)
                if numbering:
                    archive.writestr('word/numbering.xml', numbering)
            return laws.paragraphs(stream.getvalue())
        self.assertEqual(read(rules), ['第三条　甲段内容。', '第四条　乙段内容。'])
        self.assertEqual(read(rules.replace('第%1条', '（%1）')), ['（三）甲段内容。', '（四）乙段内容。'])
        for bad in ('', rules.replace('chineseCounting', 'decimal'), rules.replace('第%1条', '第%2条'),
                    rules.replace('</w:num>', '<w:lvlOverride/></w:num>'), '<!DOCTYPE a>' + rules):
            with self.assertRaises(ValueError):
                read(bad)
        with self.assertRaises(laws.ReviewError):
            read(rules, doc.replace('乙段内容', '第四条　乙段内容'))

    def test_expected_article_spacing_and_toc_glued_heading_fixes(self):
        lines = [
            '测试条例',
            '目　录',
            '第一章　总则',
            '第一节　审查方式',
            '第一条　总则规定。',
            '第二条未加空格的正文内容。',
            '第三　条空格在条字前面的正文。',
            '第四条　前一条结束。第五条 同行下一条内容。',
            '第一节　审查方式第六条紧跟节标题的正文。',
        ]
        arts = laws.split_articles(lines)
        self.assertEqual([a[0] for a in arts],
                         ['第一条', '第二条', '第三条', '第四条', '第五条', '第六条'])
        # Cross-reference starting with next article number must NOT split as a new article.
        cross_ref = ['第一条　总则规定。', '第二条规定的事项依照本条例执行。']
        self.assertEqual(len(laws.split_articles(cross_ref)), 1)

    def test_crime_supplement_keeps_non_sequential_text_intact(self):
        lines = [
            '最高人民法院、最高人民检察院',
            '关于执行《中华人民共和国刑法》确定罪名的补充规定（七）',
            '法释〔2021〕2号，本规定自2021年3月1日起施行。以下列出调整的刑法条文和对应罪名：',
            '第一百三十四条之一　危险作业罪。第二百七十七条第五款　袭警罪。第三百零三条第三款　组织参与国（境）外赌博罪。',
        ]
        rec = laws.record('最高人民法院、最高人民检察院关于执行《中华人民共和国刑法》确定罪名的补充规定（七）',
                          '司法解释', '最高人民法院', '2021-02-26', '2021-03-01',
                          laws.DETAIL + '1' * 32, lines, allow_text=True)
        self.assertEqual(rec['articles'], [])
        self.assertIn('危险作业罪', rec['content'])


class CaseParserV123Tests(unittest.TestCase):
    def test_strip_qa_tail_and_related_links(self):
        raw = [f'正文段落{i}。' for i in range(12)] + [
            '强化数字未检建设',
            '深入推动新时代未成年人检察工作高质量发展',
            '——最高人民检察院第九检察厅负责人就发布典型案例答记者问',
            '问：测试？',
            '答：测试。',
        ]
        trimmed = cases._strip_qa_tail(raw)
        self.assertEqual(len(trimmed), 12)
        linked = list(cases._lines('\n'.join([f'段落{i}。' for i in range(12)] + ['相关链接：', '某通知'])))
        self.assertEqual(len(linked), 12)

    def test_only_short_numbered_sentencing_entries_are_admitted(self):
        def batch(decision, feed='spp'):
            facts = '案情经核实。' * 14 + decision
            full = '1.某工程管理人员受贿案。\n' + facts
            self.assertTrue(115 <= len(full) < 130)
            item = ('某工程管理人员受贿案', full, {'基本案情': facts, '办理情况': decision})
            with patch.object(cases, '_parts', return_value=[item]), patch.object(cases, 'body_text', return_value='原文'):
                return cases.parse_batch('', 'https://www.spp.gov.cn/example', '典型案例', '2026-12-22', feed)
        decision = '法院以受贿罪判处某某有期徒刑五年。'
        self.assertEqual(batch(decision)[0]['judgment_result'], decision)
        self.assertEqual(batch(decision, 'court'), [])
        self.assertEqual(batch('检察机关继续审查后依法处理相关事项。'), [])

    def test_supervision_pairs_require_exact_count_and_never_claim_final_judgment(self):
        spec = '本期刊发2起检察机关加强侦查监督典型案例。'
        body = '检察院依法开展侦查监督工作。' * 11 + '经审查批准逮捕。目前案件正在进一步侦查中。'
        rows = [spec, '张某案', body, '李某案', body.replace('逮捕', '起诉')]
        parsed = cases._paired_supervision_parts(rows)
        self.assertEqual(len(parsed), 2)
        self.assertNotIn('裁判结果', parsed[0][2])
        self.assertIn('目前案件正在进一步侦查中。', parsed[0][2]['摘要'])
        self.assertEqual(cases._paired_supervision_parts(rows[:-1]), [])
        self.assertEqual(cases._paired_supervision_parts(rows + ['作者署名']), [])
        self.assertEqual(cases._paired_supervision_parts(rows[:3] + rows[1:3]), [])

    def test_standalone_numbered_judgments_must_have_facts_and_disposition(self):
        facts = '检察机关依法审查案件并核对相关材料。' * 6
        result = '经依法审理后，法院作出判决并宣告无罪。'
        lines = ['典型案例', '1. 甲某某测试案', facts, result, '2.乙某某测试案', facts, facts, result]
        parsed = cases._numbered_judgment_parts(lines)
        self.assertEqual([r[0] for r in parsed], ['甲某某测试案', '乙某某测试案'])
        self.assertEqual(parsed[1][2]['裁判结果'], result)
        self.assertEqual(parsed[1][2]['基本案情'], facts + '\n' + facts)
        self.assertEqual(cases._numbered_judgment_parts(lines[:-1]), [])
        self.assertEqual(cases._numbered_judgment_parts(lines[:4] + ['3.乙某某测试案'] + lines[5:]), [])

    def test_technical_applications_stay_with_cases_and_exclude_group_headings(self):
        facts = '检察机关依法核实案情后提起公诉。' * 6
        tech = '【技术应用】' + '采用电子卷宗远程办理案件。' * 5
        lines = ['选取2个典型案例予以发布。', '案例一：某院办理甲某案', '【案件情况】', facts, tech,
                 '二、远程协作', '【技术要领】共享材料。', '案例二：某院办理乙某案', '【案件情况】', facts, tech]
        parts = cases._technical_case_parts(lines)
        self.assertEqual(len(parts), 2)
        self.assertEqual(parts[0][2]['摘要'], tech)
        self.assertNotIn('技术要领', parts[0][1])
        self.assertEqual(cases._technical_case_parts(lines[:-1]), [])
        self.assertEqual(cases._technical_case_parts(lines + ['答记者问。']), [])

    def test_significance_and_inline_and_paired_splitters(self):
        sig_lines = [
            '【法律要旨】',
            '共同的要旨说明。',
            '案例一：甲某污染环境案',
            '甲某于2020年非法倾倒危险废物五十吨，被依法追究刑事责任。',
            '【典型意义】',
            '体现了生态保护与协同治理。',
            '案例二：乙某污染环境案',
            '乙某排放有毒物质严重污染水源，法院依法判决其承担刑责并赔偿。',
            '【典型意义】',
            '强化全链条打击。',
        ]
        parsed_sig = list(cases._significance_parts(sig_lines))
        self.assertEqual(len(parsed_sig), 2)
        self.assertIn('本组法律要旨', parsed_sig[0][2]['法律要旨'])

        paired_lines = [
            '目 录',
            '1. 测试著作权保全案',
            '2. 测试专利权保全案',
            '一、测试著作权保全案',
            '一审法院认为申请人权属清晰，不及时制止将造成难以弥补的损害，遂依法裁定采取诉前行为保全措施。' * 2,
            '二、测试专利权保全案',
            '二审法院认为专利稳定性相对较高，最终依法驳回申请人主张并裁定维持原判，明确了申请错误认定标准。' * 2,
        ]
        paired = cases._directory_paired_parts(paired_lines)
        self.assertEqual([p[0] for p in paired], ['测试著作权保全案', '测试专利权保全案'])

        inline_lines = [
            '一、裁判结果监督案例',
            '1.甲某借款纠纷抗诉案。某法院在审理中认定事实错误，检察机关经审查后依法提出抗诉，法院再审改判纠正了原判错误。' * 2,
            '2.乙某租赁纠纷抗诉案。某公司伪造证据提起虚假诉讼，检察机关调查核实后发出检察建议并监督法院依法撤销调解书。' * 2,
            '二、虚假仲裁监督案例',
            '丙某劳动争议虚假仲裁案。当事人虚构劳动关系申请仲裁，检察机关介入监督后法院裁定不予执行并移送相关线索。' * 2,
        ]
        inlined = cases._inline_case_parts(inline_lines)
        self.assertEqual(len(inlined), 3)


if __name__ == '__main__':
    unittest.main()
