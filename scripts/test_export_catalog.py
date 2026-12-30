"""Public archive checks. Do not read configuration, log in or connect to a database."""
from base64 import b64decode
import gzip
import json
from pathlib import Path
import re
import tempfile
import unittest
from unittest.mock import patch

import export_catalog as reader


class OfflineReaderTest(unittest.TestCase):
    def test_reviews_only_include_pending_law_sources(self):
        row = dict(feed="local", state="review", review_reason="ARTICLES",
                   title="测试条例", source_url="https://flk.npc.gov.cn/detail?id=1")
        records = list(reader.review_directory([row, dict(row, state="ok"), dict(row, feed="court")]))
        self.assertEqual([r["note"] for r in records], ["条号或正文异常"])
        with self.assertRaises(ValueError):
            list(reader.review_directory([dict(row, source_url="https://example.com")]))

    def test_trailing_citations_do_not_cross_into_another_law_or_sentence(self):
        row = dict(judgment_basis="《中华人民共和国劳动合同法》第７条、第十条\n《劳动法》第一条之一",
                   full_text="《劳动合同法》第七条。另见第九条。《其他法》（2021年修订）第十三条")
        self.assertEqual(list(reader.article_references(row)), [
            ("劳动合同法", "7"), ("劳动合同法", "10"), ("劳动法", "1-1"), ("其他法", "13")
        ])

    def test_sparse_article_numbers_preserve_exact_positions(self):
        self.assertIsNone(reader.article_keys([("第一条", ""), ("第二条", "")]))
        self.assertEqual(reader.article_keys([("第一条", ""), ("第一条之一", ""), ("第三条", "")]),
                         ["1", "1-1", "3"])
        with self.assertRaises(ValueError):
            reader.article_keys([("第二条", ""), ("第2条", "")])
        with self.assertRaises(ValueError):
            reader.article_keys([("附则", "")])

    def test_guidance_subject_uses_only_the_defined_metadata_field(self):
        self.assertEqual(reader.guidance_subject("指导案例,标题,国家赔偿/其他,民事"), "国家赔偿")
        self.assertEqual(reader.guidance_subject("指导案例,刑事, 行政"), "行政")
        self.assertEqual(reader.guidance_subject("民事,普通标题,其他,执行"), "")
        self.assertEqual(reader.guidance_subject("指导案例,海事"), "")
        self.assertEqual(reader.guidance_subject("指导案例,291号,调解指引"), "调解指引")

    def test_template_keeps_hostile_text_inert(self):
        title = "</script><iframe src=bad></iframe><!--TEXT_PARTS-->"
        head, tail = reader.template({"rows": [{"name": title}]})
        self.assertNotIn("<iframe", head + tail)
        payload = re.search(r'<script type="application/json" id="data">(.+?)</script>', head)[1]
        self.assertEqual(json.loads(payload)["rows"][0]["name"], title)
        self.assertNotIn("@@", head + tail)

    def test_no_unsafe_links_or_guessed_publishers(self):
        for link in ["file:///tmp/private", "http://www.spp.gov.cn/x",
                     "https://www.spp.gov.cn.invalid/", "https://x@www.spp.gov.cn/x",
                     "https://example.org\\www.spp.gov.cn/"]:
            with self.subTest(link=link), self.assertRaises(ValueError):
                reader.official(link)
        with self.assertRaises(ValueError):
            reader.channel("https://www.spp.gov.cn/unknown")

    def test_exclusive_output_keeps_existing_user_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "existing.html"
            path.write_text("keep", encoding="utf-8")
            with self.assertRaises(FileExistsError):
                reader.export(path)
            self.assertEqual(path.read_text(encoding="utf-8"), "keep")
            with self.assertRaises(ValueError):
                reader.export(path.with_suffix(".txt"))

    def test_partial_archive_chunks_can_be_opened_independently(self):
        samples = [{"content": "第%d条" % i} for i in range(reader.PART_SIZE * 2 + 1)]
        parts = list(reader.chunks(iter(samples)))
        self.assertEqual(list(map(len, parts)), [reader.PART_SIZE, reader.PART_SIZE, 1])
        self.assertEqual(sum(parts, []), samples)

    def test_topic_rows_are_labeled_without_counting_as_review_failures(self):
        practice_url = "https://www.court.gov.cn/zixun/xiangqing/240661.html"
        ip_url = "https://www.court.gov.cn/zixun/xiangqing/425832.html"
        sources = [
            dict(title="实务选编", feed="court", source_url=practice_url, state="topic",
                 review_reason="PRACTICE_TOPIC", published_on="2020-07-10"),
            dict(title="知产百案", feed="court", source_url=ip_url, state="topic",
                 review_reason="IP_TOPIC", published_on="2024-02-23"),
        ]
        rows = list(reader.directory([], [], sources))
        self.assertEqual([(r["topic"], r["note"]) for r in rows], [
            (True, "已收法院实务专题"), (True, "已收知识产权专题")
        ])

    def test_sample_export_includes_public_fields_only(self):
        legislation = dict(title="地方条例", law_type="地方性法规", publish_date="2025-01-01",
                           issuing_authority="示例", effective_date="2025-02-01", status="收录版本",
                           articles=[["第一条", "正文"], ["第二条", "补录"]], prior_article_count=1,
                           source_url="https://flk.npc.gov.cn/detail?id=sample", private_note="测试内部字段")
        url = "https://www.spp.gov.cn/test/202611/t20261121_741566.shtml"
        example = dict(abstract="案例标题\n摘要", source=url + "#procuratorial-" + "0" * 32,
                       cause_name="示例", case_year="2026", court_name="", judgment_basis="",
                       full_text="案例正文", judgment_result="结果", focus_points="", private_note="内部记录")
        reference = dict(title="示例批次", feed="procuratorial", source_url=url, state="ok", published_on="2026-11-21")
        with tempfile.TemporaryDirectory() as tmp, \
                patch.object(reader, "snapshot", return_value=([legislation], [example])), \
                patch.object(reader, "catalog", return_value=[reference]), \
                patch.object(reader, "timestamp", return_value="2026-12-29"), \
                patch.object(reader, "baseline", return_value=(set(), set(), set())):
            target = Path(tmp) / "example.html"
            self.assertEqual(reader.export(target, compare=Path(tmp)), 3)
            html = target.read_text(encoding="utf-8")
            metadata = json.loads(re.search(r'<script type="application/json" id="data">(.+?)</script>', html)[1])
            rows = metadata["rows"]
            self.assertTrue(rows[0]["added"])
            self.assertEqual(rows[0]["repaired"], 1)
            self.assertEqual(rows[2]["children"], [1])
            self.assertEqual(rows[1]["url"], url)
            raw = re.search(r'<script id="part0" type="application/octet-stream">(.+?)</script>', html)[1]
            unpacked = gzip.decompress(b64decode(raw)).decode("utf-8")
            self.assertNotIn("内部", html + unpacked)
            self.assertEqual(json.loads(unpacked)[0]["articles"], legislation["articles"])
            self.assertEqual(json.loads(unpacked)[1]["full_text"], "案例正文")


if __name__ == "__main__":
    unittest.main()
