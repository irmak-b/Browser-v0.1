import SwiftUI
import WebKit
#if DEBUG
import os
#endif

@main struct BrowserCoreApp: App {
    @StateObject private var browser = Browser()
    #if DEBUG
    init() {
        os_log("BrowserCore app initializer reached", log: OSLog(subsystem: "com.browsercore.mobile", category: "startup"), type: .default)
        DebugProbe.reset()
        UserDefaults.standard.set(DebugProbe.enabled ? "smoke-present" : "smoke-absent", forKey: "filterSmokeStartup")
        UserDefaults.standard.synchronize()
    }
    #endif
    var body: some Scene {
        WindowGroup {
            BrowserScreen(browser: browser).task {
                #if DEBUG
                if DebugProbe.enabled {
                    DebugProbe.log("task-start")
                    UserDefaults.standard.set("task-start", forKey: "filterSmokeStartup")
                    UserDefaults.standard.synchronize()
                }
                #endif
                await browser.filters.prepare()
            }
        }
    }
}
struct WebContainer: UIViewRepresentable {
    let webView: WKWebView
    func makeUIView(context: Context) -> WKWebView { webView }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
struct BrowserScreen: View {
    @ObservedObject var browser: Browser
    @State private var showTabs = false
    @State private var showBookmarks = false
    @State private var showHistory = false
    @State private var showDatabase = false
    @AppStorage("persona") private var persona = "creational"
    var body: some View {
        VStack(spacing: 0) {
            if let tab = browser.active { TabScreen(tab: tab, browser: browser).id(tab.id) }
            HStack {
                if let active = browser.active { NavigationButtons(tab: active, back: true) }
                Spacer()
                if let active = browser.active { NavigationButtons(tab: active, back: false) }
                Spacer()
                Button { browser.addTab() } label: { Image(systemName: "plus").frame(minWidth: 44, minHeight: 44) }.accessibilityLabel("Yeni sekme")
                Spacer()
                Button { showTabs = true } label: { Label("\(browser.tabs.count)", systemImage: "square.on.square").frame(minWidth: 44, minHeight: 44) }.accessibilityLabel("Sekmeler")
                Spacer()
                Menu {
                    Button("Yer imleri") { showBookmarks = true }
                    Button("Geçmiş (oturum)") { showHistory = true }
                    Button("Veritabanını gör") { showDatabase = true }
                    Menu("Görünüm") {
                        Button("Yaratıcı") { persona = "creational" }
                        Button("Güvenlik") { persona = "cyber" }
                        Button("Geliştirici") { persona = "developer" }
                    }
                    Button("Kapalı sekmeyi aç") { browser.reopen() }.disabled(browser.closed.isEmpty)
                    Button(filterLabel) { browser.toggleFilter() }.disabled(browser.active?.view?.url?.host == nil || browser.filters.preparing)
                    Button("Sayfayı paylaş") { if let u = browser.active?.view?.url { share(u) } }
                } label: { Image(systemName: "line.3.horizontal") }
            }.font(.title3).padding(.horizontal, 24).padding(.vertical, 12)
        }
        .sheet(isPresented: $showTabs) { NavigationStack { List { ForEach(browser.tabs) { tab in HStack { Button(tab.title) { browser.selected = tab.id; showTabs = false }; Spacer(); Button(role: .destructive) { browser.close(tab) } label: { Image(systemName: "xmark.circle") }.buttonStyle(.borderless) } } }.navigationTitle("Sekmeler").toolbar { Button("Bitti") { showTabs = false } } } }
        .sheet(isPresented: $showBookmarks) { BookmarkScreen(browser: browser) }
        .sheet(isPresented: $showDatabase) { DatabaseScreen() }
        .sheet(isPresented: $showHistory) { NavigationStack { List(browser.history) { item in Button { browser.addTab(item.url); showHistory = false } label: { VStack(alignment: .leading) { Text(item.title); Text(item.url).font(.caption).foregroundColor(.secondary) } } }.navigationTitle("Geçmiş · oturum").toolbar { Button("Temizle") { browser.history.removeAll() }; Button("Bitti") { showHistory = false } } } }
        .onAppear {
            #if DEBUG
            DebugProbe.log("screen-appear")
            #endif
        }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.didReceiveMemoryWarningNotification)) { _ in browser.reclaim(pressure: true) }
        .tint(persona == "cyber" ? .green : (persona == "developer" ? .blue : .purple))
        .alert("Browser Core", isPresented: Binding(get: { browser.notice != nil }, set: { if !$0 { browser.notice = nil } })) { Button("Tamam") { browser.notice = nil } } message: { Text(browser.notice ?? "") }
    }
    private var filterLabel: String {
        guard let host = browser.active?.view?.url?.host?.lowercased() else { return "Site reklam filtresi" }
        return browser.disabledHosts.contains(host) ? "Bu sitede filtreyi aç" : "Bu sitede filtreyi kapat"
    }
    private func share(_ url: URL) { guard let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first, let controller = scene.windows.first(where: { $0.isKeyWindow })?.rootViewController else { return }; let activity = UIActivityViewController(activityItems: [url], applicationActivities: nil); activity.popoverPresentationController?.sourceView = controller.view; controller.present(activity, animated: true) }
}
struct NavigationButtons: View {
    @ObservedObject var tab: Tab
    let back: Bool
    var body: some View {
        Button { if back { tab.view?.goBack() } else { tab.view?.goForward() } } label: {
            Image(systemName: back ? "chevron.left" : "chevron.right").frame(minWidth: 44, minHeight: 44)
        }.disabled(back ? !tab.canBack : !tab.canForward)
         .accessibilityLabel(back ? "Geri" : "İleri")
    }
}
struct TabScreen: View {
    @ObservedObject var tab: Tab
    @ObservedObject var browser: Browser
    @ObservedObject var filters: FilterStore
    @State private var input = ""
    @State private var find = ""
    @FocusState private var addressFocused: Bool
    @State private var showFind = false
    @AppStorage("persona") private var persona = "creational"
    init(tab: Tab, browser: Browser) { self.tab = tab; self.browser = browser; self.filters = browser.filters }
    var body: some View {
        VStack(spacing: 0) {
            HStack {
                TextField("Adres veya arama", text: $input).focused($addressFocused).textInputAutocapitalization(.never).autocorrectionDisabled().keyboardType(.webSearch).submitLabel(.go).onSubmit { addressFocused = false; tab.navigate(input) }
                Button { if tab.loading { tab.view?.stopLoading() } else { tab.view?.reload() } } label: { Image(systemName: tab.loading ? "xmark" : "arrow.clockwise") }
                Menu {
                    Button("Sayfada bul") { showFind.toggle() }
                    Button("Medya oynatma durumu") { tab.showMediaStatus() }.disabled(tab.view == nil)
                    Button("İndirmeleri iptal et (\(tab.downloads.count))") { tab.cancelDownloads() }.disabled(tab.downloads.isEmpty)
                    Button(tab.keepAwake ? "Sekmeyi korumayı kaldır" : "Sekmeyi açık tut") { tab.keepAwake.toggle(); browser.reclaim() }
                    Button(tab.muted ? "Sayfa medyasının sesini aç" : "Sayfa medyasını sessize al") {
                        tab.toggleDocumentMute()
                    }.disabled(tab.view == nil)
                    Button("Yakınlaştır") { tab.view?.pageZoom = min((tab.view?.pageZoom ?? 1) + 0.1, 3) }
                    Button("Uzaklaştır") { tab.view?.pageZoom = max((tab.view?.pageZoom ?? 1) - 0.1, 0.5) }
                    Button("Yakınlığı sıfırla") { tab.view?.pageZoom = 1 }
                    Button("Yer imi ekle") { if let url = tab.view?.url?.absoluteString, Address.direct(url) != nil { browser.saveBookmarks(browser.bookmarks + [Bookmark(title: tab.title, url: url)]) } }.disabled(tab.view?.url == nil)
                } label: { Image(systemName: "ellipsis.circle") }
            }.padding(10).background(.thinMaterial)
            if showFind { HStack { TextField("Sayfada bul", text: $find).onSubmit { search(false) }; Button("Önceki") { search(true) }; Button("Sonraki") { search(false) }; Button("Kapat") { showFind = false } }.font(.caption).padding(8) }
            if let web = tab.view { WebContainer(webView: web).id(ObjectIdentifier(web)) }
            else { Spacer(); VStack(spacing: 12) { PersonaImage(name: persona); Text(filters.error ?? (filters.ready ? "Adres veya arama girin" : (tab.pendingURL == nil ? "Reklam filtreleri hazırlanıyor…" : "Filtreler hazırlanıyor; adresiniz ardından açılacak."))) }.padding(); Spacer() }
        }
        .confirmationDialog(tab.downloadPrompt ?? "İndirme", isPresented: Binding(get: { tab.downloadPrompt != nil }, set: { if !$0 && tab.downloadPrompt != nil { tab.respondToDownload(false) } }), titleVisibility: .visible) {
            Button("İndir") { tab.respondToDownload(true) }
            Button("İptal", role: .cancel) { tab.respondToDownload(false) }
        }
        .confirmationDialog(tab.mediaPrompt ?? "Site izni", isPresented: Binding(get: { tab.mediaPrompt != nil }, set: { if !$0 && tab.mediaPrompt != nil { tab.respondToMedia(false) } }), titleVisibility: .visible) {
            Button("İzin ver") { tab.respondToMedia(true) }
            Button("Reddet", role: .cancel) { tab.respondToMedia(false) }
        }
        .onAppear { input = tab.address; tab.loadPendingIfActive() }
        .onChange(of: filters.ready) { if $0 { tab.loadPendingIfActive() } }
        .onChange(of: tab.address) { if !addressFocused { input = $0 } }
        .alert("Browser Core", isPresented: Binding(get: { tab.message != nil }, set: { if !$0 { tab.message = nil } })) { Button("Tamam") { tab.message = nil } } message: { Text(tab.message ?? "") }
    }
    func search(_ backwards: Bool) { let config = WKFindConfiguration(); config.backwards = backwards; config.wraps = true; tab.view?.find(find, configuration: config) { _ in } }
}
struct BookmarkScreen: View {
    @ObservedObject var browser: Browser
    @Environment(\.dismiss) var dismiss
    @State private var edited: Bookmark?
    @State private var deleting: Bookmark?
    @State private var adding = false
    var body: some View { NavigationStack { List { ForEach(browser.bookmarks) { item in HStack { Button { browser.addTab(item.url); dismiss() } label: { VStack(alignment: .leading) { Text(item.title); Text(item.url).font(.caption).foregroundColor(.secondary).lineLimit(1) } }; Spacer(); Button("Düzenle") { edited = item }.buttonStyle(.borderless); Button(role: .destructive) { deleting = item } label: { Image(systemName: "trash") }.buttonStyle(.borderless) } } }.navigationTitle("Yer imleri").toolbar { Button("Ekle") { adding = true }; Button("Bitti") { dismiss() } }.sheet(item: $edited) { BookmarkEditor(browser: browser, bookmark: $0) }.sheet(isPresented: $adding) { BookmarkEditor(browser: browser, bookmark: Bookmark(title: "", url: "https://"), isNew: true) }.alert("Yer imi silinsin mi?", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } })) { Button("Sil", role: .destructive) { if let id = deleting?.id { browser.saveBookmarks(browser.bookmarks.filter { $0.id != id }) }; deleting = nil }; Button("İptal", role: .cancel) { deleting = nil } } } }
}
struct BookmarkEditor: View {
    @ObservedObject var browser: Browser
    @Environment(\.dismiss) var dismiss
    let bookmark: Bookmark
    let isNew: Bool
    @State private var title: String
    @State private var url: String
    init(browser: Browser, bookmark: Bookmark, isNew: Bool = false) { self.browser = browser; self.bookmark = bookmark; self.isNew = isNew; _title = State(initialValue: bookmark.title); _url = State(initialValue: bookmark.url) }
    var body: some View { NavigationStack { Form { TextField("Başlık", text: $title); TextField("HTTP(S) adresi", text: $url).textInputAutocapitalization(.never).autocorrectionDisabled() }.navigationTitle("Yer imini düzenle").toolbar { Button("İptal") { dismiss() }; Button("Kaydet") { guard let parsed = Address.direct(url), ["http", "https"].contains(parsed.scheme?.lowercased() ?? ""), url.count <= 8192, title.count <= 256 else { return }; var copy = browser.bookmarks; if isNew { copy.append(Bookmark(title: title, url: parsed.absoluteString)) } else if let i = copy.firstIndex(where: { $0.id == bookmark.id }) { copy[i].title = title; copy[i].url = parsed.absoluteString }; browser.saveBookmarks(copy); dismiss() } } } }
}

