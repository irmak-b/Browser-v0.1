package dev.browsercore.mobile;

import java.io.UnsupportedEncodingException;
import java.net.IDN;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.regex.Pattern;

final class UrlPolicy {
    private static final int MAX_URL = 8192;
    private static final Pattern SCHEME = Pattern.compile("^[a-z][a-z0-9+.-]*:", Pattern.CASE_INSENSITIVE);
    private static final Pattern HOST_PORT = Pattern.compile(
            "^(localhost|[^\\s/:]+\\.[^\\s/:]+|\\[[0-9a-f:]+\\]):[0-9]+(?:[/?#]|$)", Pattern.CASE_INSENSITIVE);

    private UrlPolicy() {}

    static String address(String input) {
        String value = input == null ? "" : input.trim();
        if (!isValidInput(value) || value.startsWith("//")) return null;
        boolean hostPort = HOST_PORT.matcher(value).find();
        if (!hostPort && SCHEME.matcher(value).find()) return site(value);
        boolean spaced = value.codePoints().anyMatch(UrlPolicy::isSpace);
        if (!spaced) {
            int slash = value.indexOf('/');
            String front = slash < 0 ? value : value.substring(0, slash);
            if (front.contains("@")) return null;
            if (hostPort || front.contains(".") || front.startsWith("[") || front.equals("localhost")
                    || front.startsWith("localhost?") || front.startsWith("localhost#")) {
                return site("https://" + value);
            }
        }
        try {
            return "https://www.google.com/search?q=" + URLEncoder.encode(value, StandardCharsets.UTF_8.name()) + "&hl=tr";
        } catch (UnsupportedEncodingException impossible) {
            throw new AssertionError(impossible);
        }
    }

    static String site(String input) {
        if (!isValidInput(input) || input.codePoints().anyMatch(UrlPolicy::isSpace)) return null;
        try {
            URI uri = new URI(input);
            String scheme = uri.getScheme();
            if (!"https".equalsIgnoreCase(scheme) && !"http".equalsIgnoreCase(scheme)) return null;
            scheme = scheme.toLowerCase(Locale.ROOT);
            String authority = uri.getRawAuthority();
            if (authority == null || authority.contains("@") || authority.contains("%")) return null;
            int split = authority.lastIndexOf(':');
            int bracket = authority.indexOf(']');
            boolean explicitPort = split > bracket;
            String name = explicitPort ? authority.substring(0, split) : authority;
            String canonicalHost = name.startsWith("[") && name.endsWith("]")
                    ? name.toLowerCase(Locale.ROOT) : dnsHost(name);
            if (canonicalHost == null) return null;
            int port = explicitPort ? Integer.parseInt(authority.substring(split + 1)) : -1;
            if (explicitPort && (port < 1 || port > 65535
                    || !authority.substring(split + 1).matches("[0-9]{1,5}"))) return null;
            if (port == 443 && scheme.equals("https") || port == 80 && scheme.equals("http")) port = -1;
            String path = uri.getRawPath().isEmpty() ? "/" : uri.getRawPath();
            String query = uri.getRawQuery() == null ? "" : "?" + uri.getRawQuery();
            String fragment = uri.getRawFragment() == null ? "" : "#" + uri.getRawFragment();
            URI result = new URI(scheme + "://" + canonicalHost + (port < 0 ? "" : ":" + port) + path + query + fragment);
            return result.getHost() == null ? null : result.toASCIIString();
        } catch (IllegalArgumentException | URISyntaxException ignored) {
            return null;
        }
    }

    static String dnsHost(String input) {
        try {
            String name = IDN.toASCII(input, IDN.USE_STD3_ASCII_RULES).toLowerCase(Locale.ROOT);
            if (name.endsWith(".")) name = name.substring(0, name.length() - 1);
            if (name.isEmpty() || name.length() > 253 || name.startsWith(".") || name.endsWith(".")
                    || name.contains("..")) return null;
            return name;
        } catch (IllegalArgumentException invalid) {
            return null;
        }
    }

    static String host(String validatedUrl) {
        return validatedUrl == null ? "" : URI.create(validatedUrl).getHost();
    }

    static String origin(String validatedUrl) {
        if (validatedUrl == null) return null;
        URI uri = URI.create(validatedUrl);
        return uri.getScheme() + "://" + uri.getRawAuthority();
    }

    static String historyUrl(String validatedUrl) {
        if (validatedUrl == null) return null;
        URI uri = URI.create(validatedUrl);
        String path = uri.getRawPath();
        return path.length() > 2048 ? origin(validatedUrl) + "/" : origin(validatedUrl) + path;
    }

    static boolean sameDocument(String first, String second) {
        if (first == null || second == null) return false;
        return first.split("#", 2)[0].equals(second.split("#", 2)[0]);
    }

    private static boolean isValidInput(String value) {
        return value != null && !value.isEmpty() && value.length() <= MAX_URL
                && value.codePoints().noneMatch(c -> Character.isISOControl(c) || c == '\\'
                        || Character.getType(c) == Character.FORMAT);
    }

    private static boolean isSpace(int value) {
        return Character.isWhitespace(value) || Character.isSpaceChar(value);
    }
}
