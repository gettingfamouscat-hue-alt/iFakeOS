import SwiftUI
import SafariServices

@main
struct IFakeOSApp: App {
    var body: some Scene {
        WindowGroup {
            DeviceScreen()
        }
    }
}

struct BrowserPage: Identifiable {
    let id = UUID()
    let url: URL
}

private struct DeviceScreen: View {
    @State private var browser: BrowserPage?

    var body: some View {
        ZStack {
            Color.black
            if let entry = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "WebDist") {
                LocalInterface(entry: entry, browser: $browser)
            } else {
                Text("The bundled interface is missing.")
                    .foregroundColor(.white)
            }
        }
        .ignoresSafeArea()
        .statusBarHidden(true)
        .defersSystemGestures(on: .bottom)
        .fullScreenCover(item: $browser) { page in
            BrowserView(url: page.url) { browser = nil }
                .ignoresSafeArea()
        }
    }
}

private struct BrowserView: UIViewControllerRepresentable {
    let url: URL
    let done: () -> Void

    func makeCoordinator() -> Delegate {
        Delegate(done: done)
    }

    func makeUIViewController(context: Context) -> SFSafariViewController {
        let controller = SFSafariViewController(url: url)
        controller.delegate = context.coordinator
        return controller
    }

    func updateUIViewController(_ controller: SFSafariViewController, context: Context) {}

    final class Delegate: NSObject, SFSafariViewControllerDelegate {
        let done: () -> Void

        init(done: @escaping () -> Void) {
            self.done = done
        }

        func safariViewControllerDidFinish(_ controller: SFSafariViewController) {
            done()
        }
    }
}
