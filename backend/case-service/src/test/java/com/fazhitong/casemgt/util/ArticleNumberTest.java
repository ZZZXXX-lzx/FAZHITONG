package com.fazhitong.casemgt.util;

/** Standalone contract checks, run with java after compilation. */
public final class ArticleNumberTest {
    public static void main(String[] args) {
        check("《民法典》第５７７条第二款", "民法典", 577, 0, "第五百七十七条");
        check("公司法 第四十七条", "公司法", 47, 0, "第四十七条");
        check("劳动合同法第7条", "劳动合同法", 7, 0, "第七条");
        check("民法典 1010", "民法典", 1010, 0, "第一千零一十条");
        check("刑法第17条之一", "刑法", 17, 1, "第十七条之一");
        check("第10条之2", "", 10, 2, "第十条之二");
        check("《最高人民法院关于适用〈中华人民共和国民法典〉合同编通则若干问题的解释》第5条",
                "最高人民法院关于适用《中华人民共和国民法典》合同编通则若干问题的解释", 5, 0, "第五条");
        for (String text : new String[]{"第一二十条", "第十十条", "第0条", "第1条之零", "指导案例237号", "劳动 赔偿"}) {
            if (ArticleNumber.query(text).number() != null) throw new AssertionError(text);
        }
        if (ArticleNumber.order("第十条") >= ArticleNumber.order("第十条之一")
                || ArticleNumber.order("第十条之一") >= ArticleNumber.order("第十一条")) {
            throw new AssertionError("Inserted article not ordered by suffix");
        }
        for (int n = 1; n <= 9999; n++) {
            for (String text : new ArticleNumber(n, 0).variants()) {
                if (ArticleNumber.order(text) != n * 10000) throw new AssertionError(text);
            }
        }
        System.out.println("ArticleNumber: citation parsing, inserted provisions and 1–9999 round trips passed");
    }

    private static void check(String text, String title, int main, int suffix, String name) {
        ArticleNumber.Query query = ArticleNumber.query(text);
        if (!query.text().equals(title) || !new ArticleNumber(main, suffix).equals(query.number())
                || !query.number().variants().contains(name)) throw new AssertionError(text);
    }
}
