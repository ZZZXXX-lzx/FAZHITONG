"""Run with python3 scripts/test_research_data.py. No database or network needed."""
import json
import re
import shutil
import tempfile
import unittest
from collections import Counter
from pathlib import Path

from library_sync.cases import EXCLUDED_GUIDANCE, identity
from research_data import DATA, catalog, original_samples, snapshot


class ResearchDataTest(unittest.TestCase):
    def test_worker_deduplicates_layout_changes_only(self):
        from research_data import incremental_cases
        text = "数据样本" * 32
        rows = [{"source": str(id_), "full_text": body} for id_, body in
                [(1, text), (2, " ".join(text)), (3, text+"增补"), (4, "短句"), (5, "短句"), (5, text+"另一版")]]
        self.assertEqual(["1", "3", "4", "5"], [r["source"] for r in incremental_cases(rows)])


    @classmethod
    def setUpClass(cls):
        cls.editions, cls.cases = snapshot()
        cls.laws = {}
        for row in cls.editions:
            cls.laws.setdefault(row["title"], row)
        cls.registry = {x["source_url"]: x["feed"] for x in catalog()}

    def test_practice_materials_are_separate_and_traceable(self):
        path = DATA.parents[1] / 'frontend/pc-portal/src/views/c/cases/practice.json'
        rows = json.loads(path.read_text(encoding='utf-8'))
        self.assertEqual(Counter(r['kind'] for r in rows), {'司法改革':78, '法庭建设':61, '基层治理':60, '金融调解':11, '诉源治理':10})
        self.assertEqual(len({r['name'] for r in rows}), 220)
        self.assertEqual(len({r['url'] for r in rows}), 16)
        case_urls = {case['source'].split('#')[0] for case in self.cases}
        for row in rows:
            self.assertRegex(row['url'], r'^https://www\.court\.gov\.cn/zixun/xiangqing/\d+\.html$')
            self.assertEqual(self.registry[row['url']], 'court')
            self.assertNotIn(row['url'], case_urls)
            self.assertGreater(len(row['body']), 100)
            self.assertTrue(row['org'] and row['source'])

    def test_court_supplements_match_batch_dates_and_counts(self):
        entries = {r['source_url']: r for r in catalog()}
        for page, day, count in [('502111', '2026-06-06', 10), ('483251', '2025-12-04', 7)]:
            url = 'https://www.court.gov.cn/zixun/xiangqing/' + page + '.html'
            self.assertEqual(entries[url]['published_on'], day)
            self.assertEqual(entries[url]['state'], 'ok')
            rows = [r for r in self.cases if r['source'].startswith(url + '#case-')]
            self.assertEqual(len(rows), count)
            self.assertTrue(all(r['abstract'] and r['full_text'] for r in rows))

    def test_coverage_and_sources(self):
        rows = self.editions
        self.assertEqual(Counter(x["law_type"] for x in rows), {
            "法律": 488, "行政法规": 853, "司法解释": 851,
            "部门规章": 23, "地方性法规": 7020, "国际条约": 133,
        })
        self.assertEqual(len({r["source_url"] for r in rows}), len(rows))
        self.assertEqual(sum(len(r["articles"]) for r in rows), 386607)
        self.assertEqual(len(self.cases), 6193)
        self.assertEqual(len(set(map(identity, self.cases))), len(self.cases))
        self.assertEqual(Counter(r["status"] for r in rows if not r["articles"]),
                         {"条约索引": 131, "收录版本": 262, "历史版本": 115})
        self.assertEqual(len(self.registry), 16336)
        for row in rows:
            if row["source_url"].startswith("https://flk.npc.gov.cn/"):
                self.assertIn(self.registry[row["source_url"]], ("national", "local"))
        self.assertEqual(len({r["publish_date"] for r in rows if r["title"] == "中华人民共和国律师法"}), 2)

    def test_new_editions_retain_final_provisions_and_omit_chapter_titles(self):
        self.assertEqual(len(self.editions), 9368)
        self.assertEqual(len(self.laws), 8908)
        versions = {r["title"]: dict(r["articles"]) for r in self.editions if r["law_type"] == "地方性法规"}
        self.assertIn("施行", versions["天津市预防未成年人犯罪条例"]["第五十六条"])
        self.assertTrue(versions["温州市市政设施管理条例"]["第六条"].endswith("。"))
        self.assertNotIn("养犬行为规范", versions["宜昌市养犬管理条例"]["第十七条"])
        self.assertIn("施行", versions["黑龙江省安全生产条例"]["第九十六条"])
        self.assertIn("施行", versions["宁夏回族自治区烟花爆竹安全管理条例"]["第三十二条"])
        self.assertIn("施行", versions["浙江省各级人民代表大会常务委员会规范性文件备案审查条例"]["第五十三条"])
        const82 = dict(self.laws["中华人民共和国宪法（1982年）"]["articles"])
        self.assertEqual(len(const82), 138)
        self.assertIn("北京", const82["第一百三十八条"])
        cpl2021 = next(r for r in self.editions
                       if r["title"] == "最高人民法院关于适用《中华人民共和国刑事诉讼法》的解释"
                       and r["publish_date"] == "2021-01-26")
        self.assertEqual(len(cpl2021["articles"]), 655)
        self.assertIn("2021年3月1日", dict(cpl2021["articles"])["第六百五十五条"])

    def test_offline_manifest_lists_only_verified_suffix_repairs(self):
        from research_data import missing_endings
        rows = self.editions
        repairs = {rows[i-1]["title"]: len(rows[i-1]["articles"]) - n for i, n in missing_endings(rows)}
        self.assertEqual(repairs, {"南平市海绵城市建设管理条例": 1, "陇南市养犬管理条例": 2,
                                   "石嘴山市城市公园管理条例": 1, "泉州市文化旅游发展促进条例": 2,
                                   "辽宁省法律援助条例": 2, "陕西省养老服务条例": 2})
        row = next(r for r in rows if "prior_article_count" in r)
        for updates in (dict(prior_article_count=0), dict(prior_article_count=True),
                        dict(prior_article_count=len(row["articles"])), dict(source_url="https://example.com")):
            with self.assertRaises(ValueError):
                list(missing_endings([dict(row, **updates)]))
        reviews = [row for row in catalog() if row["state"] == "review"]
        self.assertEqual(len(reviews), 45)
        self.assertTrue(all(row["review_reason"] for row in reviews))

    def test_directory_is_distinct_from_local_cases(self):
        entries = catalog()
        links = [row for row in entries if row["state"] == "listed"]
        self.assertEqual(Counter(row["feed"] for row in links), {"jiangsu": 5401, "ipc": 385})
        self.assertFalse({r["source"].split("#")[0] for r in self.cases} & {r["source_url"] for r in links})
        records = [r["prior_sha256"] for r in self.cases if "prior_sha256" in r]
        self.assertEqual((len(records), len(set(records))), (93, 93))
        self.assertEqual(sum(r["state"] == "changed" for r in entries), 20)

    def test_batch_directory_does_not_turn_whole_announcements_into_cases(self):
        refs = {r['source_url']: r for r in catalog() if r.get('published_on') and r['state'] != 'listed'}
        self.assertEqual(len(refs), 1153)
        self.assertEqual(Counter(r['feed'] for r in refs.values()),
                         {'court': 445, 'spp': 361, 'guidance': 284, 'procuratorial': 63})
        urls = {row['source'].partition('#')[0] for row in self.cases}
        self.assertTrue(urls.issubset(refs.keys()))
        held = {url for url, row in refs.items() if row['state'] == 'review'}
        topics = {url for url, row in refs.items() if row['state'] == 'topic'}
        self.assertEqual(len(held), 8)
        self.assertEqual(len(topics), 22)
        self.assertFalse(held & urls)
        self.assertFalse(topics & urls)
        self.assertFalse(topics & held)
        self.assertTrue(all(refs[url]['review_reason'] == 'CASE_SPLIT' for url in held))
        self.assertEqual(Counter(refs[url]['review_reason'] for url in topics),
                         {'PRACTICE_TOPIC': 16, 'IP_TOPIC': 6})

    def test_editions_are_identified_by_title_and_publication_date(self):
        self.assertEqual(len({(r["title"], r["publish_date"]) for r in self.editions}), len(self.editions))
        counts = Counter((r["title"], r["law_type"]) for r in self.editions)
        self.assertEqual(sum(n > 1 for n in counts.values()), 403)
        versions = {r["publish_date"]: r for r in self.editions if r["title"] == "中华人民共和国公司法"}
        self.assertEqual({d: len(r["articles"]) for d, r in versions.items()},
                         {"2023-12-29": 266, "2018-10-26": 218, "2013-12-28": 218})
        self.assertEqual(versions["2018-10-26"]["status"], "历史版本")
        self.assertNotEqual(dict(versions["2023-12-29"]["articles"])["第四十七条"],
                            dict(versions["2018-10-26"]["articles"])["第四十七条"])

    def test_topics_require_verified_files_and_exact_batch_metadata(self):
        from research_data import topic_match, topic_sources
        manifest = json.loads((DATA / "manifest.json").read_text())
        batches = topic_sources(manifest)
        self.assertEqual(len(batches), 22)
        self.assertEqual(sum(len(t["entries"]) for t in batches.values()), 530)
        row = next(r for r in catalog() if r["state"] == "topic")
        self.assertTrue(topic_match(row, batches))
        for changes in (dict(published_on="2002-12-01"), dict(title=row["title"] + "附录"),
                        dict(source_url="https://example.org"), dict(review_reason="CASE_SPLIT")):
            self.assertFalse(topic_match(dict(row, **changes), batches))
        with tempfile.TemporaryDirectory() as root:
            with self.assertRaisesRegex(ValueError, "缺少专题资料"):
                topic_sources(manifest, Path(root))
        manifest["topicFiles"]["practice.json"] = "0" * 64
        with self.assertRaisesRegex(ValueError, "校验失败"):
            topic_sources(manifest)

    def test_legacy_rtf_and_docx_supplements_are_readable(self):
        self.assertEqual(len(self.laws["人民检察院刑事诉讼规则"]["articles"]), 684)
        self.assertEqual(len(self.laws["云南省优化营商环境条例"]["articles"]), 72)
        self.assertEqual(len(self.laws["四川省医疗机构管理条例"]["articles"]), 79)
        self.assertIn("坚持党的领导", dict(self.laws["安徽省社会科学普及条例"]["articles"])["第四条"])
        binzhou = dict(self.laws["滨州市住宅物业管理条例"]["articles"])
        self.assertIn("首次业主大会", binzhou["第八条"])
        self.assertIn("（二）公安机关负责", "".join(binzhou.values()))
        notice = self.laws["最高人民法院关于执行我国加入的《承认及执行外国仲裁裁决公约》的通知"]
        self.assertFalse(notice["articles"])
        self.assertIn("本通知引用的", notice["content"])

    def test_invalid_link_count_prevents_import(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            shutil.copyfile(DATA / "catalog.jsonl.gz", root / "catalog.jsonl.gz")
            manifest = json.loads((DATA / "manifest.json").read_text(encoding="utf-8"))
            manifest["caseLinks"] += 1
            (root / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "原文索引数量不符"):
                catalog(root)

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
                self.assertEqual(self.registry[url], "procuratorial" if "#procuratorial-" in row["source"] else "spp")
                self.assertRegex(url, r"^https://www\.spp\.gov\.cn/(?:[a-z0-9_]+/){1,4}\d{6}/t\d{8}_\d+\.shtml$")
                self.assertRegex(suffix, r"^(case|procuratorial)-[0-9a-f]{32}$")
                counts["spp" if suffix.startswith("case-") else "procuratorial"] += 1
        self.assertEqual(counts, {"guidance": 284, "court": 3307, "procuratorial": 261, "spp": 2341})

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
        self.assertEqual(len(ids), 284)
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
