package dev.browsercore.mobile;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

final class FilterRules {
    private static final int MAX_CSS_CHARS = 24_000;
    private final Set<String> blockedHosts;
    private final Set<String> allowedHosts;
    private final Map<String, List<String>> cosmetics;

    FilterRules(Set<String> blockedHosts, Set<String> allowedHosts, Map<String, List<String>> cosmetics) {
        this.blockedHosts = Collections.unmodifiableSet(new HashSet<>(blockedHosts));
        this.allowedHosts = Collections.unmodifiableSet(new HashSet<>(allowedHosts));
        this.cosmetics = Collections.unmodifiableMap(new HashMap<>(cosmetics));
    }

    boolean blocks(String host) {
        return !host.isEmpty() && !suffixMatch(allowedHosts, host) && suffixMatch(blockedHosts, host);
    }

    String css(String host) {
        StringBuilder styles = new StringBuilder();
        for (String domain = host; !domain.isEmpty(); domain = parentDomain(domain)) {
            for (String selector : cosmetics.getOrDefault(domain, Collections.emptyList())) {
                if (styles.length() + selector.length() > MAX_CSS_CHARS) return styles.toString();
                styles.append(selector).append("{display:none!important}\n");
            }
        }
        return styles.toString();
    }

    static boolean safeSelector(String selector) {
        if (selector.isEmpty() || selector.length() > 512
                || selector.codePoints().anyMatch(c -> Character.isISOControl(c)
                        || c == '{' || c == '}' || c == '@' || c == '\\')) return false;
        String lower = selector.toLowerCase(Locale.ROOT);
        return !lower.contains("/*") && !lower.contains("*/") && !lower.contains("url(");
    }

    static List<String> safeSelectors(List<String> selectors) {
        ArrayList<String> result = new ArrayList<>();
        for (String selector : selectors) if (safeSelector(selector)) result.add(selector);
        return Collections.unmodifiableList(result);
    }

    private static boolean suffixMatch(Set<String> rules, String host) {
        for (String domain = host; !domain.isEmpty(); domain = parentDomain(domain)) {
            if (rules.contains(domain)) return true;
        }
        return false;
    }

    private static String parentDomain(String host) {
        int firstDot = host.indexOf('.');
        return firstDot < 0 ? "" : host.substring(firstDot + 1);
    }
}
