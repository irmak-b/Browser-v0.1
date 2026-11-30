package dev.browsercore.mobile;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.text.InputType;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.webkit.WebBackForwardList;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;

import androidx.webkit.ScriptHandler;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;

public final class BrowserActivity extends Activity {
    private static final int MAX_TABS = 24;
    private static final int MAX_VIEWS = 4;
    private static final String PREFS = "browser_settings";
    private static final String FILTER_EXEMPTIONS = "filter_exemptions";
    private static final int MAX_EXEMPTIONS = 256;

    record MainRequest(WebView view, String address, String method, long at) {}

    static final class Tab {
        String url;
        String title = "";
        String started;
        String committed;
        String error;
        String eventId;
        WebView web;
        ScriptHandler youtubeRegistration;
        Bundle suspended;
        PopupIntent popupIntent;
        long epoch;
        long lastUsed;
        boolean loading;
        boolean finishedDocument;
        boolean stopped;
        boolean muted;
        boolean suppressVisit;
        boolean unresponsive;
        boolean usedMedia;
        boolean keepAwake;
        boolean nativeMute;
        int textZoom = 100;
        volatile String requestHost = "";
        volatile MainRequest mainRequest;
        final AtomicInteger blocked = new AtomicInteger();

        Tab(String url, boolean muted) {
            this.url = url;
            this.muted = muted;
        }
    }

    private final List<Tab> tabs = new ArrayList<>();
    final BrowserRecords records = new BrowserRecords();
    final Set<String> popupOrigins = new HashSet<>();

