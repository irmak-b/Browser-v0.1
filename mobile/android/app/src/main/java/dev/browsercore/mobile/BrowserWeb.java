package dev.browsercore.mobile;

import android.annotation.SuppressLint;
import android.graphics.Bitmap;
import android.net.http.SslError;
import android.os.Message;
import android.os.SystemClock;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SafeBrowsingResponse;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebViewRenderProcess;
import android.webkit.WebViewRenderProcessClient;

import androidx.webkit.ScriptHandler;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.util.Collections;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.BiConsumer;

final class BrowserWeb {
    private BrowserWeb() {}

    @SuppressLint({"SetJavaScriptEnabled", "ClickableViewAccessibility"})
    static WebView create(BrowserActivity owner, BrowserActivity.Tab tab) {
        WebView.setWebContentsDebuggingEnabled(false);
        WebView view = new WebView(owner);
        WebSettings settings = view.getSettings();
        secure(settings);
        settings.setJavaScriptEnabled(true); // Remote content has no native JavaScript interface.
        settings.setDomStorageEnabled(true);
        settings.setGeolocationEnabled(true);
        settings.setSupportMultipleWindows(true);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setSupportZoom(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setTextZoom(tab.textZoom);
        CookieManager.getInstance().setAcceptThirdPartyCookies(view, false);
        view.setWebViewClient(new PageClient(owner, tab));
        view.setWebChromeClient(new ChromeClient(owner, tab, view));
        view.setWebViewRenderProcessClient(new WebViewRenderProcessClient() {
            @Override public void onRenderProcessUnresponsive(WebView web, WebViewRenderProcess renderer) {
                owner.onUnresponsive(tab, web, true);
            }

            @Override public void onRenderProcessResponsive(WebView web, WebViewRenderProcess renderer) {
                owner.onUnresponsive(tab, web, false);
            }
        });
        view.setDownloadListener((url, agent, disposition, mime, length) -> {
            BrowserActivity.MainRequest request = tab.mainRequest;
            String address = UrlPolicy.site(url);
            boolean direct = request != null && request.view() == view && address != null
                    && UrlPolicy.sameDocument(address, request.address())
                    && "GET".equals(request.method()) && SystemClock.elapsedRealtime() - request.at() <= 30_000;
            owner.offerDownload(tab, view, direct ? DownloadQueue.offer(address, disposition, mime, length) : null);
            owner.onDownloadTakenOver(tab, view);
        });
        view.setOnLongClickListener(unused -> {
            WebView.HitTestResult hit = view.getHitTestResult();
            int type = hit.getType();
            if (type != WebView.HitTestResult.SRC_ANCHOR_TYPE && type != WebView.HitTestResult.IMAGE_TYPE) return false;
            String url = UrlPolicy.site(hit.getExtra());
            if (url == null) return false;
            owner.pageMenu(tab, view, url);
            return true;
        });
        view.setOnTouchListener(new LinkTouch(tab, view));
        return view;
    }

    private static final class LinkTouch implements View.OnTouchListener {
        private final BrowserActivity.Tab tab;
        private final WebView web;
        private final int slop;
        private boolean tracked;
        private float downX;
        private float downY;

        LinkTouch(BrowserActivity.Tab tab, WebView web) {
            this.tab = tab;
            this.web = web;
            slop = ViewConfiguration.get(web.getContext()).getScaledTouchSlop();
        }

        @Override public boolean onTouch(View view, MotionEvent event) {
            int action = event.getActionMasked();
            if (action == MotionEvent.ACTION_DOWN) {
                tab.popupIntent = null;
                downX = event.getX();
                downY = event.getY();
                tracked = true;
            } else if (action == MotionEvent.ACTION_CANCEL || action == MotionEvent.ACTION_POINTER_DOWN
                    || Math.abs(event.getX() - downX) > slop || Math.abs(event.getY() - downY) > slop) {
                tracked = false;
            } else if (action == MotionEvent.ACTION_UP && tracked) {
                tracked = false;
                WebView.HitTestResult hit = web.getHitTestResult();
                if (hit.getType() == WebView.HitTestResult.SRC_ANCHOR_TYPE
                        && event.getEventTime() - event.getDownTime() <= ViewConfiguration.getLongPressTimeout()) {
                    String target = UrlPolicy.site(hit.getExtra());
                    if (target != null) tab.popupIntent = new PopupIntent(target, SystemClock.uptimeMillis(), tab.epoch);
                }
            }
            return false; // WebView retains native click, scroll and accessibility handling.
        }
    }

    @SuppressWarnings("deprecation")
    private static void secure(WebSettings settings) {
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSafeBrowsingEnabled(true);
    }

    static void restoreCache(WebView view) {
        if (Boolean.TRUE.equals(view.getTag())) {
            view.setTag(null);
            view.getSettings().setCacheMode(WebSettings.LOAD_DEFAULT);
        }
    }

    static ScriptHandler registerEarlyScript(WebView view, String source, Set<String> allowedOrigins) {
        if (allowedOrigins.isEmpty() || !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return null;
        return WebViewCompat.addDocumentStartJavaScript(view, source, allowedOrigins);
    }

    static void removeEarlyScript(ScriptHandler handler) {
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) handler.remove();
    }

    static boolean setNativeMute(WebView view, boolean muted) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.MUTE_AUDIO)) return false;
        WebViewCompat.setAudioMuted(view, muted);
        return true;
    }

    static void applyPageTools(WebView view, String css, boolean muted) {
        String origin = UrlPolicy.origin(UrlPolicy.site(view.getUrl()));
        if (origin == null) return;
        boolean previousMute = Boolean.TRUE.equals(view.getTag(R.id.page_tools_injected));
        if (css.isEmpty() && !muted && !previousMute) return;
        String script = String.format(Locale.ROOT, """
                (() => {
                  if (location.origin !== %s || !document.documentElement) return;
                  const css = %s;
                  const styleId = 'browsercore-mobile-cosmetics';
                  let style = document.getElementById(styleId);
                  if (css && !style) {
                    style = document.createElement('style');
                    style.id = styleId;
                    (document.head || document.documentElement).appendChild(style);
                  }
                  if (style && style.tagName === 'STYLE') {
                    if (css) style.textContent = css; else style.remove();
                  }
                  const key = Symbol.for('browsercore-mobile-media');
                  let audio = window[key];
                  if (%s) {
                    if (!audio) {
                      const prior = new WeakMap();
                      const mute = node => {
                        if (!(node instanceof HTMLMediaElement)) return;
                        if (!prior.has(node)) prior.set(node, node.muted);
                        node.muted = true;
                      };
                      const onPlay = event => mute(event.target);
                      audio = { mute, prior, onPlay };
                      window[key] = audio;
                      document.addEventListener('play', onPlay, true);
                    }
                    document.querySelectorAll('audio,video').forEach(audio.mute);
                  } else if (audio) {
                    document.removeEventListener('play', audio.onPlay, true);
                    document.querySelectorAll('audio,video').forEach(node => {
                      if (audio.prior.has(node)) node.muted = audio.prior.get(node);
                    });
                    delete window[key];
                  }
                })();
                """, JSONObject.quote(origin), JSONObject.quote(css), muted);
        view.evaluateJavascript(script, null);
        view.setTag(R.id.page_tools_injected, muted);
    }

    static WebView popupTarget(BrowserActivity owner, Message message, BiConsumer<WebView, String> target) {
        if (!(message.obj instanceof WebView.WebViewTransport transport)) return null;
        WebView collector = new WebView(owner);
        WebSettings settings = collector.getSettings();
        secure(settings);
        settings.setBlockNetworkLoads(true);
        settings.setJavaScriptEnabled(false);
        settings.setGeolocationEnabled(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(collector, false);
        AtomicBoolean used = new AtomicBoolean();
        View decor = owner.getWindow().getDecorView();
        collector.setWebViewClient(new WebViewClient() {
            private void report(WebResourceRequest request) {
                if (request.isForMainFrame() && "GET".equals(request.getMethod()) && !request.isRedirect()) {
                    String url = UrlPolicy.site(request.getUrl().toString());
                    if (url != null && used.compareAndSet(false, true)) {
                        decor.post(() -> target.accept(collector, url));
                    }
                }
            }

            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                report(request);
                return true;
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                report(request);
                return blocked();
            }

            @Override public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                handler.cancel();
            }

            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                owner.onPopupRendererGone(view);
                return true;
            }
        });
        transport.setWebView(collector);
        message.sendToTarget();
        return collector;
    }

    private static WebResourceResponse blocked() {
        return new WebResourceResponse("text/plain", "utf-8", 403, "Blocked",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private static final class PageClient extends WebViewClient {
        private final BrowserActivity owner;
        private final BrowserActivity.Tab tab;

        PageClient(BrowserActivity owner, BrowserActivity.Tab tab) {
            this.owner = owner;
            this.tab = tab;
        }

        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (!owner.owns(tab, view)) return true;
            String address = UrlPolicy.site(request.getUrl().toString());
            if (!request.isForMainFrame()) {
                String scheme = request.getUrl().getScheme();
                return address == null && !"about".equals(scheme) && !"data".equals(scheme) && !"blob".equals(scheme);
            }
            if (address == null || tab.stopped && request.isRedirect()) return true;
            String host = UrlPolicy.host(address);
            if (owner.shouldBlock(address, host) || (request.isRedirect() && owner.shouldBlock(address, tab.requestHost))) {
                owner.onPolicyBlock(tab, view, address);
                return true;
            }
            tab.stopped = false;
            if (!UrlPolicy.sameDocument(tab.url, address)) owner.resetFilterCount(tab);
            tab.requestHost = host;
            return false;
        }

        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            String scheme = request.getUrl().getScheme();
            if (!"http".equals(scheme) && !"https".equals(scheme)) return request.isForMainFrame() ? blocked() : null;
            String host;
            String siteHost;
            if (request.isForMainFrame()) {
                String address = UrlPolicy.site(request.getUrl().toString());
                if (address == null) return blocked();
                tab.mainRequest = new BrowserActivity.MainRequest(view, address,
                        request.getMethod(), SystemClock.elapsedRealtime());
                host = UrlPolicy.host(address);
                siteHost = host;
            } else {
                String rawHost = request.getUrl().getHost();
                if (rawHost == null || !owner.filterEnabled(tab.requestHost)) return null;
                // Chromium canonicalizes request hosts. DNS may retain a final root dot.
                host = rawHost.toLowerCase(Locale.ROOT);
                if (host.endsWith(".")) host = host.substring(0, host.length() - 1);
                siteHost = tab.requestHost;
            }
            if (!owner.shouldBlockHost(host, siteHost)) return null;
            tab.blocked.updateAndGet(count -> Math.min(999, count + 1));
            return blocked();
        }

        @Override public void onPageStarted(WebView view, String url, Bitmap icon) {
            String address = UrlPolicy.site(url);
            if (address == null) {
                view.stopLoading();
                return;
            }
            owner.onLoadStarted(tab, view, address);
        }

        @Override public void onPageCommitVisible(WebView view, String url) {
            owner.onLoadCommitted(tab, view, UrlPolicy.site(url));
        }

        @Override public void onPageFinished(WebView view, String url) {
            owner.onLoadFinished(tab, view, UrlPolicy.site(url));
        }

        @Override public void doUpdateVisitedHistory(WebView view, String url, boolean reload) {
            owner.onLocationChanged(tab, view, UrlPolicy.site(url));
        }

        @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) owner.onLoadError(tab, view, UrlPolicy.site(request.getUrl().toString()),
                    "Bağlantı kurulamadı. Adresi ve ağ bağlantısını kontrol et.");
        }

        @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
            if (!request.isForMainFrame()) return;
            String url = UrlPolicy.site(request.getUrl().toString());
            if (url != null && owner.shouldBlock(url, UrlPolicy.host(url))) owner.onPolicyBlock(tab, view, url);
            else owner.onHttpFailure(tab, view, url);
        }

        @Override public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
            handler.cancel();
            owner.onLoadError(tab, view, UrlPolicy.site(error.getUrl()), "Bu sitenin TLS sertifikası doğrulanamadı.");
        }

        @Override public void onSafeBrowsingHit(WebView view, WebResourceRequest request, int threat, SafeBrowsingResponse response) {
            response.backToSafety(false);
            if (request.isForMainFrame()) owner.onLoadError(tab, view, UrlPolicy.site(request.getUrl().toString()),
                    "Android Güvenli Tarama bu adresi engelledi.");
        }

        @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            owner.onRendererGone(tab, view);
            return true;
        }
    }

    private static final class ChromeClient extends WebChromeClient {
        private final BrowserActivity owner;
        private final BrowserActivity.Tab tab;
        private final WebView view;

        ChromeClient(BrowserActivity owner, BrowserActivity.Tab tab, WebView view) {
            this.owner = owner;
            this.tab = tab;
            this.view = view;
        }

        @Override public void onProgressChanged(WebView view, int progress) { owner.onProgress(tab, view, progress); }

        @Override public void onReceivedTitle(WebView web, String title) {
            if (owner.owns(tab, web) && title != null) tab.title = Bookmarks.cleanTitle(title);
        }

        @Override public boolean onCreateWindow(WebView view, boolean dialog, boolean userGesture, Message transport) {
            return owner.startPopup(tab, view, userGesture, transport);
        }

        @Override public void onPermissionRequest(PermissionRequest request) {
            owner.permissions().media(tab, view, request);
        }

        @Override public void onPermissionRequestCanceled(PermissionRequest request) {
            owner.permissions().mediaCancelled(request);
        }

        @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
            owner.permissions().location(tab, view, origin, callback);
        }

        @Override public void onGeolocationPermissionsHidePrompt() { owner.permissions().locationCancelled(view); }

        @Override public void onShowCustomView(View content, CustomViewCallback done) {
            if (!owner.showFullScreen(tab, view, content, done)) done.onCustomViewHidden();
        }

        @Override public void onHideCustomView() { owner.hideFullScreen(tab, view); }

        @Override public boolean onJsAlert(WebView web, String url, String message, android.webkit.JsResult result) {
            result.cancel();
            return true;
        }

        @Override public boolean onJsConfirm(WebView web, String url, String message, android.webkit.JsResult result) {
            result.cancel();
            return true;
        }

        @Override public boolean onJsPrompt(WebView web, String url, String message, String value, android.webkit.JsPromptResult result) {
            result.cancel();
            return true;
        }
    }
}
