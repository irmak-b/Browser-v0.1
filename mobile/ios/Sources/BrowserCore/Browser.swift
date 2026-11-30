import SwiftUI
import WebKit
import CryptoKit
#if DEBUG
import os
#endif

struct Bookmark: Codable, Identifiable { var id = UUID(); var title: String; var url: String }
struct Visit: Identifiable { let id = UUID(); let title: String; let url: String }

@MainActor final class FilterStore: ObservableObject {
    @Published var ready = false
    @Published var error: String?
    @Published var preparing = false
    var lists: [WKContentRuleList] = []
    var youtubeSource: String?
    private var basePaths: [URL] = []
    private var youtubeScripts: [String] = []
    private var identifiers: [String] = []
    #if DEBUG
    private var smoke: FilterSmoke?
    #endif

    #if DEBUG
    func debugStatus(_ message: String) {
        guard DebugProbe.enabled else { return }
        DebugProbe.log(message)
        var entries = UserDefaults.standard.stringArray(forKey: "filterSmokeStatus") ?? []
        entries.append(message)
        UserDefaults.standard.set(Array(entries.suffix(100)), forKey: "filterSmokeStatus")
        UserDefaults.standard.synchronize()
    }
    #endif
    static func validHost(_ value: String) -> Bool {
        !value.isEmpty && value.count <= 253 && value.utf8.allSatisfy { (97...122).contains($0) || (48...57).contains($0) || $0 == 45 || $0 == 46 }
    }
    func prepare() async {
        #if DEBUG
        os_log("BrowserCore filter preparation entered", log: OSLog(subsystem: "com.browsercore.mobile", category: "startup"), type: .default)
        #endif
        guard !ready, !preparing else { return }
        preparing = true
        defer { preparing = false }
        #if DEBUG
        if DebugProbe.enabled {
            UserDefaults.standard.set([], forKey: "filterSmokeStatus")
            UserDefaults.standard.synchronize()
            debugStatus("prepare-start")
        }
        #endif
        do {
            let urls = (Bundle.module.urls(forResourcesWithExtension: "json", subdirectory: nil) ?? []) + (Bundle.module.urls(forResourcesWithExtension: "json", subdirectory: "FilterData") ?? [])
            let paths = urls.filter { $0.lastPathComponent.hasPrefix("blocker-") }.sorted { $0.lastPathComponent < $1.lastPathComponent }
            guard !paths.isEmpty, let youtube = urls.first(where: { $0.lastPathComponent == "youtube-early.json" }) else { throw CocoaError(.fileReadNoSuchFile) }
            #if DEBUG
            debugStatus("resources-\(paths.count)")
            #endif
            basePaths = paths
            let youtubeData = try await Task.detached { try Data(contentsOf: youtube) }.value
            youtubeScripts = try JSONDecoder().decode([String].self, from: youtubeData)
            guard youtubeScripts.count == 5 else { throw CocoaError(.fileReadCorruptFile) }
            let hosts = Set((UserDefaults.standard.stringArray(forKey: "disabledHosts") ?? []).filter(Self.validHost).prefix(32))
            try await compile(hosts: hosts)
            ready = true
            #if DEBUG
            os_log("BrowserCore filter preparation finished", log: OSLog(subsystem: "com.browsercore.mobile", category: "startup"), type: .default)
            if DebugProbe.enabled {
                smoke = FilterSmoke(store: self)
                smoke?.start()
            }
            #endif
        } catch {
            #if DEBUG
            os_log("BrowserCore filter preparation failed", log: OSLog(subsystem: "com.browsercore.mobile", category: "startup"), type: .error)
            let ns = error as NSError
            debugStatus("prepare-error \(ns.domain) \(ns.code)")
            #endif
            self.error = "Reklam filtreleri hazırlanamadı. Sayfa yüklemesi durduruldu."
        }
    }
    func rebuild(hosts: Set<String>) async -> Bool {
        guard ready, !preparing, hosts.count <= 32, hosts.allSatisfy(Self.validHost) else { return false }
        preparing = true
        defer { preparing = false }
        do { try await compile(hosts: hosts); return true } catch {
            #if DEBUG
            let ns = error as NSError
            debugStatus("rebuild-error \(ns.domain) \(ns.code)")
            #endif
            return false
        }
    }
    private func compile(hosts: Set<String>) async throws {
        let sortedHosts = hosts.sorted()
        let paths = basePaths
        let store = WKContentRuleListStore.default()!
        var next: [WKContentRuleList] = []
        var nextIdentifiers: [String] = []
        for (index, path) in paths.enumerated() {
            #if DEBUG
            let started = Date()
            debugStatus("chunk-\(index + 1)-start")
            #endif
            #if DEBUG
            let addFixtureRule = DebugProbe.enabled && path.lastPathComponent == "blocker-cosmetics-000.json"
            let addFixtureNetworkRule = DebugProbe.enabled && path.lastPathComponent == "blocker-network-000.json"
            #else
            let addFixtureRule = false
            let addFixtureNetworkRule = false
            #endif
            let data = try await Task.detached {
                let data = try Data(contentsOf: path)
                guard !sortedHosts.isEmpty || addFixtureRule || addFixtureNetworkRule else { return data }
                guard var rules = try JSONSerialization.jsonObject(with: data) as? [[String: Any]] else { throw CocoaError(.fileReadCorruptFile) }
                if addFixtureRule {
                    // Match the exact shipped DonanımHaber rule; clone it only for this loopback fixture.
                    guard let source = rules.first(where: { rule in
                        guard let trigger = rule["trigger"] as? [String: Any],
                              let action = rule["action"] as? [String: Any],
                              let domains = trigger["if-domain"] as? [String] else { return false }
                        return domains.contains("*donanimhaber.com") && action["type"] as? String == "css-display-none"
                            && action["selector"] as? String == "#ctl21_adCstmYorumUstuAlan"
                    }), var trigger = source["trigger"] as? [String: Any] else { throw CocoaError(.fileReadCorruptFile) }
                    trigger["if-domain"] = ["localhost"]
                    rules.append(["trigger": trigger, "action": source["action"]!])
                }
                if addFixtureNetworkRule {
                    guard let originalAction = rules.first?["action"] as? [String: Any],
                          originalAction["type"] as? String == "block" else { throw CocoaError(.fileReadCorruptFile) }
                    rules.append(["trigger": ["url-filter": "^http://localhost:[0-9]+/blocked\\.png\\?stage="], "action": originalAction])
                }
                if !sortedHosts.isEmpty {
                    let patterns = sortedHosts.map { "^https?://" + $0.replacingOccurrences(of: ".", with: "\\.") + "[/:?#]" }
                    rules.append(["trigger": ["url-filter": ".*", "if-top-url": patterns], "action": ["type": "ignore-previous-rules"]])
                }
                return try JSONSerialization.data(withJSONObject: rules, options: [.sortedKeys])
            }.value
            let hash = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
            let identifier = "browsercore-" + hash
            nextIdentifiers.append(identifier)
            let existing: WKContentRuleList? = await withCheckedContinuation { continuation in
                store.lookUpContentRuleList(forIdentifier: identifier) { list, _ in continuation.resume(returning: list) }
            }
            if let existing {
                next.append(existing)
                #if DEBUG
                debugStatus("chunk-\(index + 1)-cached \(Int(Date().timeIntervalSince(started) * 1000))ms")
                #endif
                continue
            }
            guard let json = String(data: data, encoding: .utf8) else { throw CocoaError(.fileReadInapplicableStringEncoding) }
            let list: WKContentRuleList = try await withCheckedThrowingContinuation { continuation in
                store.compileContentRuleList(forIdentifier: identifier, encodedContentRuleList: json) { list, error in
                    if let list { continuation.resume(returning: list) } else { continuation.resume(throwing: error ?? CocoaError(.fileReadCorruptFile)) }
                }
            }
            next.append(list)
            #if DEBUG
            debugStatus("chunk-\(index + 1)-compiled \(Int(Date().timeIntervalSince(started) * 1000))ms")
            #endif
        }
        let hostJSON = String(data: try JSONEncoder().encode(sortedHosts), encoding: .utf8)!
        let wrapped = youtubeScripts.map { "try{((scriptletGlobals)=>{\($0)\n})(shared);}catch{}" }.joined(separator: "\n")
        let newSource = "(()=>{if(location.protocol!=='https:'||!['youtube.com','www.youtube.com','m.youtube.com'].includes(location.hostname)||\(hostJSON).includes(location.hostname))return;const shared={};\(wrapped)})();"
        let oldIdentifiers = identifiers
        lists = next; identifiers = nextIdentifiers; youtubeSource = newSource
        for id in oldIdentifiers where !nextIdentifiers.contains(id) { store.removeContentRuleList(forIdentifier: id) { _ in } }
    }
}
@MainActor final class Tab: NSObject, ObservableObject, Identifiable, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    let id = UUID()
    weak var owner: Browser?
    @Published var title = "Yeni sekme"
    @Published var address = ""
    @Published var pendingURL: URL?
    @Published var loading = false
    @Published var canBack = false
    @Published var canForward = false
    @Published var message: String?
    @Published var downloadPrompt: String?
    @Published var mediaPrompt: String?
    var mediaDecision: ((WKPermissionDecision) -> Void)?
    var downloadDecision: ((WKNavigationResponsePolicy) -> Void)?
    @Published var downloads: [WKDownload] = []
    var mainRequestIsGet = true
    var startingDownload = false
    var documentGeneration: UInt64 = 0
    var currentNavigation: WKNavigation?
    @Published var keepAwake = false
    @Published var muted = false
    var snapshot: WebTabSnapshot?
    var restoring = false
    var lastUsed: UInt64 = 0
    @Published var view: WKWebView?
    var observations: [NSKeyValueObservation] = []
    var applied = true
    init(owner: Browser) { self.owner = owner }
    func create(restore: Bool = true) -> WKWebView? {
        if let view { return view }
        guard let owner, owner.filters.ready else { message = owner?.filters.error ?? "Filtreler hazırlanıyor."; return nil }
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        if let source = owner.filters.youtubeSource {
            config.userContentController.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: .page))
        }
        TabLifecycle.installScript(on: config.userContentController)
        let v = WKWebView(frame: .zero, configuration: config)
        v.navigationDelegate = self; v.uiDelegate = self
        v.allowsBackForwardNavigationGestures = true
        for list in owner.filters.lists { v.configuration.userContentController.add(list) }
        observations = [v.observe(\.estimatedProgress, options: [.new]) { [weak self] _, _ in Task { @MainActor in self?.refresh() } }, v.observe(\.isLoading, options: [.new]) { [weak self] _, _ in Task { @MainActor in self?.refresh() } }, v.observe(\.title, options: [.new]) { [weak self] _, _ in Task { @MainActor in self?.refresh() } }]
        view = v
        if restore, let saved = snapshot {
            snapshot = nil
            restoring = true
            configure(for: saved.url)
            saved.restore(in: v)
        }
        return v
    }
    func refresh() { guard let v = view else { return }; title = v.title?.isEmpty == false ? v.title! : "Yeni sekme"; address = v.url?.absoluteString ?? ""; loading = v.isLoading; canBack = v.canGoBack; canForward = v.canGoForward }
    func navigate(_ input: String) {
        guard let u = Address.webURL(input) else { message = "Geçersiz adres veya desteklenmeyen protokol."; return }
        guard owner?.filters.ready == true else {
            pendingURL = u
            address = u.absoluteString
            return
        }
        pendingURL = nil
        snapshot = nil; restoring = false
        guard let v = create(restore: false) else { return }
        configure(for: u)
        currentNavigation = v.load(URLRequest(url: u))
    }
    func loadPendingIfActive() {
        guard owner?.selected == id, owner?.filters.ready == true, let url = pendingURL else { return }
        pendingURL = nil
        navigate(url.absoluteString)
    }
    func configure(for url: URL) {
        guard let owner, let v = view else { return }
        let enabled = true
        guard applied != enabled else { return }
        v.configuration.userContentController.removeAllContentRuleLists()
        if enabled { for list in owner.filters.lists { v.configuration.userContentController.add(list) } }
        applied = enabled
    }
    func close() { pendingURL = nil; mediaDecision?(.deny); mediaDecision = nil; mediaPrompt = nil; downloadDecision?(.cancel); downloadDecision = nil; downloadPrompt = nil; for download in downloads { download.cancel(nil) }; downloads.removeAll(); observations.removeAll(); view?.stopLoading(); view?.navigationDelegate = nil; view?.uiDelegate = nil; view?.removeFromSuperview(); view = nil }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let u = action.request.url, Address.direct(u.absoluteString) != nil else { decisionHandler(.cancel); return }
        guard action.targetFrame != nil else { if action.navigationType == .linkActivated { owner?.addTab(u.absoluteString) } else { message = "Açılır pencere engellendi." }; decisionHandler(.cancel); return }
        if action.shouldPerformDownload { message = "İndirme bu sürümde desteklenmiyor."; decisionHandler(.cancel); return }
        if action.targetFrame?.isMainFrame == true { if mediaDecision != nil { respondToMedia(false) }; if downloadDecision != nil { respondToDownload(false) }; mainRequestIsGet = (action.request.httpMethod ?? "GET").uppercased() == "GET"; configure(for: u) }
        decisionHandler(.allow)
    }
    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        guard !response.canShowMIMEType else { decisionHandler(.allow); return }
        let size = response.response.expectedContentLength
        guard view === webView, owner?.selected == id, response.isForMainFrame, mainRequestIsGet, let url = response.response.url,
              Address.direct(url.absoluteString) != nil, size > 0, size <= 100_000_000,
              downloadDecision == nil else {
            message = "Bu indirme türü veya boyutu desteklenmiyor."
            decisionHandler(.cancel)
            return
        }
        downloadDecision = decisionHandler
        downloadPrompt = "Dosya boyutu: \(size) bayt. İndirme başlatılsın mı?"
    }
    func toggleDocumentMute() {
        guard let web = view else { return }
        let requested = !muted
        let generation = documentGeneration
        TabLifecycle.setDocumentMediaMuted(requested, in: web) { [weak self, weak web] applied in
            guard let self, let web, self.view === web, self.documentGeneration == generation else { return }
            if applied { self.muted = requested } else { self.message = "Sayfa medya sesi değiştirilemedi." }
        }
    }
    func showMediaStatus() {
        guard let web = view else { return }
        let generation = documentGeneration
        TabLifecycle.mediaStatus(in: web) { [weak self, weak web] state in
            guard let self, let web, self.view === web, self.documentGeneration == generation else { return }
            let description: String
            switch state {
            case .playing: description = "Medya oynatılıyor."
            case .paused: description = "Medya duraklatıldı."
            case .suspended: description = "Medya askıda."
            case .none: description = "Etkin medya bulunamadı."
            @unknown default: description = "Medya durumu bilinmiyor."
            }
            self.message = description
        }
    }
    func cancelDownloads() {
        for item in downloads { item.cancel(nil) }
    }
    func respondToDownload(_ allow: Bool) {
        let decision = downloadDecision
        downloadDecision = nil
        downloadPrompt = nil
        let permitted = allow && owner?.selected == id && view != nil
        startingDownload = permitted
        decision?(permitted ? .download : .cancel)
    }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        guard view === webView else { download.cancel(nil); return }
        startingDownload = false
        downloads.append(download)
        download.delegate = self
    }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        guard downloads.contains(where: { $0 === download }) else { completionHandler(nil); return }
        let directory = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("Downloads", isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            let name = URL(fileURLWithPath: suggestedFilename).lastPathComponent
            let safeName = name.isEmpty || name == "." || name == ".." ? "download" : name
            completionHandler(directory.appendingPathComponent(UUID().uuidString + "-" + safeName))
        } catch { completionHandler(nil); message = "İndirme hedefi oluşturulamadı." }
    }
    func downloadDidFinish(_ download: WKDownload) {
        downloads.removeAll { $0 === download }
        message = "İndirme tamamlandı. Dosya, Dosyalar uygulamasında Browser Core/Downloads içindedir."
        owner?.reclaim()
    }
    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloads.removeAll { $0 === download }
        message = "İndirme tamamlanamadı."
        owner?.reclaim()
    }
    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        guard view === webView else { return }
        documentGeneration &+= 1
        currentNavigation = navigation
    }
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        guard view === webView, navigation == nil || currentNavigation === navigation else { return }
        if muted { TabLifecycle.setDocumentMediaMuted(true, in: webView) }
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard view === webView, navigation == nil || currentNavigation === navigation else { return }
        refresh()
        if muted { TabLifecycle.setDocumentMediaMuted(true, in: webView) }
        if restoring { restoring = false } else if let url = Address.clean(webView.url) {
            owner?.history.insert(Visit(title: title, url: url), at: 0)
            if (owner?.history.count ?? 0) > 100 { owner?.history.removeLast() }
        }
        owner?.reclaim()
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { guard view === webView, navigation == nil || currentNavigation === navigation else { return }; restoring = false; if (error as NSError).code != NSURLErrorCancelled { startingDownload = false }; refresh(); if (error as NSError).code != NSURLErrorCancelled { message = "Sayfa yüklenemedi." } }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { self.webView(webView, didFail: navigation, withError: error) }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { guard view === webView else { return }; message = "Sayfa işlemi kapandı. Yeniden yükleyin." }
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        guard view === webView, owner?.selected == id, frame.isMainFrame, origin.protocol == "https", let current = webView.url,
              current.scheme?.lowercased() == "https", current.host?.lowercased() == origin.host.lowercased(),
              (current.port ?? 443) == (origin.port == 0 ? 443 : origin.port), mediaDecision == nil else {
            decisionHandler(.deny); return
        }
        mediaDecision = decisionHandler
        mediaPrompt = "\(origin.host) kamera veya mikrofona erişmek istiyor. İzin verilsin mi?"
    }
    func respondToMedia(_ allow: Bool) {
        let decision = mediaDecision
        mediaDecision = nil; mediaPrompt = nil
        decision?(allow && owner?.selected == id ? .grant : .deny)
    }
    func webView(_ webView: WKWebView, requestDeviceOrientationAndMotionPermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, decisionHandler: @escaping (WKPermissionDecision) -> Void) { decisionHandler(.deny) }
}