    private BrowserScreen screen;
    private BrowserPanels panels;
    private SharedPreferences preferences;
    private SitePermissions permissions;
    private FrameLayout holder;
    private FrameLayout fullOverlay;
    private android.webkit.WebChromeClient.CustomViewCallback fullCallback;
    private Tab fullOwner;
    private EditText address;
    private Button back;
    private Button forward;
    private Button reload;
    private Button site;
    private Button switcher;
    private LinearLayout root;
    private LinearLayout shell;
    private LinearLayout findBar;
    private ProgressBar progress;
    private Tab current;
    private boolean filtersReady;
    private volatile FilterRules filters;
    private String youtubeScript = "";
    private volatile Set<String> exemptions = Collections.emptySet();
    private boolean resumed;
    private boolean disposed;
    private AlertDialog popupDialog;
    private WebView popupView;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        preferences = getSharedPreferences(PREFS, MODE_PRIVATE);
        exemptions = Collections.unmodifiableSet(new HashSet<>(
                preferences.getStringSet(FILTER_EXEMPTIONS, Collections.emptySet())));
        screen = new BrowserScreen(this, preferences.getString("theme", "creational"));
        panels = new BrowserPanels(this);
        permissions = new SitePermissions(this);
        restoreTabs(saved);
        createUi();
        BundledFilters.load(getApplicationContext().getAssets()).whenComplete((loaded, failure) -> runOnUiThread(() -> {
            if (disposed) return;
            if (loaded != null) {
                filters = loaded.rules();
                youtubeScript = loaded.youtube();
            }
            filtersReady = true;
            if (current.url != null && current.web == null && current.error == null) openWeb(current);
            updateToolbar();
        }));
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::systemBack);
        }
        select(current);
    }

    private void restoreTabs(Bundle saved) {
        if (saved != null) {
            ArrayList<String> urls = saved.getStringArrayList("tabs");
            boolean[] muted = saved.getBooleanArray("mute");
            if (urls != null) {
                for (int i = 0; i < Math.min(urls.size(), MAX_TABS); i++) {
                    Tab tab = new Tab(UrlPolicy.site(urls.get(i)), muted != null && i < muted.length && muted[i]);
                    tab.suppressVisit = true;
                    tabs.add(tab);
                }
            }
        }
        if (tabs.isEmpty()) tabs.add(new Tab(null, false));
        int index = saved == null ? 0 : saved.getInt("current");
        current = tabs.get(Math.max(0, Math.min(index, tabs.size() - 1)));
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        ArrayList<String> urls = new ArrayList<>();
        boolean[] muted = new boolean[tabs.size()];
        for (int i = 0; i < tabs.size(); i++) {
            Tab tab = tabs.get(i);
            urls.add(UrlPolicy.historyUrl(tab.url));
            muted[i] = tab.muted;
        }
        out.putStringArrayList("tabs", urls);
        out.putBooleanArray("mute", muted);
        out.putInt("current", tabs.indexOf(current));
    }

    private void createUi() {
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setFocusableInTouchMode(true);
        shell = new LinearLayout(this);
        shell.setOrientation(LinearLayout.VERTICAL);
        root.addView(shell, new LinearLayout.LayoutParams(-1, -1));
        LinearLayout top = screen.row();
        top.setPadding(dp(4), dp(4), dp(4), 0);
        site = screen.control("ⓘ", "Site bilgisi", () -> panels.site(current));
        address = new EditText(this);
        address.setId(R.id.address_bar);
        address.setSaveEnabled(false);
        address.setSingleLine(true);
        address.setSelectAllOnFocus(true);
        address.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        address.setImeOptions(EditorInfo.IME_ACTION_GO | EditorInfo.IME_FLAG_NO_EXTRACT_UI
                | EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
        address.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        address.setHint("Adres veya arama");
        address.setTextSize(16);
        address.setPadding(dp(12), 0, dp(12), 0);
        address.setOnEditorActionListener((text, action, event) -> {
            if (action != EditorInfo.IME_ACTION_GO && (event == null
                    || event.getKeyCode() != KeyEvent.KEYCODE_ENTER || event.getAction() != KeyEvent.ACTION_UP)) return false;
            String url = UrlPolicy.address(text.getText().toString());
            if (url == null) {
                address.setError("Geçerli bir adres veya arama girin.");
                return true;
            }
            hideKeyboard();
            root.requestFocus();
            navigate(current, url);
            return true;
        });
        reload = screen.control("↻", "Yenile", () -> {
            if (current.loading) stop();
            else reload(false);
        });
        top.addView(site, screen.hit());
        top.addView(address, new LinearLayout.LayoutParams(0, dp(48), 1f));
        top.addView(reload, screen.hit());
        shell.addView(top, new LinearLayout.LayoutParams(-1, -2));
        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        shell.addView(progress, new LinearLayout.LayoutParams(-1, dp(3)));
        holder = new FrameLayout(this);
        shell.addView(holder, new LinearLayout.LayoutParams(-1, 0, 1f));

        LinearLayout bottom = screen.row();
        back = screen.control("‹", "Geri", () -> navigateHistory(-1));
        forward = screen.control("›", "İleri", () -> navigateHistory(1));
        switcher = screen.control("1", "Sekmeler", panels::tabs);
        switcher.setId(R.id.tab_switcher);
        Button add = screen.control("+", "Yeni sekme", () -> openTab(null, false));
        Button menu = screen.control("⋯", "Tarayıcı menüsü", panels::menu);
        menu.setId(R.id.more_menu);
        for (Button item : Arrays.asList(back, forward, switcher, add, menu)) {
            bottom.addView(item, new LinearLayout.LayoutParams(0, dp(52), 1f));
        }
        shell.addView(bottom, new LinearLayout.LayoutParams(-1, -2));

        FrameLayout layout = new FrameLayout(this);
        layout.addView(root, new FrameLayout.LayoutParams(-1, -1));
        fullOverlay = new FrameLayout(this);
        fullOverlay.setBackgroundColor(Color.BLACK);
        fullOverlay.setVisibility(View.GONE);
        layout.addView(fullOverlay, new FrameLayout.LayoutParams(-1, -1));
        layout.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                android.graphics.Insets keyboard = insets.getInsets(WindowInsets.Type.ime());
                root.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, keyboard.bottom));
                android.graphics.Insets cutout = insets.getInsets(WindowInsets.Type.displayCutout());
                fullOverlay.setPadding(cutout.left, cutout.top, cutout.right, cutout.bottom);
            } else {
                root.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                        insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            }
            return insets;
        });
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        setContentView(layout);
        applyTheme();
        root.requestFocus();
    }

    BrowserScreen screen() { return screen; }
    Tab current() { return current; }
    List<Tab> tabs() { return new ArrayList<>(tabs); }
    boolean alive() { return !disposed; }
    boolean owns(Tab tab, WebView view) { return !disposed && tab.web == view && tabs.contains(tab); }
    boolean interactive(Tab tab, WebView view) {
        return owns(tab, view) && tab == current && resumed && !isFinishing();
    }
    boolean filterAvailable() { return filters != null; }

    void openTab(String url, boolean muted) {
        if (tabs.size() >= MAX_TABS) {
            toast("24 sekme sınırına ulaşıldı.");
            return;
        }
        Tab tab = new Tab(url, muted);
        tabs.add(tab);
        select(tab);
    }

    void reopenTab() {
        if (tabs.size() >= MAX_TABS) {
            toast("24 sekme sınırına ulaşıldı.");
            return;
        }
        BrowserRecords.ClosedTab closed = records.takeClosed();
        if (closed == null) toast("Yeniden açılacak sekme yok.");
        else openTab(closed.url(), closed.muted());
    }

    void closeTab(Tab tab) {
        if (!tabs.contains(tab)) return;
        records.close(tab.url, tab.muted);
        int index = tabs.indexOf(tab);
        if (tab == current) invalidateDialogs();
        tabs.remove(tab);
        release(tab, false, false);
        if (tabs.isEmpty()) tabs.add(new Tab(null, false));
        if (current == tab) select(tabs.get(Math.min(index, tabs.size() - 1)));
        else updateToolbar();
    }

    void select(Tab tab) {
        if (tab == null || !tabs.contains(tab)) return;
        if (current != tab) {
            exitFullScreen();
            invalidateDialogs();
            closeFind();
            current.popupIntent = null;
            if (current.web != null) current.web.onPause();
        }
        current = tab;
        tab.lastUsed = SystemClock.elapsedRealtime();
        if (address.hasFocus()) hideKeyboard();
        address.clearFocus();
        address.setError(null);
        showCurrent();
        if (filtersReady && tab.url != null && tab.web == null && tab.error == null) openWeb(tab);
        if (resumed && tab.web != null) tab.web.onResume();
        updateToolbar();
        enforceViewLimit();
    }

    private void openWeb(Tab tab) {
        if (!filtersReady || tab.url == null || tab.web != null) return;
        tab.requestHost = UrlPolicy.host(tab.url);
        if (shouldBlock(tab.url, tab.requestHost)) {
            tab.blocked.set(1);
            tab.error = "Adres reklam filtresi tarafından engellendi.";
            showCurrent();
            updateToolbar();
            return;
        }
        try {
            tab.web = BrowserWeb.create(this, tab);
            tab.nativeMute = BrowserWeb.setNativeMute(tab.web, tab.muted);
            registerYoutubeScript(tab);
            if (tab == current) showCurrent();
            Bundle snapshot = tab.suspended;
            tab.suspended = null;
            WebBackForwardList restored = snapshot == null ? null : tab.web.restoreState(snapshot);
            if (restored == null || restored.getCurrentItem() == null) tab.web.loadUrl(tab.url);
            else tab.web.reload();
            if (!resumed || tab != current) tab.web.onPause();
        } catch (RuntimeException unavailable) {
            release(tab, false, false);
            tab.error = "Android System WebView başlatılamadı.";
            if (tab == current) showCurrent();
        }
    }

    void navigate(Tab tab, String address) {
        String url = UrlPolicy.site(address);
        if (url == null || !tabs.contains(tab)) return;
        if (tab == current) invalidateDialogs();
        exitFullScreen();
        tab.url = url;
        tab.error = null;
        tab.stopped = false;
        tab.suppressVisit = false;
        tab.requestHost = UrlPolicy.host(url);
        if (shouldBlock(url, tab.requestHost)) {
            tab.blocked.set(1);
            tab.error = "Adres reklam filtresi tarafından engellendi.";
            release(tab, false, false);
        } else if (tab.web == null) {
            tab.suspended = null;
            openWeb(tab);
        } else {
            tab.web.loadUrl(url);
        }
        if (tab == current) showCurrent();
        updateToolbar();
    }

    private void navigateHistory(int offset) {
        if (current.web != null && current.web.canGoBackOrForward(offset)) {
            invalidateDialogs();
            current.stopped = false;
            current.web.goBackOrForward(offset);
        }
    }

    void reload(boolean hard) {
        if (current.url == null && current.web == null) return;
        if (current.web == null || current.error != null) {
            navigate(current, current.url);
            return;
        }
        invalidateDialogs();
        current.stopped = false;
        current.suppressVisit = false;
        if (hard) {
            current.web.getSettings().setCacheMode(android.webkit.WebSettings.LOAD_NO_CACHE);
            current.web.setTag(Boolean.TRUE);
        }
        current.web.reload();
    }

    private void stop() {
        if (current.web == null) return;
        invalidateDialogs();
        current.stopped = true;
        current.loading = false;
        current.epoch++;
        current.web.stopLoading();
        BrowserWeb.restoreCache(current.web);
        updateToolbar();
    }

    private void release(Tab tab, boolean keepHistory, boolean rendererGone) {
        WebView view = tab.web;
        if (view == null) return;
        if (fullOwner == tab) exitFullScreen();
        tab.web = null;
        tab.popupIntent = null;
        tab.youtubeRegistration = null;
        tab.nativeMute = false;
        tab.mainRequest = null;
        tab.loading = false;
        tab.usedMedia = false;
        tab.epoch++;
        if (keepHistory) {
            Bundle saved = new Bundle();
            if (view.saveState(saved) != null) {
                tab.suspended = saved;
                tab.suppressVisit = true;
            }
        }
        if (view.getParent() instanceof ViewGroup parent) parent.removeView(view);
        if (!rendererGone) {
            view.stopLoading();
            view.setWebChromeClient(null);
            view.setDownloadListener(null);
        }
        view.destroy();
    }

    private void enforceViewLimit() {
        while (tabs.stream().filter(tab -> tab.web != null).count() > MAX_VIEWS) {
            Tab oldest = tabs.stream().filter(tab -> tab != current && tab.web != null && !tab.keepAwake)
                    .min(Comparator.<Tab>comparingInt(tab -> tab.loading || tab.usedMedia ? 1 : 0)
                            .thenComparingLong(tab -> tab.lastUsed)).orElse(null);
            if (oldest == null) return;
            release(oldest, true, false);
        }
    }

    private void showCurrent() {
        View view = current.web;
        if (current.error != null) {
            view = screen.message("Sayfa açılamadı", current.error, "Tekrar dene", () -> reload(false));
        } else if (current.unresponsive) {
            view = screen.message("Sayfa yanıt vermiyor", "Sekmeyi yeniden oluşturabilir veya sayfanın yanıtını bekleyebilirsin.",
                    "Sekmeyi yeniden aç", () -> {
                        Tab tab = current;
                        release(tab, false, false);
                        tab.unresponsive = false;
                        navigate(tab, tab.url);
                    });
        } else if (view == null) {
            view = current.url == null ? screen.home(this::focusAddress, panels::bookmarks)
                    : screen.message("Sayfa hazırlanıyor", "Reklam kuralları açılıyor.", null, null);
        }
        if (holder.getChildCount() == 1 && holder.getChildAt(0) == view) return;
        holder.removeAllViews();
        if (view.getParent() instanceof ViewGroup parent) parent.removeView(view);
        holder.addView(view, new FrameLayout.LayoutParams(-1, -1));
    }

    private void updateToolbar() {
        if (address == null || disposed) return;
        if (!address.hasFocus()) address.setText(current.url == null ? "" : current.url);
        String marked = "ⓘ";
        if (current.url != null && (current.url.startsWith("http:") || current.error != null)) marked = "!";
        else if (current.committed != null) marked = "●";
        site.setText(marked);
        String siteDescription = "Site bilgisi";
        if (current.error != null) siteDescription += ", bağlantı başarısız";
        else if (current.url != null && current.url.startsWith("http:")) siteDescription += ", şifrelenmemiş bağlantı";
        site.setContentDescription(siteDescription);
        back.setEnabled(current.web != null && current.web.canGoBack());
        forward.setEnabled(current.web != null && current.web.canGoForward());
        reload.setEnabled(current.web != null || current.url != null);
        reload.setText(current.loading ? "×" : "↻");
        reload.setContentDescription(current.loading ? "Durdur" : "Yenile");
        switcher.setText(String.format(Locale.getDefault(), "%d", tabs.size()));
        switcher.setContentDescription("Sekmeler, " + tabs.size() + " açık");
        progress.setVisibility(current.loading ? View.VISIBLE : View.INVISIBLE);
    }

    void onLoadStarted(Tab tab, WebView view, String url) {
        if (!owns(tab, view) || url == null || tab.stopped) return;
        if (tab == current) invalidateDialogs();
        tab.epoch++;
        tab.url = url;
        tab.started = url;
        tab.committed = null;
        tab.popupIntent = null;
        tab.finishedDocument = false;
        tab.error = null;
        tab.loading = true;
        tab.usedMedia = false;
        tab.requestHost = UrlPolicy.host(url);
        tab.eventId = BrowserRecords.newEvent();
        applyYoutubeFallback(tab, view, url);
        if (tab == current) {
            progress.setProgress(5);
            showCurrent();
            updateToolbar();
        }
    }

    void onLoadCommitted(Tab tab, WebView view, String url) {
        if (!owns(tab, view) || tab.stopped || url == null || tab.error != null) return;
        if (!UrlPolicy.sameDocument(url, UrlPolicy.site(view.getUrl()))) return;
        tab.url = url;
        tab.committed = url;
        tab.requestHost = UrlPolicy.host(url);
        applyYoutubeFallback(tab, view, url);
        BrowserWeb.applyPageTools(view, cssFor(tab.requestHost), tab.muted && !tab.nativeMute);
        recordIfComplete(tab);
        if (tab == current) updateToolbar();
    }

    void onLoadFinished(Tab tab, WebView view, String url) {
        if (!owns(tab, view) || tab.stopped || !UrlPolicy.sameDocument(url, UrlPolicy.site(view.getUrl()))
                || !UrlPolicy.sameDocument(url, tab.committed) && !UrlPolicy.sameDocument(url, tab.started)) return;
        tab.loading = false;
        tab.finishedDocument = true;
        if (tab.error == null) {
            tab.url = UrlPolicy.site(view.getUrl());
            tab.requestHost = UrlPolicy.host(tab.url);
            if (tab.committed == null) applyYoutubeFallback(tab, view, tab.url);
            BrowserWeb.applyPageTools(view, cssFor(tab.requestHost), tab.muted && !tab.nativeMute);
            recordIfComplete(tab);
        }
        BrowserWeb.restoreCache(view);
        if (tab == current) updateToolbar();
    }

    private void recordIfComplete(Tab tab) {
        if (!tab.finishedDocument || tab.committed == null || tab.error != null
                || !UrlPolicy.sameDocument(tab.committed, tab.url)) return;
        if (!tab.suppressVisit && tab.eventId != null) records.visit(tab.eventId, tab.url, System.currentTimeMillis());
        tab.suppressVisit = false;
        tab.eventId = null;
    }

    void onLocationChanged(Tab tab, WebView view, String url) {
        if (owns(tab, view) && !tab.stopped && url != null
                && UrlPolicy.sameDocument(url, UrlPolicy.site(view.getUrl()))) {
            tab.url = url;
            if (tab == current) updateToolbar();
        }
    }

    void onLoadError(Tab tab, WebView view, String url, String error) {
        if (!owns(tab, view) || tab.stopped || url == null
                || !(UrlPolicy.sameDocument(url, tab.url) || UrlPolicy.sameDocument(url, UrlPolicy.site(view.getUrl())))) return;
        tab.error = error;
        tab.loading = false;
        BrowserWeb.restoreCache(view);
        if (tab == current) {
            invalidateDialogs();
            showCurrent();
            updateToolbar();
        }
    }

    void onPolicyBlock(Tab tab, WebView view, String url) {
        if (!owns(tab, view) || tab.stopped) return;
        tab.url = url;
        tab.requestHost = UrlPolicy.host(url);
        tab.stopped = true;
        tab.loading = false;
        tab.eventId = null;
        tab.error = "Adres reklam filtresi tarafından engellendi.";
        tab.blocked.updateAndGet(count -> Math.max(1, count));
        BrowserWeb.restoreCache(view);
        if (tab == current) {
            invalidateDialogs();
            showCurrent();
            updateToolbar();
        }
    }

    void onHttpFailure(Tab tab, WebView view, String url) {
        if (owns(tab, view) && UrlPolicy.sameDocument(url, tab.url)) tab.eventId = null;
    }

    void onDownloadTakenOver(Tab tab, WebView view) {
        if (!owns(tab, view)) return;
        tab.url = UrlPolicy.site(view.getUrl());
        tab.loading = false;
        tab.stopped = true;
        tab.eventId = null;
        BrowserWeb.restoreCache(view);
        if (tab == current) updateToolbar();
    }

    void onRendererGone(Tab tab, WebView view) {
        if (!owns(tab, view)) return;
        if (tab == current) invalidateDialogs();
        release(tab, false, true);
        tab.unresponsive = false;
        tab.error = "WebView işlemi kapandı. Sekmeyi tekrar açabilirsin.";
        if (tab == current) {
            showCurrent();
            updateToolbar();
        }
    }

    void onUnresponsive(Tab tab, WebView view, boolean state) {
        if (!owns(tab, view) || tab.unresponsive == state) return;
        tab.unresponsive = state;
        if (tab == current) {
            if (state) exitFullScreen();
            showCurrent();
        }
    }

    void onProgress(Tab tab, WebView view, int value) {
        if (interactive(tab, view) && tab.loading && !tab.stopped) progress.setProgress(value);
    }

    void resetFilterCount(Tab tab) { tab.blocked.set(0); }

    boolean filterEnabled(String host) {
        return filters != null && !host.isEmpty() && !exemptions.contains(host);
    }

    boolean shouldBlock(String url, String siteHost) {
        return shouldBlockHost(UrlPolicy.host(url), siteHost);
    }

    boolean shouldBlockHost(String host, String siteHost) {
        FilterRules rules = filters;
        return rules != null && !exemptions.contains(siteHost) && rules.blocks(host);
    }

    private String cssFor(String siteHost) {
        FilterRules rules = filters;
        return rules == null || exemptions.contains(siteHost) ? "" : rules.css(siteHost);
    }

    private void registerYoutubeScript(Tab tab) {
        if (tab.youtubeRegistration != null) {
            BrowserWeb.removeEarlyScript(tab.youtubeRegistration);
            tab.youtubeRegistration = null;
        }
        if (youtubeScript.isEmpty()) return;
        Set<String> origins = new HashSet<>();
        for (String host : YoutubePolicy.HOSTS) {
            if (filterEnabled(host)) origins.add("https://" + host);
        }
        tab.youtubeRegistration = BrowserWeb.registerEarlyScript(tab.web, youtubeScript, origins);
    }

    private void applyYoutubeFallback(Tab tab, WebView view, String url) {
        if (tab.youtubeRegistration != null || youtubeScript.isEmpty() || url == null || !url.startsWith("https:")) return;
        String host = UrlPolicy.host(url);
        if (UrlPolicy.origin(url).equals("https://" + host) && filterEnabled(host)
                && YoutubePolicy.HOSTS.contains(host)) {
            view.evaluateJavascript(youtubeScript, null);
        }
    }

    void setFilterForCurrent(boolean enabled) {
        String host = UrlPolicy.host(current.url);
        if (host.isEmpty() || filters == null) return;
        HashSet<String> next = new HashSet<>(exemptions);
        if (enabled) next.remove(host);
        else if (next.size() < MAX_EXEMPTIONS) next.add(host);
        else {
            toast("Reklam filtresi istisna sınırına ulaşıldı.");
            return;
        }
        exemptions = Collections.unmodifiableSet(next);
        preferences.edit().putStringSet(FILTER_EXEMPTIONS, next).apply();
        if (YoutubePolicy.HOSTS.contains(host)) {
            for (Tab tab : tabs) if (tab.web != null) registerYoutubeScript(tab);
        }
        resetFilterCount(current);
        reload(false);
    }

    void setMuted() {
        current.muted = !current.muted;
        if (current.web != null && !BrowserWeb.setNativeMute(current.web, current.muted)) {
            BrowserWeb.applyPageTools(current.web, cssFor(current.requestHost), current.muted);
        }
    }

    void setZoom(int delta) {
        if (current.web == null) return;
        current.textZoom = delta == 0 ? 100 : Math.min(200, Math.max(60, current.textZoom + delta));
        current.web.getSettings().setTextZoom(current.textZoom);
        toast("Metin: %" + current.textZoom);
    }

    void openFind() {
        if (current.web == null || current.error != null || findBar != null) return;
        WebView view = current.web;
        findBar = screen.row();
        EditText query = new EditText(this);
        query.setSingleLine(true);
        query.setHint("Sayfada bul");
        query.setImeOptions(EditorInfo.IME_ACTION_SEARCH);
        TextView count = screen.label("", 13);
        view.setFindListener((at, total, complete) -> {
            if (complete && findBar != null && current.web == view) count.setText(total == 0 ? "0" : (at + 1) + "/" + total);
        });
        query.addTextChangedListener(new SimpleTextListener(text -> {
            if (text.isEmpty()) {
                view.clearMatches();
                count.setText("");
            } else if (text.length() <= 256) {
                view.findAllAsync(text);
            }
        }));
        query.setOnEditorActionListener((text, action, event) -> {
            if (action != EditorInfo.IME_ACTION_SEARCH) return false;
            view.findNext(true);
            hideKeyboard();
            return true;
        });
        findBar.addView(query, new LinearLayout.LayoutParams(0, dp(48), 1f));
        findBar.addView(count);
        findBar.addView(screen.control("↑", "Önceki eşleşme", () -> view.findNext(false)), screen.hit());
        findBar.addView(screen.control("↓", "Sonraki eşleşme", () -> view.findNext(true)), screen.hit());
        findBar.addView(screen.control("×", "Aramayı kapat", this::closeFind), screen.hit());
        shell.addView(findBar, 2, new LinearLayout.LayoutParams(-1, -2));
        query.requestFocus();
        ((InputMethodManager) getSystemService(INPUT_METHOD_SERVICE)).showSoftInput(query, InputMethodManager.SHOW_IMPLICIT);
    }

    private void closeFind() {
        if (findBar == null) return;
        hideKeyboard();
        if (current.web != null) {
            current.web.setFindListener(null);
            current.web.clearMatches();
        }
        shell.removeView(findBar);
        findBar = null;
    }

    boolean showFullScreen(Tab tab, WebView view, View content, android.webkit.WebChromeClient.CustomViewCallback done) {
        if (!interactive(tab, view) || fullCallback != null) return false;
        closeFind();
        hideKeyboard();
        fullCallback = done;
        fullOwner = tab;
        fullOverlay.addView(content, new FrameLayout.LayoutParams(-1, -1));
        Button exit = screen.control("×", "Tam ekrandan çık", this::exitFullScreen);
        exit.setTextColor(Color.WHITE);
        exit.setBackgroundColor(0x88000000);
        FrameLayout.LayoutParams position = new FrameLayout.LayoutParams(dp(48), dp(48), Gravity.TOP | Gravity.END);
        fullOverlay.addView(exit, position);
        root.setVisibility(View.GONE);
        fullOverlay.setVisibility(View.VISIBLE);
        setBarsVisible(false);
        return true;
    }

    void exitFullScreen() {
        if (fullCallback == null) return;
        android.webkit.WebChromeClient.CustomViewCallback callback = fullCallback;
        fullCallback = null;
        fullOwner = null;
        fullOverlay.removeAllViews();
        fullOverlay.setVisibility(View.GONE);
        root.setVisibility(View.VISIBLE);
        setBarsVisible(true);
        callback.onCustomViewHidden();
    }

    void hideFullScreen(Tab tab, WebView view) {
        if (fullOwner == tab && owns(tab, view)) exitFullScreen();
    }

    private void setBarsVisible(boolean visible) {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller == null) return;
            if (visible) controller.show(WindowInsets.Type.systemBars());
            else {
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                controller.hide(WindowInsets.Type.systemBars());
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(visible ? 0
                    : View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        }
    }

    boolean startPopup(Tab tab, WebView owner, boolean userGesture, android.os.Message transport) {
        PopupIntent intent = tab.popupIntent;
        tab.popupIntent = null;
        if (!userGesture || !interactive(tab, owner) || popupView != null || popupDialog != null
                || tab.committed == null || fullCallback != null) return false;
        String origin = UrlPolicy.origin(tab.committed);
        long epoch = tab.epoch;
        popupView = BrowserWeb.popupTarget(this, transport, (collector, url) ->
                receivePopup(tab, owner, collector, origin, epoch, url, intent));
        WebView pending = popupView;
        root.postDelayed(() -> {
            if (popupView == pending && pending != null) discardPopupView();
        }, 4_000);
        return popupView != null;
    }

    private void receivePopup(Tab tab, WebView owner, WebView collector, String origin, long epoch, String url,
                              PopupIntent intent) {
        if (popupView != collector) return;
        discardPopupView();
        if (!interactive(tab, owner) || tab.epoch != epoch || url == null
                || shouldBlock(url, tab.requestHost)) return;
        Runnable open = () -> {
            if (interactive(tab, owner) && tab.epoch == epoch && !shouldBlock(url, tab.requestHost)) openTab(url, false);
        };
        if (popupOrigins.contains(origin) || intent != null && intent.matches(url, SystemClock.uptimeMillis(), epoch)) {
            open.run();
            return;
        }
        AlertDialog prompt = new AlertDialog.Builder(this).setTitle("Yeni sekme isteği")
                .setMessage(origin + "\n→ " + UrlPolicy.origin(url))
                .setNegativeButton("Reddet", null)
                .setNeutralButton("Bu oturumda izin ver", (dialog, which) -> {
                    if (interactive(tab, owner) && tab.epoch == epoch && popupOrigins.size() < 128) popupOrigins.add(origin);
                    open.run();
                })
                .setPositiveButton("Bir kez aç", (dialog, which) -> open.run()).create();
        prompt.setOnDismissListener(dialog -> {
            if (popupDialog == prompt) popupDialog = null;
        });
        popupDialog = prompt;
        prompt.show();
    }

    private void discardPopupView() {
        WebView view = popupView;
        popupView = null;
        if (view != null) {
            view.stopLoading();
            view.destroy();
        }
    }

    void onPopupRendererGone(WebView view) {
        if (popupView == view) popupView = null;
        view.destroy();
    }

    SitePermissions permissions() { return permissions; }

    void offerDownload(Tab tab, WebView view, DownloadQueue.Offer offer) {
        if (interactive(tab, view) && offer != null) panels.offerDownload(tab, view, offer);
        else if (interactive(tab, view)) toast("Yalnız boyutu bilinen doğrudan GET indirmeleri desteklenir.");
    }

    void pageMenu(Tab tab, WebView view, String url) {
        if (interactive(tab, view) && url != null) panels.pageMenu(url);
    }

    private void invalidateDialogs() {
        permissions.invalidate();
        discardPopupView();
        if (popupDialog != null) popupDialog.dismiss();
        panels.dismissDownloadPrompt();
    }

    void setKeepAwake(Tab tab) {
        if (tab.web == null && !tab.keepAwake) return;
        if (!tab.keepAwake && tabs.stream().filter(item -> item.keepAwake).count() >= MAX_VIEWS - 1) {
            toast("Aynı anda en çok üç sekmeye uyutma istisnası verilebilir.");
            return;
        }
        tab.keepAwake = !tab.keepAwake;
    }

    void changeTheme(String theme) {
        preferences.edit().putString("theme", theme).apply();
        screen.apply(theme);
        applyTheme();
        if (current.web == null) showCurrent();
    }

    private void applyTheme() {
        root.setBackgroundColor(screen.surface());
        address.setTextColor(screen.ink());
        address.setHintTextColor(screen.ink());
        address.setBackground(screen.pill());
        progress.setProgressTintList(android.content.res.ColorStateList.valueOf(screen.accent()));
        for (int i = 0; i < shell.getChildCount(); i++) {
            if (!(shell.getChildAt(i) instanceof LinearLayout group)) continue;
            for (int j = 0; j < group.getChildCount(); j++) {
                if (group.getChildAt(j) instanceof Button button) button.setTextColor(screen.controlColors());
            }
        }
    }

    void focusAddress() {
        address.requestFocus();
        address.selectAll();
        ((InputMethodManager) getSystemService(INPUT_METHOD_SERVICE)).showSoftInput(address, InputMethodManager.SHOW_IMPLICIT);
    }

    private void hideKeyboard() {
        ((InputMethodManager) getSystemService(INPUT_METHOD_SERVICE)).hideSoftInputFromWindow(root.getWindowToken(), 0);
    }

    private void systemBack() {
        if (fullCallback != null) exitFullScreen();
        else if (findBar != null) closeFind();
        else if (address.hasFocus()) {
            hideKeyboard();
            root.requestFocus();
            updateToolbar();
        } else if (current.web != null && current.web.canGoBack()) navigateHistory(-1);
        else if (tabs.size() > 1) closeTab(current);
        else finish();
    }

    @SuppressWarnings("deprecation")
    @SuppressLint("GestureBackNavigation")
    @Override public void onBackPressed() {
        // Android 13+ enters through OnBackInvokedDispatcher registered in onCreate.
        if (Build.VERSION.SDK_INT < 33) systemBack();
        else super.onBackPressed();
    }

    @Override public boolean onKeyUp(int key, KeyEvent event) {
        if (key == KeyEvent.KEYCODE_ESCAPE && (fullCallback != null || findBar != null)) {
            systemBack();
            return true;
        }
        if (event.isCtrlPressed()) {
            switch (key) {
                case KeyEvent.KEYCODE_L -> focusAddress();
                case KeyEvent.KEYCODE_T -> { if (event.isShiftPressed()) reopenTab(); else openTab(null, false); }
                case KeyEvent.KEYCODE_W -> closeTab(current);
                case KeyEvent.KEYCODE_R -> reload(event.isShiftPressed());
                case KeyEvent.KEYCODE_F -> openFind();
                case KeyEvent.KEYCODE_EQUALS, KeyEvent.KEYCODE_PLUS -> setZoom(10);
                case KeyEvent.KEYCODE_MINUS -> setZoom(-10);
                case KeyEvent.KEYCODE_0 -> setZoom(0);
                default -> { return super.onKeyUp(key, event); }
            }
            return true;
        }
        return super.onKeyUp(key, event);
    }

    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        if (current.web != null) current.web.onResume();
        permissions.resume();
    }

    @Override protected void onPause() {
        resumed = false;
        dismissTransientPrompts();
        if (current.web != null) current.web.onPause();
        super.onPause();
    }

    private void dismissTransientPrompts() {
        discardPopupView();
        if (popupDialog != null) popupDialog.dismiss();
        panels.dismissDownloadPrompt();
        permissions.pause();
    }

    @Override public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (level >= android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW) {
            for (Tab tab : tabs) {
                if (tab != current && !tab.loading && !tab.usedMedia && !tab.keepAwake) release(tab, true, false);
            }
        }
    }

    @Override protected void onDestroy() {
        disposed = true;
        exitFullScreen();
        invalidateDialogs();
        panels.close();
        for (Tab tab : tabs) release(tab, false, false);
        super.onDestroy();
    }

    @Override public void onRequestPermissionsResult(int request, String[] names, int[] grants) {
        super.onRequestPermissionsResult(request, names, grants);
        permissions.result(request);
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        panels.activityResult(request, result, data);
    }

    int dp(int value) { return screen.dp(value); }
    void toast(String message) { Toast.makeText(this, message, Toast.LENGTH_SHORT).show(); }
}
