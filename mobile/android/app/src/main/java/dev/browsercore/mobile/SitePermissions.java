package dev.browsercore.mobile;

import android.Manifest;
import android.app.AlertDialog;
import android.content.pm.PackageManager;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.WebView;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

final class SitePermissions {
    private static final int REQUEST = 72;
    private final BrowserActivity activity;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final Map<String, Long> recentlyPrompted = new HashMap<>();
    private Pending pending;

    private static final class Pending {
        final BrowserActivity.Tab tab;
        final WebView view;
        final String origin;
        final long epoch;
        final List<String> androidPermissions;
        final Consumer<Boolean> reply;
        final PermissionRequest media;
        AlertDialog dialog;
        Runnable deadline;
        boolean osPrompt;
        boolean osResult;

        Pending(BrowserActivity.Tab tab, WebView view, String origin, List<String> androidPermissions,
                Consumer<Boolean> reply, PermissionRequest media) {
            this.tab = tab;
            this.view = view;
            this.origin = origin;
            this.epoch = tab.epoch;
            this.androidPermissions = androidPermissions;
            this.reply = reply;
            this.media = media;
        }
    }

    SitePermissions(BrowserActivity activity) { this.activity = activity; }

    void media(BrowserActivity.Tab tab, WebView view, PermissionRequest request) {
        List<String> labels = new ArrayList<>();
        List<String> os = new ArrayList<>();
        String[] resources = request.getResources();
        if (resources == null || resources.length == 0 || resources.length > 2) {
            request.deny();
            return;
        }
        for (String resource : resources) {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) {
                labels.add("kamera");
                os.add(Manifest.permission.CAMERA);
            } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) {
                labels.add("mikrofon");
                os.add(Manifest.permission.RECORD_AUDIO);
            } else {
                request.deny();
                return;
            }
        }
        String origin = trustedOrigin(request.getOrigin().toString());
        request(new Pending(tab, view, origin, os, granted -> {
            if (granted) {
                tab.usedMedia = true;
                request.grant(resources);
            } else {
                request.deny();
            }
        }, request), String.join(" ve ", labels));
    }

    void location(BrowserActivity.Tab tab, WebView view, String origin, GeolocationPermissions.Callback callback) {
        request(new Pending(tab, view, trustedOrigin(origin),
                java.util.Collections.singletonList(Manifest.permission.ACCESS_COARSE_LOCATION),
                granted -> callback.invoke(origin, granted, false), null), "yaklaşık konum");
    }

    private void request(Pending candidate, String ability) {
        long now = SystemClock.elapsedRealtime();
        recentlyPrompted.values().removeIf(expiry -> expiry <= now);
        if (pending != null || !isValid(candidate) || recentlyPrompted.containsKey(candidate.origin)
                || recentlyPrompted.size() >= 128) {
            candidate.reply.accept(false);
            return;
        }
        recentlyPrompted.put(candidate.origin, now + 2_000);
        pending = candidate;
        AlertDialog dialog = new AlertDialog.Builder(activity).setTitle("Site izni")
                .setMessage(candidate.origin + "\n" + ability + " erişimi")
                .setNegativeButton("Reddet", (d, which) -> finish(candidate, false, true))
                .setPositiveButton("Bir kez izin ver", (d, which) -> requestAndroidPermissions(candidate))
                .create();
        candidate.dialog = dialog;
        dialog.setOnCancelListener(d -> finish(candidate, false, true));
        candidate.deadline = () -> finish(candidate, false, true);
        ui.postDelayed(candidate.deadline, 30_000);
        dialog.show();
    }

    private void requestAndroidPermissions(Pending candidate) {
        if (!isValid(candidate)) {
            finish(candidate, false, true);
            return;
        }
        String[] missing = candidate.androidPermissions.stream()
                .filter(value -> activity.checkSelfPermission(value) != PackageManager.PERMISSION_GRANTED)
                .toArray(String[]::new);
        if (missing.length == 0) {
            finish(candidate, true, true);
        } else {
            candidate.osPrompt = true;
            activity.requestPermissions(missing, REQUEST);
        }
    }

    void result(int code) {
        if (code != REQUEST || pending == null || !pending.osPrompt) return;
        pending.osResult = true;
        resume();
    }

    void resume() {
        Pending candidate = pending;
        if (candidate == null || !candidate.osResult || !activity.interactive(candidate.tab, candidate.view)) return;
        boolean granted = candidate.androidPermissions.stream()
                .allMatch(value -> activity.checkSelfPermission(value) == PackageManager.PERMISSION_GRANTED);
        finish(candidate, granted, true);
    }

    void pause() {
        if (pending != null && !pending.osPrompt) invalidate();
    }

    void mediaCancelled(PermissionRequest request) {
        if (pending != null && pending.media == request) finish(pending, false, false);
    }

    void locationCancelled(WebView view) {
        if (pending != null && pending.media == null && pending.view == view) finish(pending, false, false);
    }

    void invalidate() {
        if (pending != null) finish(pending, false, true);
    }

    private void finish(Pending candidate, boolean allow, boolean reply) {
        if (pending != candidate) return;
        pending = null;
        ui.removeCallbacks(candidate.deadline);
        if (candidate.dialog != null) candidate.dialog.dismiss();
        if (reply) {
            boolean granted = allow && isValid(candidate);
            if (!granted) recentlyPrompted.put(candidate.origin, SystemClock.elapsedRealtime() + 15_000);
            candidate.reply.accept(granted);
        }
    }

    private boolean isValid(Pending candidate) {
        return candidate.origin != null && activity.interactive(candidate.tab, candidate.view)
                && candidate.tab.epoch == candidate.epoch && candidate.tab.error == null
                && candidate.origin.equals(trustedOrigin(candidate.tab.committed))
                && candidate.origin.equals(trustedOrigin(candidate.view.getUrl()));
    }

    private static String trustedOrigin(String address) {
        String url = UrlPolicy.site(address);
        return url != null && url.startsWith("https:") ? UrlPolicy.origin(url) : null;
    }
}
