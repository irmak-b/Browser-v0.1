enum TabRetentionPolicy {
    static let warmViewLimit = 4

    static func reclaimCount(retained: Int, pressure: Bool) -> Int {
        max(0, retained - (pressure ? 0 : warmViewLimit))
    }

    static func oldestFirst(_ sequence: [UInt64]) -> [Int] {
        sequence.indices.sorted {
            if sequence[$0] != sequence[$1] { return sequence[$0] < sequence[$1] }
            return $0 < $1
        }
    }
}

#if canImport(UIKit) && canImport(WebKit)
import Foundation
import UIKit
import WebKit

/// Navigation state remains in memory. A fresh view uses the same policy and data store.
@MainActor struct WebTabSnapshot {
    let url: URL
    private let session: Data?
    private let zoom: CGFloat

    fileprivate init(url: URL, view: WKWebView) {
        self.url = url
        let state = view.interactionState as? Data
        session = state.flatMap { $0.count <= 2 * 1024 * 1024 ? $0 : nil }
        zoom = view.pageZoom
    }

    func restore(in view: WKWebView) {
        view.pageZoom = zoom
        if let session {
            // WebKit restores the navigation list and navigates to its current entry.
            view.interactionState = session
            if view.backForwardList.currentItem != nil || view.isLoading { return }
        }
        view.load(URLRequest(url: url))
    }
}

@MainActor final class TabLifecycle {
    @MainActor final class Candidate {
        weak var view: WKWebView?
        let lastUsed: UInt64
        let isEligible: () -> Bool
        let evict: (WebTabSnapshot) -> Void

        init(lastUsed: UInt64, view: WKWebView, isEligible: @escaping () -> Bool, evict: @escaping (WebTabSnapshot) -> Void) {
            self.lastUsed = lastUsed
            self.view = view
            self.isEligible = isEligible
            self.evict = evict
        }
    }

    private struct Sweep {
        let retained: Int
        let pressure: Bool
        let candidates: [Candidate]
    }

    private var sweeping = false
    private var queued: Sweep?
    private static let world = WKContentWorld.world(name: "BrowserCore.TabLifecycle")

    func reclaim(retained: Int, pressure: Bool = false, candidates: [Candidate]) {
        let sweep = Sweep(retained: retained, pressure: pressure || queued?.pressure == true, candidates: candidates)
        if sweeping {
            queued = sweep
            return
        }
        let target = TabRetentionPolicy.reclaimCount(retained: sweep.retained, pressure: sweep.pressure)
        guard target > 0, !sweep.candidates.isEmpty else { return }
        sweeping = true
        let order = TabRetentionPolicy.oldestFirst(sweep.candidates.map(\.lastUsed))
        Task { @MainActor in
            var remaining = target
            defer {
                sweeping = false
                if let next = queued {
                    queued = nil
                    reclaim(retained: next.retained, pressure: next.pressure, candidates: next.candidates)
                }
            }
            for index in order where remaining > 0 {
                let entry = sweep.candidates[index]
                guard let view = entry.view, entry.isEligible(),
                      await Self.canRelease(view), entry.isEligible(),
                      let snapshot = Self.capture(view) else { continue }
                entry.evict(snapshot)
                remaining -= 1
            }
        }
    }

    static func installScript(on controller: WKUserContentController) {
        controller.addUserScript(WKUserScript(source: documentScript, injectionTime: .atDocumentStart,
                                             forMainFrameOnly: true, in: world))
    }

    static func capture(_ view: WKWebView) -> WebTabSnapshot? {
        guard let url = view.url, let safe = Address.direct(url.absoluteString), !hasProtectedNativeActivity(view) else {
            return nil
        }
        return WebTabSnapshot(url: safe, view: view)
    }

    static func detach(_ view: WKWebView) {
        view.navigationDelegate = nil
        view.uiDelegate = nil
        view.stopLoading()
        view.removeFromSuperview()
    }

    static func mediaStatus(in view: WKWebView, completion: @escaping @MainActor (WKMediaPlaybackState) -> Void) {
        view.requestMediaPlaybackState(completionHandler: completion)
    }

