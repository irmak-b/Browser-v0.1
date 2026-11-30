package dev.browsercore.mobile;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

final class BrowserRecords {
    private static final int HISTORY_LIMIT = 100;
    private static final int RECENT_LIMIT = 10;
    private final ArrayDeque<Visit> history = new ArrayDeque<>();
    private final ArrayDeque<ClosedTab> closed = new ArrayDeque<>();

    record Visit(String eventId, String url, long visitedAt) {}
    record ClosedTab(String url, boolean muted) {}

    void visit(String eventId, String currentUrl, long time) {
        String sanitized = UrlPolicy.historyUrl(UrlPolicy.site(currentUrl));
        if (sanitized == null) return;
        for (Visit visit : history) if (visit.eventId().equals(eventId)) return;
        history.addFirst(new Visit(eventId, sanitized, time));
        if (history.size() > HISTORY_LIMIT) history.removeLast();
    }

    static String newEvent() { return UUID.randomUUID().toString(); }

    List<Visit> visits() { return new ArrayList<>(history); }

    void clearHistory() { history.clear(); }

    void close(String currentUrl, boolean muted) {
        String url = UrlPolicy.site(currentUrl);
        if (url == null) return;
        closed.addFirst(new ClosedTab(url, muted));
        if (closed.size() > RECENT_LIMIT) closed.removeLast();
    }

    ClosedTab takeClosed() { return closed.pollFirst(); }
}
