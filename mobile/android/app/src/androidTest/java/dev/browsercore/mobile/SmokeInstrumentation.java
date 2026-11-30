package dev.browsercore.mobile;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.inputmethod.EditorInfo;
import android.webkit.CookieManager;
import android.webkit.WebSettings;
import android.widget.EditText;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.BooleanSupplier;

/** Builds and runs with Android platform APIs. All page requests go to an owned loopback server. */
public final class SmokeInstrumentation extends Instrumentation {
    @Override public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        start();
    }

    @Override public void onStart() {
        Bundle result = new Bundle();
        BrowserActivity page = null;
        try (Fixture fixture = new Fixture()) {
            Intent launch = new Intent().setClassName(getTargetContext(), BrowserActivity.class.getName())
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            page = (BrowserActivity) startActivitySync(launch);
            exercise(page, fixture);
            result.putString("stream", "\nBrowser Core Android smoke passed.\n");
            finish(Activity.RESULT_OK, result);
        } catch (Exception | AssertionError failure) {
            result.putString("stream", "\nAndroid smoke failed: " + failure.getMessage() + "\n");
            finish(Activity.RESULT_CANCELED, result);
        } finally {
            if (page != null) {
                BrowserActivity activity = page;
                runOnMainSync(activity::finish);
            }
        }
    }

    private void exercise(BrowserActivity activity, Fixture fixture) throws Exception {
        await(activity::filterAvailable, "Bundled filters did not load");
        onMain(() -> activity.current().web == null, "Empty tab allocated a WebView");
        onMain(() -> {
            activity.openTab("https://doubleclick.com/", false);
            return activity.current().web == null && activity.current().error != null && activity.current().blocked.get() > 0;
        }, "Known advertising host was not stopped before WebView creation");
        runOnMainSync(() -> activity.closeTab(activity.current()));
        runOnMainSync(() -> {
            EditText address = activity.findViewById(R.id.address_bar);
            address.setText("file:///android_asset/blocker.json");
            address.onEditorAction(EditorInfo.IME_ACTION_GO);
        });
        onMain(() -> activity.current().web == null, "Local file URL reached a WebView");
        runOnMainSync(() -> {
            EditText address = activity.findViewById(R.id.address_bar);
            address.setText(fixture.base + "/start");
            address.onEditorAction(EditorInfo.IME_ACTION_GO);
        });
        await(() -> !activity.current().loading && activity.current().committed != null
                && activity.current().url.startsWith(fixture.base + "/page?"), "Redirect did not reach the fixture");
        onMain(() -> activity.records.visits().size() == 1
                && activity.records.visits().get(0).url().equals(fixture.base + "/page"),
                "Final network visit was not recorded exactly once with a sanitized URL");
        onMain(() -> {
            WebSettings settings = activity.current().web.getSettings();
            return !settings.getAllowFileAccess() && !settings.getAllowContentAccess() && settings.getSafeBrowsingEnabled()
                    && settings.getMixedContentMode() == WebSettings.MIXED_CONTENT_NEVER_ALLOW
                    && !CookieManager.getInstance().acceptThirdPartyCookies(activity.current().web);
        }, "WebView security defaults are incorrect");
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            onMain(() -> activity.current().youtubeRegistration != null, "Native early YouTube hook is missing");
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.MUTE_AUDIO)) {
            onMain(() -> {
                activity.setMuted();
                boolean muted = WebViewCompat.isAudioMuted(activity.current().web);
                activity.setMuted();
                return muted && !WebViewCompat.isAudioMuted(activity.current().web);
            }, "Native WebView mute did not follow tab settings");
        }

        CountDownLatch jsDone = new CountDownLatch(1);
        AtomicReference<String> scriptResult = new AtomicReference<>();
        runOnMainSync(() -> activity.current().web.evaluateJavascript(
                "document.title === 'Fixture' && typeof window.Android === 'undefined' && typeof window.BrowserCore === 'undefined'",
                value -> {
                    scriptResult.set(value);
                    jsDone.countDown();
                }));
        check(jsDone.await(5, TimeUnit.SECONDS) && "true".equals(scriptResult.get()), "Remote document or bridge check failed");

        runOnMainSync(() -> {
            activity.setKeepAwake(activity.current());
            for (int i = 0; i < 5; i++) activity.openTab(fixture.base + "/page?tab=" + i, false);
        });
        onMain(() -> activity.tabs().size() == 6 && activity.tabs().get(0).web != null
                        && activity.tabs().stream().filter(tab -> tab.web != null).count() <= 4,
                "Inactive WebView cap or keep-awake preference was not preserved");
        runOnMainSync(() -> {
            activity.closeTab(activity.current());
            activity.reopenTab();
        });
        onMain(() -> activity.tabs().size() == 6 && activity.current().url.endsWith("?tab=4"),
                "Closed tab did not reopen");

        Bookmarks store = Bookmarks.get(activity);
        String key = "browser-fixture-" + SystemClock.elapsedRealtime();
        store.save(0, key, fixture.base + "/page").get(5, TimeUnit.SECONDS);
        Bookmarks.Entry entry = store.list().get(5, TimeUnit.SECONDS).stream()
                .filter(bookmark -> bookmark.title().equals(key)).findFirst().orElseThrow();
        try {
            store.save(entry.id(), key + "-updated", fixture.base + "/updated").get(5, TimeUnit.SECONDS);
            check(store.list().get(5, TimeUnit.SECONDS).stream().anyMatch(bookmark ->
                    bookmark.id() == entry.id() && bookmark.url().endsWith("/updated")), "Bookmark update failed");
        } finally {
            store.remove(entry.id()).get(5, TimeUnit.SECONDS);
        }
        check(store.list().get(5, TimeUnit.SECONDS).stream().noneMatch(bookmark -> bookmark.id() == entry.id()),
                "Bookmark removal failed");
    }

    private AtomicReference<Boolean> readOnMain(BooleanSupplier callback) {
        AtomicReference<Boolean> actual = new AtomicReference<>(false);
        runOnMainSync(() -> actual.set(callback.getAsBoolean()));
        return actual;
    }

    private void onMain(BooleanSupplier callback, String message) {
        check(readOnMain(callback).get(), message);
    }

    private void await(BooleanSupplier callback, String message) {
        long deadline = SystemClock.elapsedRealtime() + 12_000;
        do {
            if (readOnMain(callback).get()) return;
            SystemClock.sleep(50);
        } while (SystemClock.elapsedRealtime() < deadline);
        throw new AssertionError(message);
    }

    private static void check(boolean passed, String message) {
        if (!passed) throw new AssertionError(message);
    }

    private static final class Fixture implements AutoCloseable {
        final String base;
        private final ServerSocket server;
        private final Thread worker;

        Fixture() throws IOException {
            server = new ServerSocket(0, 16, InetAddress.getByName("127.0.0.1"));
            base = "http://127.0.0.1:" + server.getLocalPort();
            worker = new Thread(this::serve, "browser-loopback-fixture");
            worker.setDaemon(true);
            worker.start();
        }

        private void serve() {
            while (!server.isClosed()) {
                try (Socket client = server.accept()) {
                    client.setSoTimeout(2000);
                    BufferedReader reader = new BufferedReader(new InputStreamReader(client.getInputStream(),
                            StandardCharsets.US_ASCII));
                    String line = reader.readLine();
                    if (line == null) continue;
                    String header;
                    do { header = reader.readLine(); } while (header != null && !header.isEmpty());
                    if (line.startsWith("GET /start ")) {
                        send(client, "302 Found", "Location: /page?q=local-test#section\r\n", "");
                    } else {
                        send(client, "200 OK", "Content-Type: text/html; charset=UTF-8\r\n",
                                "<!doctype html><meta name=viewport content='width=device-width'><title>Fixture</title><p>Merhaba.</p>");
                    }
                } catch (IOException ignored) {
                    if (server.isClosed()) return;
                }
            }
        }

        private static void send(Socket client, String status, String headers, String body) throws IOException {
            byte[] data = body.getBytes(StandardCharsets.UTF_8);
            client.getOutputStream().write(("HTTP/1.1 " + status + "\r\n" + headers + "Content-Length: "
                    + data.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
            client.getOutputStream().write(data);
            client.getOutputStream().flush();
        }

        @Override public void close() throws IOException { server.close(); }
    }
}