@MainActor final class Browser: ObservableObject {
    let filters = FilterStore()
    let lifecycle = TabLifecycle()
    private var useSequence: UInt64 = 0
    @Published var tabs: [Tab] = []
    @Published var selected: UUID? {
        didSet {
            guard selected != oldValue else { return }
            if let old = tabs.first(where: { $0.id == oldValue }) {
                if old.mediaDecision != nil { old.respondToMedia(false) }
                if old.downloadDecision != nil { old.respondToDownload(false) }
            }
            guard let tab = active else { return }
            useSequence &+= 1
            tab.lastUsed = useSequence
            if tab.snapshot != nil { _ = tab.create() }
            reclaim()
        }
    }
    @Published var history: [Visit] = []
    @Published var bookmarks: [Bookmark] = []
    @Published var disabledHosts: Set<String> = []
    @Published var notice: String?
    var closed: [(url: String, muted: Bool)] = []
    private let bookmarkURL = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("bookmarks.json")
    init() {
        if let data = try? Data(contentsOf: bookmarkURL), let items = try? JSONDecoder().decode([Bookmark].self, from: data) { bookmarks = items }
        disabledHosts = Set(UserDefaults.standard.stringArray(forKey: "disabledHosts") ?? [])
        addTab()
    }
    var active: Tab? { tabs.first { $0.id == selected } }
    func addTab(_ url: String? = nil, muted: Bool = false) { guard tabs.count < 32 else { notice = "En fazla 32 sekme açılabilir."; return }; let t = Tab(owner: self); t.muted = muted; tabs.append(t); selected = t.id; if let url { t.navigate(url) } }
    func close(_ t: Tab) { if let url = (t.view?.url ?? t.snapshot?.url)?.absoluteString, Address.direct(url) != nil { closed.insert((url: url, muted: t.muted), at: 0); if closed.count > 10 { closed.removeLast() } }; t.close(); tabs.removeAll { $0.id == t.id }; if selected == t.id { selected = tabs.last?.id }; if tabs.isEmpty { addTab() } }
    func reopen() { guard !closed.isEmpty, tabs.count < 32 else { return }; let item = closed.removeFirst(); addTab(item.url, muted: item.muted) }
    func saveBookmarks(_ items: [Bookmark]) { do { try FileManager.default.createDirectory(at: bookmarkURL.deletingLastPathComponent(), withIntermediateDirectories: true); try JSONEncoder().encode(items).write(to: bookmarkURL, options: .atomic); bookmarks = items } catch { notice = "Yer imleri kaydedilemedi." } }
    func reclaim(pressure: Bool = false) {
        let retained = tabs.filter { $0.view != nil }.count
        let candidates: [TabLifecycle.Candidate] = tabs.compactMap { tab in
            guard let web = tab.view, tab.id != selected else { return nil }
            let generation = tab.documentGeneration
            let use = tab.lastUsed
            return TabLifecycle.Candidate(lastUsed: use, view: web, isEligible: { [weak self, weak tab, weak web] in
                guard let self, let tab, let web else { return false }
                return self.selected != tab.id && tab.view === web && tab.documentGeneration == generation && tab.lastUsed == use && !tab.loading && tab.mainRequestIsGet
                    && !tab.keepAwake && tab.mediaDecision == nil && tab.downloadDecision == nil && !tab.startingDownload && tab.downloads.isEmpty
            }, evict: { [weak tab, weak web] snapshot in
                guard let tab, let web, tab.view === web else { return }
                tab.observations.removeAll()
                TabLifecycle.detach(web)
                tab.snapshot = snapshot
                tab.view = nil
            })
        }
        lifecycle.reclaim(retained: retained, pressure: pressure, candidates: candidates)
    }
    func toggleFilter() {
        guard let tab = active, let host = tab.view?.url?.host?.lowercased(), FilterStore.validHost(host), !filters.preparing else { return }
        var candidate = disabledHosts.filter(FilterStore.validHost)
        if candidate.contains(host) { candidate.remove(host) } else { candidate.insert(host) }
        guard candidate.count <= 32 else { notice = "En fazla 32 site istisnası kullanılabilir."; return }
        Task {
            guard await filters.rebuild(hosts: candidate) else { notice = "Filtre güncellenemedi; önceki ayar korunuyor."; return }
            disabledHosts = candidate
            UserDefaults.standard.set(Array(candidate), forKey: "disabledHosts")
            for item in tabs {
                guard let controller = item.view?.configuration.userContentController else { continue }
                controller.removeAllContentRuleLists()
                for list in filters.lists { controller.add(list) }
                controller.removeAllUserScripts()
                TabLifecycle.installScript(on: controller)
                if let source = filters.youtubeSource { controller.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: .page)) }
            }
            tab.view?.reload()
        }
    }
}