    /// WKWebView exposes playback state and suspension. This control affects only main-document HTML media.
    static func setDocumentMediaMuted(_ muted: Bool, in view: WKWebView, completion: ((Bool) -> Void)? = nil) {
        let command = "globalThis.browserCoreLifecycle?.setMuted(\(muted ? "true" : "false")) === true"
        view.evaluateJavaScript(command, in: nil, in: world) { result in
            let applied = (try? result.get()) as? Bool == true
            completion?(applied)
        }
    }

    private static func hasProtectedNativeActivity(_ view: WKWebView) -> Bool {
        view.isLoading || view.cameraCaptureState != .none || view.microphoneCaptureState != .none
            || view.fullscreenState != .notInFullscreen
    }

    private static func canRelease(_ view: WKWebView) async -> Bool {
        guard !hasProtectedNativeActivity(view), let address = view.url else { return false }
        return await withCheckedContinuation { continuation in
            let probe = IdleProbe(continuation)
            view.requestMediaPlaybackState { [weak view] state in
                guard probe.pending, let view, state == .none, view.url == address else {
                    probe.complete(false)
                    return
                }
                view.evaluateJavaScript("globalThis.browserCoreLifecycle?.safeToRelease() === true", in: nil, in: world) {
                    [weak view] result in
                    guard let view, view.url == address, !hasProtectedNativeActivity(view) else {
                        probe.complete(false)
                        return
                    }
                    probe.complete((try? result.get()) as? Bool == true)
                }
            }
        }
    }

    @MainActor private final class IdleProbe {
        private var continuation: CheckedContinuation<Bool, Never>?
        private var deadline: Task<Void, Never>?
        var pending: Bool { continuation != nil }

        init(_ continuation: CheckedContinuation<Bool, Never>) {
            self.continuation = continuation
            deadline = Task { @MainActor in
                try? await Task.sleep(nanoseconds: 750_000_000)
                if !Task.isCancelled { complete(false) }
            }
        }

        func complete(_ value: Bool) {
            guard let pending = continuation else { return }
            continuation = nil
            deadline?.cancel()
            deadline = nil
            pending.resume(returning: value)
        }
    }

    private static let documentScript = #"""
        (() => {
            if (window !== window.top || !['http:', 'https:'].includes(location.protocol)
                || globalThis.browserCoreLifecycle) return;
            let edited = false;
            let frameFocused = false;
            let muted = false;
            const previousMute = new WeakMap();
            const editable = node => node instanceof HTMLElement && (
                node.isContentEditable || ['select', 'textarea'].includes(node.localName) ||
                (node.localName === 'input' && !['button', 'submit', 'reset', 'image', 'hidden'].includes(node.type))
            );
            const childFrameFocused = () => ['iframe', 'frame'].includes(document.activeElement?.localName);
            const observeEdit = event => {
                if (event.isTrusted && event.composedPath().some(editable)) edited = true;
            };
            const rememberFrame = () => {
                if (childFrameFocused()) frameFocused = true;
            };
            document.addEventListener('input', observeEdit, true);
            document.addEventListener('change', observeEdit, true);
            window.addEventListener('blur', () => queueMicrotask(rememberFrame));
            const mute = node => {
                if (!(node instanceof HTMLMediaElement)) return;
                if (!previousMute.has(node)) previousMute.set(node, node.muted);
                if (!node.muted) node.muted = true;
            };
            const onMedia = event => mute(event.target);
            const setMuted = enabled => {
                if (muted === enabled) return true;
                muted = enabled;
                if (muted) {
                    document.addEventListener('play', onMedia, true);
                    document.addEventListener('volumechange', onMedia, true);
                    document.querySelectorAll('audio,video').forEach(mute);
                } else {
                    document.removeEventListener('play', onMedia, true);
                    document.removeEventListener('volumechange', onMedia, true);
                    document.querySelectorAll('audio,video').forEach(node => {
                        if (previousMute.has(node)) {
                            node.muted = previousMute.get(node);
                            previousMute.delete(node);
                        }
                    });
                }
                return true;
            };
            Object.defineProperty(globalThis, 'browserCoreLifecycle', { value: Object.freeze({
                safeToRelease: () => !edited && !frameFocused && !childFrameFocused() && !editable(document.activeElement),
                setMuted
            }) });
        })();
        """#
}
#endif
