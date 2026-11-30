#if DEBUG
import Foundation
import WebKit

@MainActor enum DebugProbe {
    static var enabled: Bool { ProcessInfo.processInfo.arguments.contains("--browsercore-smoke") || ProcessInfo.processInfo.environment["BROWSERCORE_SMOKE"] == "1" }
    private static var url: URL { FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("filter-smoke-status.txt") }
    static func reset() { guard enabled else { return }; try? FileManager.default.removeItem(at: url); log("app-init") }
    static func log(_ text: String) {
        guard enabled else { return }
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        let old = (try? Data(contentsOf: url)) ?? Data()
        guard old.count < 100_000 else { return }
        var data = old; data.append(Data((text + "\n").utf8))
        try? data.write(to: url, options: .atomic)
    }
}
/// Runs only on an explicitly opted-in simulator. No page messages or network access.
@MainActor final class FilterSmoke: NSObject, WKNavigationDelegate {
    private let store: FilterStore
    private var view: WKWebView?
    private var stage = 0
    private let host = "www.donanimhaber.com"
    private let html = "<html><body><div id='ctl21_adCstmYorumUstuAlan'>ad</div><div id='ordinary'>content</div></body></html>"
    init(store: FilterStore) { self.store = store }

    func start() {
        let config = WKWebViewConfiguration()
        for list in store.lists { config.userContentController.add(list) }
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        view = web
        store.debugStatus("fixture-start")
        web.loadHTMLString(html, baseURL: URL(string: "https://www.donanimhaber.com/")!)
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        webView.evaluateJavaScript("[getComputedStyle(document.getElementById('ctl21_adCstmYorumUstuAlan')).display,getComputedStyle(document.getElementById('ordinary')).display]") { [weak self] result, error in
            guard let self else { return }
            self.store.debugStatus("fixture-stage-\(self.stage)-result-\(String(describing: result))-error-\(error == nil ? "none" : "present")")
            guard error == nil, let values = result as? [String], values.count == 2,
                  values[1] != "none" else { return }
            if self.stage == 0 {
                guard values[0] == "none" else { return }
                self.stage = 1
                Task { @MainActor in
                    guard await self.store.rebuild(hosts: [self.host]), let web = self.view else { return }
                    let controller = web.configuration.userContentController
                    controller.removeAllContentRuleLists()
                    for list in self.store.lists { controller.add(list) }
                    web.loadHTMLString(self.html, baseURL: URL(string: "https://www.donanimhaber.com/")!)
                }
            } else if values[0] != "none" {
                self.store.debugStatus("fixture-success")
                UserDefaults.standard.set(true, forKey: "filterSmokeReady")
                UserDefaults.standard.synchronize()
                webView.navigationDelegate = nil
                self.view = nil
            }
        }
    }
}
#endif
