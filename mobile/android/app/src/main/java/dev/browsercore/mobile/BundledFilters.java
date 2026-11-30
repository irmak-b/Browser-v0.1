package dev.browsercore.mobile;

import android.content.res.AssetManager;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;

final class BundledFilters {
    private static final int MAX_ASSET_BYTES = 12 * 1024 * 1024;
    private static final String YOUTUBE_DIGEST = "d71d27c1ec2cdba532b4ce6a72af2e1bc8c9e0437d6f0fe35bc84e89dfd91c08";
    private static CompletableFuture<Loaded> cached;

    record Loaded(FilterRules rules, String youtube) {}

    private BundledFilters() {}

    static synchronized CompletableFuture<Loaded> load(AssetManager assets) {
        if (cached == null) {
            cached = CompletableFuture.supplyAsync(() -> {
                try {
                    return new Loaded(read(assets), youtube(assets));
                } catch (IOException | JSONException | IllegalArgumentException failure) {
                    return null;
                }
            });
        }
        return cached;
    }

    private static FilterRules read(AssetManager assets) throws IOException, JSONException {
        JSONObject data = new JSONObject(new String(readAsset(assets, "blocker.json", MAX_ASSET_BYTES),
                StandardCharsets.UTF_8));
        if (data.getInt("version") != 1) throw new IOException("Unsupported filter version");
        Set<String> blocked = hosts(data.getJSONArray("blockedHosts"));
        Set<String> allowed = hosts(data.getJSONArray("allowedHosts"));
        if (blocked.isEmpty()) throw new IOException("Empty filter data");
        JSONObject cosmeticData = data.getJSONObject("cosmetics");
        Map<String, List<String>> cosmetics = new HashMap<>();
        for (Iterator<String> iter = cosmeticData.keys(); iter.hasNext();) {
            String domain = iter.next();
            if (!isDomain(domain)) continue;
            JSONArray raw = cosmeticData.getJSONArray(domain);
            List<String> selectors = new ArrayList<>(raw.length());
            for (int i = 0; i < raw.length(); i++) selectors.add(raw.getString(i));
            cosmetics.put(domain, FilterRules.safeSelectors(selectors));
        }
        return new FilterRules(blocked, allowed, cosmetics);
    }

    private static String youtube(AssetManager assets) {
        try {
            String json = new String(readAsset(assets, "youtube-early.json", 64 * 1024), StandardCharsets.UTF_8)
                    .replace("\r\n", "\n");
            byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(bytes);
            StringBuilder hex = new StringBuilder();
            for (byte value : digest) {
                hex.append(Character.forDigit((value & 0xff) >>> 4, 16));
                hex.append(Character.forDigit(value & 0xf, 16));
            }
            if (!YOUTUBE_DIGEST.contentEquals(hex)) return "";
            JSONArray rules = new JSONArray(json);
            if (rules.length() != 5) return "";
            String wrapper = new String(readAsset(assets, "youtube-wrapper.js", 2048), StandardCharsets.UTF_8);
            StringBuilder scriptlets = new StringBuilder();
            for (int i = 0; i < rules.length(); i++) {
                scriptlets.append("try { ((scriptletGlobals) => {\n").append(rules.getString(i))
                        .append("\n})(shared); } catch {}\n");
            }
            return wrapper.replace("/*SCRIPTLETS*/", scriptlets);
        } catch (IOException | JSONException | NoSuchAlgorithmException failure) {
            return "";
        }
    }

    private static byte[] readAsset(AssetManager assets, String name, int maximum) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (InputStream input = assets.open(name, AssetManager.ACCESS_STREAMING)) {
            byte[] chunk = new byte[8192];
            int size;
            while ((size = input.read(chunk)) != -1) {
                if (bytes.size() + size > maximum) throw new IOException("Filter data too large");
                bytes.write(chunk, 0, size);
            }
        }
        return bytes.toByteArray();
    }

    private static Set<String> hosts(JSONArray list) throws JSONException {
        Set<String> result = new HashSet<>();
        for (int i = 0; i < list.length(); i++) {
            String value = list.getString(i);
            if (isDomain(value)) result.add(value);
        }
        return result;
    }

    private static boolean isDomain(String host) {
        return host.indexOf('.') > 0 && host.equals(UrlPolicy.dnsHost(host));
    }
}
