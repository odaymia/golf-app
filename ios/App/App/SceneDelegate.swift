import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = MainViewController() // registers our plugins (LiveLeaderboard.swift)
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)

        connectionOptions.urlContexts.forEach { MetaAds.opened($0.url) }

        // Opened by tapping a scribblegolfclub.com/app link while the app was closed.
        if let url = connectionOptions.userActivities.first(where: { $0.activityType == NSUserActivityTypeBrowsingWeb })?.webpageURL {
            MetaAds.opened(url)
            DispatchQueue.main.async { self.openLink(url) }
        }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
        URLContexts.forEach { MetaAds.opened($0.url) }
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
        if userActivity.activityType == NSUserActivityTypeBrowsingWeb, let url = userActivity.webpageURL {
            MetaAds.opened(url)
            openLink(url)
        }
    }

    // Universal Links (App.entitlements + public/.well-known/apple-app-site-association):
    // https://scribblegolfclub.com/app/?signup=CODE opens the app on that
    // screen. The app reads ?signup / ?join / ?post / ?league at start
    // (App.jsx), so loading its own page with the same query is enough.
    func openLink(_ url: URL) {
        guard url.host?.hasSuffix("scribblegolfclub.com") == true, url.path.hasPrefix("/app") else { return }
        guard let webView = (window?.rootViewController as? CAPBridgeViewController)?.bridge?.webView else { return }
        let base = webView.url.flatMap { u in u.scheme.map { "\($0)://\(u.host ?? "localhost")" } } ?? "capacitor://localhost"
        let query = url.query.map { "?\($0)" } ?? ""
        guard let target = URL(string: "\(base)/\(query)") else { return }
        webView.load(URLRequest(url: target))
    }
}
