package dev.browsercore.mobile;

import java.util.List;
import java.util.Map;
import java.util.Set;

public final class ModelTest {
    public static void main(String[] args) {
        addressResolution();
        filterMatching();
        records();
        popupIntentAndDisconnectedDatabase();
        System.out.println("Android browser model: 4 groups passed");
    }

    private static void addressResolution() {
        equal("https://example.org/", UrlPolicy.address(" EXAMPLE.ORG "));
        equal("http://127.0.0.1:8181/a", UrlPolicy.address("http://127.0.0.1:8181/a"));
        equal("https://[::1]:8181/a", UrlPolicy.address("[::1]:8181/a"));
        equal("https://xn--bcher-kva.example/%C4%B1", UrlPolicy.address("https://bücher.example/ı"));
        equal("https://www.google.com/search?q=k%C3%BC%C3%A7%C3%BCk+taray%C4%B1c%C4%B1&hl=tr",
                UrlPolicy.address("küçük tarayıcı"));
        equal("https://example.org/a", UrlPolicy.historyUrl(UrlPolicy.site("HTTPS://EXAMPLE.org:443/a?q=secret#part")));
        equal("https://example.org:8443", UrlPolicy.origin(UrlPolicy.site("https://example.org:8443/a?private")));
        for (String value : List.of("file:///tmp/a", "content://example/a", "intent://camera",
                "javascript:document.body", "ftp://example.org", "https://name:pass@example.org",
                "https://%65xample.org", "https://example.org:65536", "https://exa..mple.org",
                "https://example.org:abc", "https://example.org\\@other.org", "//example.org",
                "https://example.org/\u202Etxt", "https://example.org/[]")) {
            equal(null, UrlPolicy.address(value));
        }
    }

    private static void filterMatching() {
        FilterRules rules = new FilterRules(Set.of("ads.example.test", "tracker.test"),
                Set.of("assets.ads.example.test"), Map.of("example.test",
                        FilterRules.safeSelectors(List.of(".sponsored", "[data-ad]", "x{color:red}",
                                "@import 'https://x'", "x/*", "[src=\\61]"))));
        equal(true, rules.blocks("ads.example.test"));
        equal(true, rules.blocks("cdn.ads.example.test"));
        equal(false, rules.blocks("assets.ads.example.test"));
        equal(false, rules.blocks("cdn.assets.ads.example.test"));
        equal(false, rules.blocks("notads.example.test"));
        equal(false, rules.blocks("ads.example.test.invalid"));
        equal(".sponsored{display:none!important}\n[data-ad]{display:none!important}\n", rules.css("www.example.test"));
        equal("", rules.css("www.other.test"));
    }

    private static void records() {
        BrowserRecords history = new BrowserRecords();
        history.visit("same", "https://example.org/one?q=secret#other", 1234);
        history.visit("same", "https://example.org/other", 1235);
        history.visit("unsafe", "file:///unsafe", 1236);
        equal(List.of(new BrowserRecords.Visit("same", "https://example.org/one", 1234)), history.visits());
        for (int i = 0; i < 105; i++) history.visit("event-" + i, "https://example.org/" + i, i);
        equal(100, history.visits().size());
        equal("event-5", history.visits().get(99).eventId());
        history.clearHistory();
        equal(0, history.visits().size());
        for (int i = 0; i < 12; i++) history.close("https://example.org/" + i, i % 2 == 0);
        history.close("javascript:invalid", false);
        for (int i = 11; i > 1; i--) {
            equal(new BrowserRecords.ClosedTab("https://example.org/" + i, i % 2 == 0), history.takeClosed());
        }
        equal(null, history.takeClosed());
    }

    private static void popupIntentAndDisconnectedDatabase() {
        PopupIntent intent = new PopupIntent("https://example.org/anchor?x=1", 100, 27);
        equal(true, intent.matches("https://example.org/anchor?x=1", 200, 27));
        equal(false, intent.matches("https://ads.example.org/", 200, 27));
        equal(false, intent.matches("https://example.org/anchor?x=2", 200, 27));
        equal(false, intent.matches("https://example.org/anchor?x=1", 1001, 27));
        equal(false, intent.matches("https://example.org/anchor?x=1", 200, 28));
        equal(null, DatabaseService.fetchDatabaseRecords());
        equal(null, DatabaseService.addDatabaseRecord(new DatabaseService.RecordInput("example", "data")));
    }

    private static void equal(Object expected, Object actual) {
        if (!java.util.Objects.equals(expected, actual)) throw new AssertionError("Expected " + expected + ", got " + actual);
    }
}
