"""Build the optional local public-case LSA index, atomically."""
import re
import struct
import tempfile
from pathlib import Path

from config import ROOT, environment
from database import Database


def main():
    import numpy as np
    from sklearn.decomposition import TruncatedSVD
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.preprocessing import normalize

    env = environment()
    path = Path(env.get("CASE_INDEX") or ROOT / ".runtime/case-lsa.bin")
    rows = Database(env).execute("""
        SELECT id,HEX(CONCAT_WS(' ',cause_name,cause_name,keywords,LEFT(abstract,180),LEFT(focus_points,250)))
        FROM case_government WHERE status=1 AND (source LIKE 'https://www.court.gov.cn/%'
        OR source LIKE 'https://www.spp.gov.cn/%' OR source LIKE '人民法院案例库参考案例（CaseReaderCN %')
        ORDER BY id""")
    entries = [row.split('\t') for row in rows.splitlines()]
    if len(entries) < 10:
        raise SystemExit("公开案例不足，保留现有索引")
    tf = TfidfVectorizer(analyzer='char', ngram_range=(2, 2), min_df=4, max_df=0.35,
                         max_features=20000, sublinear_tf=True, lowercase=False)
    matrix = tf.fit_transform(re.sub('[^一-鿿]', '', bytes.fromhex(v).decode()) for _, v in entries)
    svd = TruncatedSVD(n_components=min(96, *matrix.shape), random_state=42)
    docs = normalize(svd.fit_transform(matrix))
    terms = svd.components_.T * tf.idf_[:, None]
    if not np.isfinite(docs).all() or not np.isfinite(terms).all() or len(entries) > 200000:
        raise SystemExit("索引数据异常或超出容量，保留现有文件")
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=path.parent) as folder:
        temp = Path(folder) / "index"
        with temp.open("wb") as out:
            out.write(b'FZL1' + struct.pack('>iii', docs.shape[1], len(terms), len(entries)))
            for word, vector in zip(tf.get_feature_names_out(), terms):
                out.write(word.encode('utf-16-be') + vector.astype('>f4').tobytes())
            for (num, _), vector in zip(entries, docs):
                out.write(struct.pack('>q', int(num)) + vector.astype('>f4').tobytes())
        temp.replace(path)
    print("案例、特征、维度", len(entries), len(terms), docs.shape[1])


if __name__ == "__main__":
    main()
