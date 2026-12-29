"""Generated files only. These tests never contact a public source."""
from struct import pack_into
import unittest
from unittest.mock import Mock

from library_sync import laws, legacy_doc, sources


def legacy(text='测试条例\r第一条　测试条文。\r第二条　其他条文。\r',
           headers='\x13PAGE\x14 2\x15\r第三条　这是页眉。\r', table='1Table'):
    """Small, synthetic CFBv3 document with two ordinary streams and a single Unicode piece."""
    raw = bytearray(19 * 512)
    raw[:8] = legacy_doc.SIGNATURE
    pack_into('<4H', raw, 26, 3, 0xfffe, 9, 6)
    pack_into('<4I', raw, 44, 1, 1, 0, 4096)
    pack_into('<I', raw, 76, 0)
    end, none = legacy_doc.END, legacy_doc.NONE
    chain = [0xfffffffd, end] + list(range(3, 10)) + [end] + list(range(11, 18)) + [end]
    pack_into('<18I', raw, 512, *chain)
    for n, name in enumerate(('Root Entry', 'WordDocument', table)):
        start = 1024 + n * 128
        label = (name + '\0').encode('utf-16-le')
        raw[start:start + len(label)] = label
        pack_into('<HBBIII', raw, start + 64, len(label), 2 if n else 5, 1,
                  none, 2 if n == 1 else none, none if n else 1)
        pack_into('<IQ', raw, start + 116, (end, 2, 10)[n], 4096 if n else 0)
    main, piece = 3 * 512, 11 * 512
    body = (text + headers + ('\r' if headers else '')).encode('utf-16-le')
    assert len(body) <= 2048
    pack_into('<HH', raw, main, 0xa5ec, 0xc1)
    pack_into('<H', raw, main + 10, 0x200 if table == '1Table' else 0)
    pack_into('<IIH', raw, main + 24, 2048, 2048 + len(body), 14)
    pack_into('<HI', raw, main + 62, 22, 4096)
    pack_into('<III', raw, main + 76, len(text.encode('utf-16-le')) // 2, 0, len(headers.encode('utf-16-le')) // 2)
    pack_into('<H', raw, main + 152, 93)
    pack_into('<II', raw, main + 418, 0, 21)
    raw[main + 2048:main + 2048 + len(body)] = body
    pack_into('<BIIIHIH', raw, piece, 2, 16, 0, len(body) // 2, 0, 2048, 0)
    return bytes(raw)


def small_table():
    raw = bytearray(legacy())
    raw.extend(b'\xff' * 512)
    pack_into('<II', raw, 60, 18, 1)
    pack_into('<I', raw, 512 + 18 * 4, legacy_doc.END)
    pack_into('<IQ', raw, 1024 + 116, 10, 4096)
    pack_into('<IQ', raw, 1280 + 116, 0, 2048)
    pack_into('<32I', raw, 19 * 512, *range(1, 32), legacy_doc.END)
    return raw


def hyperlink(target='https://example.org/1', label='测试'):
    prefix = '测试条例\r第一条　含𠀀和'
    instruction = ' HYPERLINK "' + target + '" '
    text = prefix + '\x13' + instruction + '\x14' + label + '\x15内容。\x0b第二条　其他。\r'
    raw = bytearray(legacy(text, headers=''))
    begin = len(prefix.encode('utf-16-le')) // 2
    sep = begin + len(instruction) + 1
    pack_into('<II', raw, 1536 + 282, 80, 22)
    pack_into('<IIII6B', raw, 5632 + 80, begin, sep, sep + len(label) + 1, len(text) + 1,
              19, 88, 148, 255, 149, 128)
    return raw


class DocumentTests(unittest.TestCase):
    entry = dict(bbbs='a' * 32, title='测试条例', gbrq='2026-01-02', sxrq='2026-04-01', flxz='行政法规',
                 sxx=3, zdjgName='示例机关')
    detail = dict(entry, ossFile=dict(ossWordPath='example.doc'))
    url = laws.DETAIL + entry['bbbs']
    link = dict(data=dict(url='https://flkoss.obs-bj2.cucloud.cn/fixture'))

    def test_uses_only_verified_unicode_fragments_in_document_order(self):
        text = '测试条例\r第一条　两段正文。\r第二条　另一段。\r'
        raw = bytearray(legacy(text, headers=''))
        main, piece, n = 1536, 5632, 10
        tail = text[n:].encode('utf-16-le')
        raw[main + 2560:main + 2560 + len(tail)] = tail
        pack_into('<I', raw, main + 28, 2560 + len(tail))
        pack_into('<I', raw, main + 422, 33)
        pack_into('<BIIIIHIHHIH', raw, piece, 2, 28, 0, n, len(text), 0x98, 2048, 0, 0x98, 2560, 0)
        self.assertEqual(legacy_doc.paragraphs(raw), text.splitlines())
        for at, value in ((piece + 9, 0), (piece + 13, len(text) - 1),
                          (piece + 27, 2050), (piece + 27, 0x40000a00), (main + 28, 2562)):
            with self.subTest(at=at, value=value), self.assertRaises(ValueError):
                broken = raw[:]
                pack_into('<I', broken, at, value)
                legacy_doc.paragraphs(broken)

    def test_only_exact_inert_empty_placeholders_are_ignored(self):
        safe = hyperlink('javascript:void(0);', label='')
        self.assertEqual(legacy_doc.paragraphs(safe)[1], '第一条　含𠀀和内容。')
        for target, label in [('javascript:void(0);', '隐藏内容'), ('javascript:void(1);', ''),
                              ('https://example.org', '')]:
            with self.subTest(target=target), self.assertRaises(ValueError):
                legacy_doc.paragraphs(hyperlink(target, label))

    def test_final_layout_anchors_and_empty_text_boxes_cannot_hide_body_text(self):
        text = '测试条例\r第一条　保留正文。\r'
        raw = bytearray(legacy(text + '\x08\r', headers='\r' * 6))
        pack_into('<I', raw, 1536 + 84, 0)
        pack_into('<I', raw, 1536 + 100, 6)
        self.assertEqual(legacy_doc.paragraphs(raw), text.splitlines())
        pack_into('<H', raw, 1536 + 2048 + (len(text) + 2) * 2, ord('字'))
        with self.assertRaises(ValueError):
            legacy_doc.paragraphs(raw)
        with self.assertRaises(ValueError):
            legacy_doc.paragraphs(legacy(text.replace('保留', '保\x08留')))

    def test_extract_only_the_main_story_for_both_table_streams(self):
        for table in ('0Table', '1Table'):
            row = laws.parse_document(self.entry, self.detail, legacy(table=table))
            self.assertEqual(row['articles'], [['第一条', '测试条文。'], ['第二条', '其他条文。']])
            self.assertNotIn('PAGE', str(row))
        self.assertEqual(legacy_doc.paragraphs(legacy('测试条例\r第一条　含𠀀。\r', headers='')),
                         ['测试条例', '第一条　含𠀀。'])

    def test_header_boxes_are_not_body_text_and_main_boxes_are_rejected(self):
        raw = bytearray(legacy(headers='\x08\r附加页码\r'))
        pack_into('<I', raw, 1536 + 84, 2)
        pack_into('<I', raw, 1536 + 104, 5)
        self.assertNotIn('页码', str(legacy_doc.paragraphs(raw)))
        pack_into('<II', raw, 1536 + 100, 5, 0)
        with self.assertRaises(ValueError):
            legacy_doc.paragraphs(raw)

    def test_mini_table_sectors_are_bounded_and_disjoint(self):
        self.assertEqual(legacy_doc.paragraphs(small_table()), legacy_doc.paragraphs(legacy()))
        for offset, value in ((60, 1), (64, 0), (64, 2), (1024 + 116, 2), (1024 + 120, 2047),
                              (1280 + 116, 64), (19 * 512, 0), (19 * 512, legacy_doc.END),
                              (19 * 512 + 31 * 4, 5)):
            raw = small_table()
            pack_into('<I', raw, offset, value)
            with self.subTest(offset=offset), self.assertRaises(legacy_doc.UnsupportedDocument):
                legacy_doc.paragraphs(raw)

    def test_keep_displayed_link_text_only_when_field_locations_and_types_match(self):
        self.assertEqual(legacy_doc.paragraphs(hyperlink()), ['测试条例', '第一条　含𠀀和测试内容。', '第二条　其他。'])
        for at in (1536 + 282, 1536 + 286, 5632 + 80, 5632 + 84, 5632 + 88,
                   5632 + 92, 5632 + 97, 5632 + 98, 5632 + 100):
            raw = hyperlink()
            raw[at] ^= 1
            with self.subTest(offset=at), self.assertRaises(ValueError):
                legacy_doc.paragraphs(raw)
        for raw in (hyperlink('file:///local'), hyperlink('javascript:noop'), hyperlink(label=''),
                    hyperlink(label='x\x13x'), hyperlink(label='x\ry')):
            with self.assertRaises(ValueError):
                legacy_doc.paragraphs(raw)
        self.assertEqual(legacy_doc.paragraphs(legacy('条例\r第一条　正文。\x0c第二条　其他。\r'))[-1], '第二条　其他。')

    def test_auto_numbered_heading_needs_its_own_table_of_contents(self):
        toc = '目 录\r第一章 总则\r第二章 规划和建设\r'
        text = '第一条　总的规定。\r规划和建设\r第二条　办理要求。\r'
        row = laws.parse_document(self.entry, self.detail, legacy('测试条例\r' + toc + text))
        self.assertEqual(row['articles'], [['第一条', '总的规定。'], ['第二条', '办理要求。']])
        for body in (text, toc + text.replace('总的规定。', '不完整'),
                     toc + text.replace('办理要求。', '缺失结尾')):
            with self.assertRaises(laws.ReviewError) as err:
                laws.parse_document(self.entry, self.detail, legacy('测试条例\r' + body))
            self.assertEqual(err.exception.reason, 'ARTICLES')
        row = laws.parse_document(self.entry, self.detail,
                                  legacy('测试条例\r' + toc + '第一条　规划和建设\r按本条例办理。\r'))
        self.assertEqual(row['articles'][0][1], '规划和建设\n按本条例办理。')

    def test_spaced_final_heading_does_not_end_the_document(self):
        lines = ['第一条　正文。', '附  则', '第二条　实施日期。', '附件一', '不属于正文。']
        for old in (False, True):
            self.assertEqual(laws.split_articles(lines, legacy=old)[-1], ['第二条', '实施日期。'])
        for more in (['第二条缺少分隔。'], ['附表一', '第二条　无法判断。']):
            with self.assertRaises(laws.ReviewError):
                laws.split_articles(lines[:1] + more, legacy=True)

    def test_rejects_bad_chains_and_stream_sizes(self):
        for at, value in [(44, 110), (48, 1000), (76, 77), (512, 2), (516, 1), (520, 2),
                          (512 + 10 * 4, 3), (1024 + 76, 0), (1152 + 72, 1), (1152 + 120, 100)]:
            raw = bytearray(legacy())
            pack_into('<I', raw, at, value)
            with self.subTest(offset=at), self.assertRaises(ValueError):
                legacy_doc.paragraphs(raw)
        for size in (8, 1600, 2047, 2176, 8704, 9727):
            with self.assertRaises(ValueError):
                legacy_doc.paragraphs(legacy()[:size])

    def test_rejects_encryption_inconsistent_counts_objects_fields_and_compressed_pieces(self):
        main, piece = 1536, 5632
        for at, value in [(main + 10, 0x300), (main + 10, 0x8200), (main + 10, 0x201),
                          (main + 76, 40), (main + 80, 1), (main + 418, 4090),
                          (main + 422, 33), (piece + 15, 0x40000400), (piece + 9, 200)]:
            raw = bytearray(legacy())
            pack_into('<I', raw, at, value)
            with self.subTest(offset=at), self.assertRaises(ValueError):
                legacy_doc.paragraphs(raw)
        for c in ('\x07', '\x13', '\ufffc', '\ufffd', '\x00'):
            with self.assertRaises(ValueError):
                legacy_doc.paragraphs(legacy('测试条例\r第一条　正文' + c + '。\r'))

    def test_metadata_title_and_article_errors_keep_distinct_reasons(self):
        for reason, detail, data in (
                ('TITLE', self.detail, legacy('无关条例\r第一条　正文。\r')),
                ('METADATA', dict(self.detail, sxrq='2026-02-03'), legacy()),
                ('ARTICLES', self.detail, legacy('测试条例\r第一条　正文。\r第三条　缺号。\r')),
                ('ARTICLES', self.detail, legacy('测试条例\r' + '没有编号的段落。' * 20 + '\r'))):
            with self.subTest(reason=reason), self.assertRaises(laws.ReviewError) as err:
                laws.parse_document(self.entry, detail, data)
            self.assertEqual(err.exception.reason, reason)

    def replay(self, raw=legacy(), row=entry):
        client = Mock()
        client.api.side_effect = [{'data': self.detail}, {'rows': [row], 'total': 1}, self.link]
        client.read.return_value = raw
        changes = sources.Changes(resume_page=33)
        sources.recheck_reviews(client, 'national', [(self.url, self.entry['title'])], changes)
        self.assertEqual(changes.resume_page, 33)
        return client, changes

    def test_replay_requires_fresh_catalogue_and_preserves_scan_position(self):
        client, changes = self.replay()
        self.assertEqual(changes.items[self.url]['state'], 'ok')
        self.assertEqual(len(changes.laws[0]['articles']), 2)
        self.assertEqual(client.api.call_args_list[1].args[1]['gbrq'], ['2026-01-02', '2026-01-02'])
        for row, reason in [(dict(self.entry, bbbs='1' * 32), 'CATALOG'),
                            (dict(self.entry, title='无关'), 'METADATA'),
                            (dict(self.entry, zdjgName='其他'), 'METADATA')]:
            _, rejected = self.replay(row=row)
            self.assertFalse(rejected.laws)
            self.assertEqual(rejected.items[self.url]['review_reason'], reason)

    def test_only_predefined_formats_have_a_final_verdict(self):
        for data, reason in [(b'%PDF-1.0', 'PDF'), (br'{\rtf1 abc}', 'RTF'),
                             (legacy_doc.SIGNATURE, 'DOC'), (b'PK', 'PAGE')]:
            _, changes = self.replay(data)
            self.assertEqual(changes.items[self.url]['review_reason'], reason)
            self.assertFalse(changes.failed or changes.laws)
        _, retry = self.replay(b'<html>error</html>')
        self.assertEqual(retry.failed, 1)
        self.assertFalse(retry.items or retry.laws)

    def test_invalid_or_already_handled_urls_never_trigger_downloads(self):
        client = Mock()
        changes = sources.Changes()
        changes.mark('national', self.url, '测试条例')
        for url in [self.url, self.url + '#other', self.url + '?id=2', 'http://example.invalid', 'b' * 32]:
            sources.recheck_reviews(client, 'national', [(url, '测试条例')], changes)
        sources.recheck_reviews(client, 'spp', [(laws.DETAIL + 'b' * 32, '测试条例')], changes)
        client.api.assert_not_called()
        client.read.assert_not_called()

    def test_retry_keeps_requests_on_temporary_failure(self):
        client, changes = Mock(), sources.Changes()
        client.api.side_effect = sources.Unavailable('network')
        sources.recheck_reviews(client, 'national', [(self.url, '测试条例')], changes)
        self.assertEqual(changes.failed, 1)
        self.assertFalse(changes.items)


if __name__ == '__main__':
    unittest.main()
