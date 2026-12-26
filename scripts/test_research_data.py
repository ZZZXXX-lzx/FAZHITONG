"""Run with python3 scripts/test_research_data.py. No database or network needed."""
import re
import shutil
import tempfile
import unittest
from collections import Counter
from pathlib import Path

from library_sync.cases import EXCLUDED_GUIDANCE, identity
from research_data import DATA, catalog, original_samples, snapshot


class ResearchDataTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.editions, cls.cases = snapshot()
        cls.laws = {}
        for row in cls.editions:
            cls.laws.setdefault(row["title"], row)
        cls.registry = {x["source_url"]: x["feed"] for x in catalog()}

    def test_coverage_and_sources(self):
        rows = self.editions
        self.assertEqual(Counter(x["law_type"] for x in rows), {
            "法律": 303, "行政法规": 599, "司法解释": 348,
            "部门规章": 23, "地方性法规": 142, "国际条约": 27,
        })
        self.assertEqual(len({r["source_url"] for r in rows}), len(rows))
        self.assertEqual(sum(len(r["articles"]) for r in rows), 62556)
        self.assertEqual(len(self.cases), 5714)
        self.assertEqual(len(set(map(identity, self.cases))), len(self.cases))
        self.assertEqual(Counter(r["status"] for r in rows if not r["articles"]),
                         {"条约索引": 25, "收录版本": 3})
        self.assertEqual(len(self.registry), 2485)
        for row in rows:
            if row["source_url"].startswith("https://flk.npc.gov.cn/"):
                self.assertIn(self.registry[row["source_url"]], ("national", "local"))
        self.assertEqual(len({r["publish_date"] for r in rows if r["title"] == "中华人民共和国律师法"}), 2)

    def test_case_publishers(self):
        counts = Counter()
        for row in self.cases:
            url, _, suffix = row["source"].partition("#")
            self.assertIn(url, self.registry)
            if not suffix:
                counts["guidance"] += 1
                self.assertEqual(self.registry[url], "guidance")
                continue
            if self.registry[url] == "court":
                self.assertRegex(url, r"^https://www\.court\.gov\.cn/zixun/xiangqing/\d+\.html$")
                self.assertRegex(suffix, r"^case-[0-9a-f]{32}$")
                counts["court"] += 1
            else:
                self.assertIn(self.registry[url], ("procuratorial", "spp"))
                self.assertRegex(url, r"^https://www\.spp\.gov\.cn/(?:[a-z0-9_]+/){1,4}\d{6}/t\d{8}_\d+\.shtml$")
                self.assertRegex(suffix, r"^(case|procuratorial)-[0-9a-f]{32}$")
                counts["spp" if suffix.startswith("case-") else "procuratorial"] += 1
        self.assertEqual(counts, {"guidance": 272, "court": 3057, "procuratorial": 261, "spp": 2124})

    def test_guidance_numbers(self):
        ids = set()
        for row in self.cases:
            if "#" in row["source"]:
                continue
            self.assertRegex(row["source"], r"^https://www\.court\.gov\.cn/shenpan/xiangqing/\d+\.html$")
            match = re.match(r"指导案例(\d+)号,", row["keywords"])
            self.assertIsNotNone(match)
            number = int(match[1])
            ids.add(number)
            self.assertRegex(row["abstract"].split("\n", 1)[0], r"^指导性?案例%d号" % number)
            self.assertGreater(len(row["abstract"].split("\n", 1)), 1)
        self.assertEqual(len(ids), 272)
        self.assertFalse(ids.intersection(EXCLUDED_GUIDANCE))
        case = next(x for x in self.cases if x["keywords"].startswith("指导案例237号,"))
        self.assertIn("劳动合同法", case["judgment_basis"])
        self.assertTrue(case["source"].endswith("/450721.html"))

    def test_articles(self):
        for title, count, number, phrase in (
                ("民法典", 1260, "第五百七十七条", "违约责任"),
                ("劳动合同法", 98, "第七条", "用工之日"),
                ("公司法", 266, "第四十七条", "注册资本"),
                ("刑法", 505, "第十七条之一", "七十五周岁")):
            with self.subTest(title=title):
                articles = dict(self.laws["中华人民共和国" + title]["articles"])
                self.assertEqual(len(articles), count)
                self.assertIn(phrase, articles[number])
        self.assertIn("第一千二百六十条", dict(self.laws["中华人民共和国民法典"]["articles"]))

    def test_each_original_article_can_keep_its_id(self):
        originals, samples = original_samples()
        self.assertTrue({r[0] for r in originals}.issubset(self.laws))
        for title, number, _ in samples:
            self.assertIn(number, dict(self.laws[title]["articles"]), title)

    def test_corrupted_archive_rejected_before_import(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            shutil.copyfile(DATA / "manifest.json", root / "manifest.json")
            (root / "regulations.jsonl.gz").write_bytes(b"invalid")
            with self.assertRaisesRegex(ValueError, "校验失败"):
                snapshot(root)


if __name__ == "__main__":
    unittest.main()
