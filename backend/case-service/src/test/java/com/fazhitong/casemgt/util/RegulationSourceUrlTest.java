package com.fazhitong.casemgt.util;

/** Standalone check: compile with javac and run main; no database is needed. */
public final class RegulationSourceUrlTest {
    public static void main(String[] args) {
        if (RegulationSourceUrl.normalize(null) != null) throw new AssertionError("null must stay omitted");
        expect("", "  ");
        expect("https://example.com/law/1?version=2#article10", " https://example.com/law/1?version=2#article10 ");
        expect("http://example.com/law", "http://example.com/law");
        expect("HTTPS://example.com/原文", "HTTPS://example.com/原文");
        String[] invalid = {
                "javascript:alert(1)", "data:text/html,test", "//example.com/law", "https:example.com",
                "https://name:password@example.com/law", "https://example.com/a b", "https://example.com/\npath",
                "https://example.com\\evil", "https://", "https://example.com:70000/law",
                "https://example.com/" + "a".repeat(2048)
        };
        for (String value : invalid) {
            try {
                RegulationSourceUrl.normalize(value);
                throw new AssertionError("Invalid URL was accepted");
            } catch (IllegalArgumentException expected) {
                // Expected input validation failure.
            }
        }
        System.out.println("RegulationSourceUrl: 16 validation cases passed");
    }

    private static void expect(String expected, String input) {
        if (!expected.equals(RegulationSourceUrl.normalize(input))) throw new AssertionError("Normalization mismatch");
    }
}
