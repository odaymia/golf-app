//
//  MetaAds.swift
//  Tells Meta (Facebook/Instagram ads) that the app was installed and opened,
//  that someone finished signing up, and that they played a scored round, so
//  ads for Scribble can be measured (docs/meta-ads.md). The only code that
//  touches Meta's SDK.
//
//  Never sent: names, emails, account ids, scores, handicaps, courses, money
//  or invite codes. The web app (src/lib/adEvents.js) can only ask for the
//  two fixed events below; it can't pass anything else through.
//
//  The client token comes from the build (scripts/upload-ios.sh reads it from
//  the Mac's Keychain). Builds without it, like Run in Xcode, leave the SDK off.
//

import UIKit
import Capacitor
import AppTrackingTransparency
import FacebookCore

enum MetaAds {
    /// Meta's SDK is running (this build has the client token).
    private(set) static var isOn = false

    /// Call once, as the app starts. Installs and opens are logged by the SDK
    /// itself (FacebookAutoLogAppEventsEnabled in Info.plist), and so are the
    /// SKAdNetwork install report and conversion values.
    static func start(_ application: UIApplication, _ launchOptions: [UIApplication.LaunchOptionsKey: Any]?) {
        let token = Bundle.main.object(forInfoDictionaryKey: "FacebookClientToken") as? String ?? ""
        guard !token.isEmpty else { return }
        isOn = true
        #if DEBUG
        Settings.shared.enableLoggingBehavior(.appEvents)
        Settings.shared.enableLoggingBehavior(.networkRequests)
        #endif
        ApplicationDelegate.shared.application(application, didFinishLaunchingWithOptions: launchOptions)
    }

    /// A link opened the app. Only links from Meta's ads are passed on (they
    /// carry al_applink_data); ours hold league invite codes, which stay here.
    static func opened(_ url: URL) {
        guard isOn, isAdLink(url) else { return }
        ApplicationDelegate.shared.application(UIApplication.shared, open: url, options: [:])
    }

    static func isAdLink(_ url: URL) -> Bool {
        URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.contains { $0.name == "al_applink_data" } ?? false
    }
}

@objc(MetaAdsPlugin)
public class MetaAdsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MetaAdsPlugin"
    public let jsName = "MetaAds"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "askTracking", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "completedRegistration", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "playedRound", returnType: CAPPluginReturnPromise),
    ]

    /// Apple's "Allow Scribble to track…" question. iOS shows it once, ever,
    /// and only while the app is on screen; the SDK reads the answer itself.
    @objc func askTracking(_ call: CAPPluginCall) {
        guard MetaAds.isOn else { return call.resolve(["asked": false]) }
        DispatchQueue.main.async {
            guard ATTrackingManager.trackingAuthorizationStatus == .notDetermined else {
                return call.resolve(["asked": false])
            }
            ATTrackingManager.requestTrackingAuthorization { _ in call.resolve(["asked": true]) }
        }
    }

    /// Meta's standard "Complete Registration".
    @objc func completedRegistration(_ call: CAPPluginCall) {
        log(call, .completedRegistration, [.registrationMethod: "email"])
    }

    /// Meta's standard "Unlock Achievement": they played a scored round.
    /// Only the kind of round goes with it.
    @objc func playedRound(_ call: CAPPluginCall) {
        guard let kind = call.getString("kind"), ["casual", "league", "tournament"].contains(kind) else {
            return call.reject("Unknown kind of round")
        }
        log(call, .unlockedAchievement, [.description: "played_\(kind)_round"])
    }

    private func log(_ call: CAPPluginCall, _ name: AppEvents.Name, _ parameters: [AppEvents.ParameterName: Any]) {
        guard MetaAds.isOn else { return call.resolve(["sent": false]) }
        DispatchQueue.main.async {
            AppEvents.shared.logEvent(name, parameters: parameters)
            call.resolve(["sent": true])
        }
    }
}
