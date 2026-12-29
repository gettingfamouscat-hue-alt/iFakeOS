import SwiftUI
import WebKit

struct LocalInterface: UIViewRepresentable {
    let entry: URL
    @Binding var browser: BrowserPage?

    func makeCoordinator() -> Bridge {
        Bridge(entry: entry, browser: $browser)
    }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.defaultWebpagePreferences.allowsContentJavaScript = true
        config.allowsInlineMediaPlayback = true
        config.userContentController.add(context.coordinator, name: "ifake")
        config.userContentController.addScriptMessageHandler(
            context.coordinator, contentWorld: .page, name: "network"
        )

        let view = WKWebView(frame: .zero, configuration: config)
        context.coordinator.view = view
        view.navigationDelegate = context.coordinator
        view.uiDelegate = context.coordinator
        view.isOpaque = false
        view.backgroundColor = .black
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.scrollView.bounces = false
        view.scrollView.keyboardDismissMode = .interactive
        view.loadFileURL(entry, allowingReadAccessTo: entry.deletingLastPathComponent())
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {}

    static func dismantleUIView(_ view: WKWebView, coordinator: Bridge) {
        view.stopLoading()
        view.configuration.userContentController.removeAllScriptMessageHandlers()
        view.navigationDelegate = nil
        view.uiDelegate = nil
        coordinator.view = nil
    }

    @MainActor
    final class Bridge: NSObject, WKNavigationDelegate, WKUIDelegate,
                        WKScriptMessageHandler, WKScriptMessageHandlerWithReply {
        let entry: URL
        let browser: Binding<BrowserPage?>
        weak var view: WKWebView?
        private var inFlight = 0

        init(entry: URL, browser: Binding<BrowserPage?>) {
            self.entry = entry.standardizedFileURL
            self.browser = browser
        }

        private func bundled(_ url: URL?) -> Bool {
            guard let url, url.isFileURL else { return false }
            return url.standardizedFileURL.path == entry.path && (url.host ?? "") == (entry.host ?? "")
        }

        private func trusted(_ frame: WKFrameInfo) -> Bool {
            guard let view, frame.isMainFrame, frame.webView === view else { return false }
            return bundled(frame.request.url) && bundled(view.url)
        }

        // External pages are presented by Safari. They never share this WKWebView.
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
            // The built-in palette runs in a sandboxed srcdoc frame. Its
            // messages still cannot pass the main-frame bridge checks.
            let allow = (action.targetFrame?.isMainFrame == true && bundled(action.request.url))
                || (action.targetFrame?.isMainFrame == false && action.request.url?.absoluteString == "about:srcdoc")
            decisionHandler(allow ? .allow : .cancel)
        }

        func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                     initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                     decisionHandler: @escaping @MainActor @Sendable (WKPermissionDecision) -> Void) {
            decisionHandler(type == .camera && trusted(frame) ? .prompt : .deny)
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            webView.loadFileURL(entry, allowingReadAccessTo: entry.deletingLastPathComponent())
        }

        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            guard message.name == "ifake", trusted(message.frameInfo),
                  let payload = message.body as? [String: Any] else { return }
            switch payload["action"] as? String {
            case "browse":
                guard let url = WebAddress.parse(payload["url"]) else { return }
                view?.endEditing(true)
                browser.wrappedValue = BrowserPage(url: url)
            case "closeBrowser":
                browser.wrappedValue = nil
            default:
                return
            }
        }

        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                                   replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
            guard message.name == "network", trusted(message.frameInfo),
                  let payload = message.body as? [String: Any],
                  let url = WebAddress.api(payload["url"]) else {
                replyHandler(nil, "Request not permitted.")
                return
            }
            guard inFlight < 6 else {
                replyHandler(nil, "Too many requests.")
                return
            }
            inFlight += 1
            Task {
                defer { self.inFlight -= 1 }
                do {
                    let text = try await APIRequest.load(url)
                    replyHandler(text, nil)
                } catch {
                    replyHandler(nil, "Data unavailable.")
                }
            }
        }
    }
}
