//
//  LiveLeaderboard.swift
//  The bridge between the web app and the lock-screen live leaderboard
//  (ScribbleLive extension). The web app (src/lib/liveActivity.js) calls
//  LiveLeaderboard.start / update / end with rows it has already formatted;
//  this file turns them into an iPhone Live Activity.
//
//  Live Activities need iOS 16.2+. On older iPhones isAvailable says no and
//  every call quietly does nothing.
//

import Foundation
import Capacitor
import ActivityKit
import UserNotifications
import UIKit
import StoreKit

// Must match ScribbleLive/LeaderboardAttributes.swift field for field (the
// widget decodes what the app encodes). Change both together.
struct LeaderboardAttributes: ActivityAttributes {
    struct Row: Codable, Hashable {
        var pos: String
        var name: String
        var score: String
        var thru: String
        var me: Bool
        var extra: String?
    }

    struct ContentState: Codable, Hashable {
        var rows: [Row]
        var status: String
        var myPos: String?
        var myScore: String?
        var myThru: String?
    }

    var key: String
    var title: String
    var subtitle: String
    var scoreLabel: String?
}

/// The app's web view, with our own plugins registered.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(LiveLeaderboardPlugin())
        bridge?.registerPluginInstance(MetaAdsPlugin())
    }
}

@objc(LiveLeaderboardPlugin)
public class LiveLeaderboardPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LiveLeaderboardPlugin"
    public let jsName = "LiveLeaderboard"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "environment", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setBadge", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "storefront", returnType: CAPPluginReturnPromise),
    ]

    /// The App Store country this phone buys from ("USA"). Apple lets an app
    /// link out to paying on a website only in the US storefront, so the app
    /// shows Buy / Subscribe only there (lib/billing.js canBuyHere).
    @objc func storefront(_ call: CAPPluginCall) {
        Task {
            let country = await Storefront.current?.countryCode
            call.resolve(["country": country ?? ""])
        }
    }

    /// Which Apple push servers this build talks to: Xcode builds use the
    /// sandbox, TestFlight and App Store builds use production.
    @objc func environment(_ call: CAPPluginCall) {
        #if DEBUG
        call.resolve(["env": "sandbox"])
        #else
        call.resolve(["env": "production"])
        #endif
    }

    /// The red number on the app icon (unread notifications).
    @objc func setBadge(_ call: CAPPluginCall) {
        let count = max(0, call.getInt("count") ?? 0)
        if #available(iOS 16.0, *) {
            UNUserNotificationCenter.current().setBadgeCount(count) { _ in call.resolve() }
        } else {
            DispatchQueue.main.async {
                UIApplication.shared.applicationIconBadgeNumber = count
                call.resolve()
            }
        }
    }

    @objc func isAvailable(_ call: CAPPluginCall) {
        if #available(iOS 16.2, *) {
            call.resolve(["available": ActivityAuthorizationInfo().areActivitiesEnabled])
        } else {
            call.resolve(["available": false])
        }
    }

    /// start({ key, title, subtitle, rows, status, myPos, myScore, myThru }).
    /// A round that already has a card gets it updated instead.
    @objc func start(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else { return call.resolve(["started": false]) }
        guard let key = call.getString("key"), let state = Self.state(from: call) else {
            return call.reject("key and rows are needed")
        }
        if let existing = Self.activity(for: key) {
            Task {
                await existing.update(ActivityContent(state: state, staleDate: nil))
                call.resolve(["started": true, "id": existing.id])
            }
            return
        }
        let attributes = LeaderboardAttributes(
            key: key,
            title: call.getString("title") ?? "Scribble Golf Club",
            subtitle: call.getString("subtitle") ?? "",
            scoreLabel: call.getString("scoreLabel")
        )
        let content = ActivityContent(state: state, staleDate: nil)
        do {
            // With a push token the server can move the board while the app
            // is closed; without one (simulator, push not set up) the app
            // still updates it while it's open.
            let activity: Activity<LeaderboardAttributes>
            if let withPush = try? Activity.request(attributes: attributes, content: content, pushType: .token) {
                activity = withPush
            } else {
                activity = try Activity.request(attributes: attributes, content: content, pushType: nil)
            }
            watchPushToken(activity, key: key)
            call.resolve(["started": true, "id": activity.id])
        } catch {
            call.reject("Couldn't start the live leaderboard: \(error.localizedDescription)")
        }
    }

    @objc func update(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else { return call.resolve() }
        guard let key = call.getString("key"), let state = Self.state(from: call) else {
            return call.reject("key and rows are needed")
        }
        guard let activity = Self.activity(for: key) else { return call.resolve(["updated": false]) }
        Task {
            await activity.update(ActivityContent(state: state, staleDate: nil))
            call.resolve(["updated": true])
        }
    }

    /// end({ key, rows... }): shows the final board for a while, then goes.
    /// Without rows it just removes the card.
    @objc func end(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else { return call.resolve() }
        guard let key = call.getString("key"), let activity = Self.activity(for: key) else {
            return call.resolve(["ended": false])
        }
        let final = Self.state(from: call)
        Task {
            if let final = final {
                await activity.end(ActivityContent(state: final, staleDate: nil), dismissalPolicy: .after(Date().addingTimeInterval(30 * 60)))
            } else {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
            call.resolve(["ended": true])
        }
    }

    // MARK: - Helpers

    @available(iOS 16.2, *)
    static func activity(for key: String) -> Activity<LeaderboardAttributes>? {
        Activity<LeaderboardAttributes>.activities.first { $0.attributes.key == key && $0.activityState == .active }
    }

    static func state(from call: CAPPluginCall) -> LeaderboardAttributes.ContentState? {
        guard let list = call.getArray("rows") else { return nil }
        let rows: [LeaderboardAttributes.Row] = list.compactMap { value in
            guard let o = value as? JSObject else { return nil }
            return LeaderboardAttributes.Row(
                pos: o["pos"] as? String ?? "",
                name: o["name"] as? String ?? "",
                score: o["score"] as? String ?? "",
                thru: o["thru"] as? String ?? "",
                me: o["me"] as? Bool ?? false,
                extra: o["extra"] as? String
            )
        }
        return LeaderboardAttributes.ContentState(
            rows: Array(rows.prefix(6)),
            status: call.getString("status") ?? "Live",
            myPos: call.getString("myPos"),
            myScore: call.getString("myScore"),
            myThru: call.getString("myThru")
        )
    }

    /// Tell the web app the card's push token so the server can send it
    /// board updates (src/lib/liveActivity.js saves it).
    @available(iOS 16.2, *)
    private func watchPushToken(_ activity: Activity<LeaderboardAttributes>, key: String) {
        Task { [weak self] in
            for await data in activity.pushTokenUpdates {
                let token = data.map { String(format: "%02x", $0) }.joined()
                // Builds run from Xcode use Apple's sandbox push servers;
                // TestFlight and App Store builds use production.
                #if DEBUG
                let env = "sandbox"
                #else
                let env = "production"
                #endif
                self?.notifyListeners("pushToken", data: ["key": key, "token": token, "env": env])
            }
        }
    }
}