struct PersonaImage: View {
    let name: String
    var body: some View {
        let safe = ["creational", "cyber", "developer"].contains(name) ? name : "creational"
        let url = Bundle.module.url(forResource: safe + "_h", withExtension: "png") ?? Bundle.module.url(forResource: safe + "_h", withExtension: "png", subdirectory: "FilterData")
        if let url, let image = UIImage(contentsOfFile: url.path) {
            Image(uiImage: image).resizable().scaledToFit().frame(width: 120, height: 120).accessibilityLabel("Browser Core karakteri")
        } else { Image(systemName: "globe").font(.largeTitle) }
    }
}

/// Deliberately disconnected adapter; no credentials, network, or local data writes.
private enum DatabaseAdapter {
    static func fetchDatabaseRecords() -> [String]? { nil }
    static func addDatabaseRecord(_ value: String) -> Bool { false }
}
struct DatabaseScreen: View {
    @Environment(\.dismiss) var dismiss
    @State private var value = ""
    @State private var message = "Bağlı değil. Gerçek veritabanı entegrasyonu bekleniyor."
    var body: some View {
        NavigationStack {
            Form {
                Section("Durum") { Text(message); Text("Kasa ve eklentiler henüz kullanılamıyor.").foregroundColor(.secondary) }
                Section("Bağlantı noktası") {
                    Button("Kayıtları getir") { message = DatabaseAdapter.fetchDatabaseRecords() == nil ? "Bağlı değil; kayıtlar getirilemedi." : "Kayıtlar alındı." }
                    TextField("Örnek kayıt", text: $value)
                    Button("Ekle") { message = DatabaseAdapter.addDatabaseRecord(value) ? "Kayıt eklendi." : "Bağlı değil; kayıt eklenmedi." }
                }
            }.navigationTitle("Veritabanı").toolbar { Button("Bitti") { dismiss() } }
        }
    }
}
