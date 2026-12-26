package com.fazhitong.casemgt.util;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** A numbered provision, keeping inserted articles (e.g. 第十七条之一) distinct. */
public record ArticleNumber(int main, int suffix) {
    private static final String DIGITS = "零一二三四五六七八九";
    private static final String UNITS = " 十百千";
    private static final String NUMBER = "[0-9０-９零〇一二两三四五六七八九十百千]{1,12}";
    public static final Pattern REFERENCE = Pattern.compile("第(" + NUMBER + ")条(?:之(" + NUMBER + "))?");
    private static final Pattern TAIL = Pattern.compile("第?(" + NUMBER + ")条(?:之(" + NUMBER + "))?"
            + "(?:第" + NUMBER + "款)?(?:第" + NUMBER + "项)?$");
    private static final Pattern SHORT = Pattern.compile("(?:^|\\s+|第)([0-9０-９]{1,4})$");

    public record Query(String text, ArticleNumber number) {}

    public static Query query(String keyword) {
        String text = keyword == null ? "" : keyword.strip();
        Matcher m = TAIL.matcher(text);
        boolean found = m.find();
        if (!found) m = SHORT.matcher(text);
        ArticleNumber number = null;
        if (found || m.find()) {
            int main = parse(m.group(1));
            int suffix = m.groupCount() < 2 || m.group(2) == null ? 0 : parse(m.group(2));
            if (main > 0 && suffix >= 0) {
                number = new ArticleNumber(main, suffix);
                text = text.substring(0, m.start()).strip();
            }
        }
        if (text.startsWith("《") && text.endsWith("》")) text = text.substring(1, text.length() - 1).strip();
        return new Query(text.replace('〈', '《').replace('〉', '》'), number);
    }

    public static int order(String articleNo) {
        if (articleNo == null) return Integer.MAX_VALUE;
        Matcher m = REFERENCE.matcher(articleNo);
        if (!m.matches()) return Integer.MAX_VALUE;
        int main = parse(m.group(1));
        int suffix = m.group(2) == null ? 0 : parse(m.group(2));
        return main > 0 && suffix >= 0 ? main * 10000 + suffix : Integer.MAX_VALUE;
    }

    public List<String> variants() {
        Set<String> names = new LinkedHashSet<>();
        for (String n : List.of(chinese(main), String.valueOf(main))) {
            String base = "第" + n + "条";
            if (suffix == 0) names.add(base);
            else {
                names.add(base + "之" + chinese(suffix));
                names.add(base + "之" + suffix);
            }
        }
        return List.copyOf(names);
    }

    private static int parse(String text) {
        text = text.replace('〇', '零').replace('两', '二');
        int value = 0;
        boolean numeric = true;
        for (char ch : text.toCharArray()) {
            int digit = Character.digit(ch, 10);
            if (digit < 0) {
                numeric = false;
                break;
            }
            value = value * 10 + digit;
            if (value > 9999) return -1;
        }
        if (numeric) return value > 0 ? value : -1;
        value = 0;
        int digit = 0;
        for (char ch : text.toCharArray()) {
            int unit = UNITS.indexOf(ch);
            if (unit > 0) {
                value += (digit == 0 ? 1 : digit) * (unit == 1 ? 10 : unit == 2 ? 100 : 1000);
                digit = 0;
            } else {
                digit = DIGITS.indexOf(ch);
                if (digit < 0) return -1;
            }
        }
        value += digit;
        return value > 0 && value <= 9999 && chinese(value).equals(text) ? value : -1;
    }

    private static String chinese(int value) {
        StringBuilder out = new StringBuilder();
        boolean zero = false;
        for (int power = 3, divisor = 1000; power >= 0; power--, divisor /= 10) {
            int digit = value / divisor % 10;
            if (digit == 0) {
                zero = !out.isEmpty();
                continue;
            }
            if (zero) out.append('零');
            zero = false;
            if (digit != 1 || power != 1 || !out.isEmpty()) out.append(DIGITS.charAt(digit));
            if (power > 0) out.append(UNITS.charAt(power));
        }
        return out.toString();
    }
}