#if DEBUG
/// For trying the design in the simulator: launch the app with the
/// argument -demoLiveLeaderboard and a sample board appears.
enum LiveLeaderboardDemo {
    static func startIfAsked() {
        let args = ProcessInfo.processInfo.arguments
        guard #available(iOS 16.2, *) else { return }
        if args.contains("-demoCasualLeaderboard") {
            let rows = [
                LeaderboardAttributes.Row(pos: "1", name: "Mike T.", score: "-1", thru: "7", me: false, extra: "+$14"),
                LeaderboardAttributes.Row(pos: "T2", name: "Omar D.", score: "E", thru: "7", me: true, extra: "+$6"),
                LeaderboardAttributes.Row(pos: "T2", name: "Sam O.", score: "E", thru: "7", me: false, extra: "-$12"),
                LeaderboardAttributes.Row(pos: "4", name: "Dave K.", score: "+2", thru: "7", me: false, extra: "-$8"),
            ]
            let state = LeaderboardAttributes.ContentState(rows: rows, status: "Live", myPos: "T2", myScore: "E", myThru: "7")
            let attributes = LeaderboardAttributes(key: "c:demo", title: "Steele Canyon", subtitle: "Casual round", scoreLabel: "Gross")
            _ = try? Activity.request(attributes: attributes, content: ActivityContent(state: state, staleDate: nil), pushType: nil)
            return
        }
        guard args.contains("-demoLiveLeaderboard") else { return }
        let rows = [
            LeaderboardAttributes.Row(pos: "1", name: "Mike T.", score: "-3", thru: "12", me: false),
            LeaderboardAttributes.Row(pos: "2", name: "Dave K.", score: "-1", thru: "11", me: false),
            LeaderboardAttributes.Row(pos: "T3", name: "Omar D.", score: "E", thru: "12", me: true),
            LeaderboardAttributes.Row(pos: "T3", name: "Sam O.", score: "E", thru: "10", me: false),
        ]
        let state = LeaderboardAttributes.ContentState(rows: rows, status: "Live", myPos: "T3", myScore: "E", myThru: "12")
        let attributes = LeaderboardAttributes(key: "demo", title: "Scribble Classic", subtitle: "Round 1 · Steele Canyon", scoreLabel: "Net")
        _ = try? Activity.request(attributes: attributes, content: ActivityContent(state: state, staleDate: nil), pushType: nil)
    }
}
#endif
