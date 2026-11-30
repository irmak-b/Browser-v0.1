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
/// Explicit opt-in simulator test; only a validated loopback HTTP fixture is loaded.
@MainActor final class FilterSmoke: NSObject, WKNavigationDelegate {
    private let store: FilterStore
    private var view: WKWebView?
    private var stage = 0
    private var fixtureURL: URL?
    init(store: FilterStore) { self.store = store }

    func start() {
        let prefix = "--browsercore-smoke-url="
        let argument = ProcessInfo.processInfo.arguments.first(where: { $0.hasPrefix(prefix) }).map { String($0.dropFirst(prefix.count)) }
        guard let raw = argument ?? ProcessInfo.processInfo.environment["BROWSERCORE_SMOKE_URL"],
              let parts = URLComponents(string: raw), parts.scheme == "http", parts.host == "localhost",
              parts.user == nil, parts.password == nil, let port = parts.port, (1...65535).contains(port),
              parts.path == "/fixture", parts.percentEncodedQuery == "stage=initial", parts.fragment == nil, let url = parts.url else {
            store.debugStatus("fixture-url-invalid"); return
        }
        fixtureURL = url
        let config = WKWebViewConfiguration()
        for list in store.lists { config.userContentController.add(list) }
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        view = web
        store.debugStatus("fixture-start")
        web.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15))
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let ns = error as NSError
        store.debugStatus("fixture-load-error-\(ns.domain)-\(ns.code)")
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        webView.callAsyncJavaScript("await globalThis.fixtureRequestsSettled; return [getComputedStyle(document.getElementById('ctl21_adCstmYorumUstuAlan')).display,getComputedStyle(document.getElementById('ordinary')).display,location.href];", arguments: [:], in: nil, in: .page) { [weak self] result in
            guard let self else { return }
            guard let values = (try? result.get()) as? [String], values.count == 3,
                  let initial = self.fixtureURL,
                  var expectedParts = URLComponents(url: initial, resolvingAgainstBaseURL: false) else {
                self.store.debugStatus("fixture-result-invalid-stage-\(self.stage)"); return
            }
            expectedParts.queryItems = [URLQueryItem(name: "stage", value: self.stage == 0 ? "initial" : "allowed")]
            guard let expected = expectedParts.url, webView.url == expected, values[2] == expected.absoluteString else {
                self.store.debugStatus("fixture-result-invalid-stage-\(self.stage)"); return
            }
            self.store.debugStatus("fixture-stage-\(self.stage)-ad-\(values[0])-ordinary-\(values[1])-url-verified")
            guard values[1] != "none" else { return }
            if self.stage == 0 {
                guard values[0] == "none" else { return }
                self.stage = 1
                Task { @MainActor in
                    guard await self.store.rebuild(hosts: ["localhost"]), let web = self.view, let url = self.fixtureURL else { return }
                    let controller = web.configuration.userContentController
                    controller.removeAllContentRuleLists()
                    for list in self.store.lists { controller.add(list) }
                    guard var parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return }
                    parts.queryItems = [URLQueryItem(name: "stage", value: "allowed")]
                    guard let next = parts.url else { return }
                    web.load(URLRequest(url: next, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15))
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
