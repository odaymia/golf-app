//
//  LeaderboardAttributes.swift
//  The live leaderboard's data, shared by the app (which starts and updates
//  it, ios/App/App/LiveLeaderboard.swift) and this widget extension (which
//  draws it). The app keeps an identical copy in LiveLeaderboard.swift:
//  change both together. Keep it small: Apple caps an update at 4 KB.
//

import ActivityKit
import Foundation

struct LeaderboardAttributes: ActivityAttributes {
    /// One line of the board, already formatted by the app.
    struct Row: Codable, Hashable {
        var pos: String      // "1", "T3"
        var name: String     // "Mike T."
        var score: String    // "-3", "E", "+2", "36 pts", "6½"
        var thru: String     // "12", "F", "" (not started)
        var me: Bool         // highlight: this is you (or your team / match)
        var extra: String?   // casual rounds: money so far ("+$14"); nil = no column
    }

    struct ContentState: Codable, Hashable {
        var rows: [Row]          // top of the board, plus you if you're lower down
        var status: String       // "Live", "Final"
        var myPos: String?       // for the Dynamic Island
        var myScore: String?
        var myThru: String?
    }

    /// Which league round this is (the app's event id), so a round never
    /// gets two cards.
    var key: String
    var title: String       // "Thanksgiving Cup"
    var subtitle: String    // "Round 1 · Steele Canyon"
    var scoreLabel: String? // the score column: "Net", "Gross", "Pts", "Match"
}
