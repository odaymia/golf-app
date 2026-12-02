//
//  ScribbleLiveLiveActivity.swift
//  The live leaderboard on the lock screen and in the Dynamic Island while a
//  league or tournament round is being played. The app sends the rows
//  (LeaderboardAttributes.ContentState); this file only draws them.
//

import ActivityKit
import WidgetKit
import SwiftUI

private let scribbleGreen = Color(red: 6 / 255, green: 80 / 255, blue: 37 / 255)
private let deepGreen = Color(red: 3 / 255, green: 58 / 255, blue: 26 / 255)
private let flagGold = Color(red: 217 / 255, green: 176 / 255, blue: 74 / 255)
private let underPar = Color(red: 1.0, green: 0.55, blue: 0.5)

/// The Scribble Golf Club wordmark (Assets: ScribbleLogo, drawn as a shape
/// so it takes the color it's given).
struct ScribbleLogo: View {
    var height: CGFloat
    var color: Color = .white

    var body: some View {
        Image("ScribbleLogo")
            .resizable()
            .renderingMode(.template)
            .scaledToFit()
            .frame(height: height)
            .foregroundStyle(color)
            .accessibilityLabel("Scribble Golf Club")
    }
}

/// Money: gold when up, soft red when down.
private func moneyColor(_ money: String) -> Color {
    money.hasPrefix("+") ? flagGold.opacity(0.9) : money.hasPrefix("-") ? underPar : .white.opacity(0.8)
}

/// Red for under par, like the app's scorecards.
private func scoreColor(_ score: String) -> Color {
    score.hasPrefix("-") ? underPar : .white
}

struct ScribbleLiveLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: LeaderboardAttributes.self) { context in
            LockScreenBoard(attributes: context.attributes, state: context.state)
                .activityBackgroundTint(scribbleGreen)
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    ScribbleLogo(height: 20)
                        .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    StatusPill(status: context.state.status)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(context.attributes.title.uppercased())
                            .font(.caption2.weight(.heavy))
                            .tracking(0.5)
                            .foregroundStyle(flagGold)
                            .lineLimit(1)
                        BoardRows(rows: Array(context.state.rows.prefix(3)), compact: true)
                    }
                }
            } compactLeading: {
                Text(context.state.myPos ?? "⛳")
                    .font(.caption.weight(.bold))
                    .foregroundStyle(flagGold)
            } compactTrailing: {
                Text(context.state.myScore ?? context.state.status)
                    .font(.caption.weight(.bold))
                    .foregroundStyle(scoreColor(context.state.myScore ?? ""))
            } minimal: {
                Text(context.state.myPos ?? "⛳")
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(flagGold)
            }
            .keylineTint(flagGold)
        }
    }
}

/// The lock-screen card: title, round, LIVE, then the board.
struct LockScreenBoard: View {
    let attributes: LeaderboardAttributes
    let state: LeaderboardAttributes.ContentState

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .center, spacing: 10) {
                ScribbleLogo(height: 30)
                Rectangle()
                    .fill(.white.opacity(0.25))
                    .frame(width: 1, height: 26)
                VStack(alignment: .leading, spacing: 1) {
                    Text(attributes.title.uppercased())
                        .font(.caption.weight(.heavy))
                        .tracking(0.6)
                        .foregroundStyle(flagGold)
                        .lineLimit(1)
                    Text(attributes.subtitle)
                        .font(.caption2)
                        .foregroundStyle(.white.opacity(0.75))
                        .lineLimit(1)
                }
                Spacer(minLength: 8)
                StatusPill(status: state.status)
            }
            BoardRows(rows: state.rows, compact: false)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 14)
    }
}

struct StatusPill: View {
    let status: String

    var body: some View {
        let live = status == "Live"
        HStack(spacing: 4) {
            if live {
                Circle().fill(underPar).frame(width: 6, height: 6)
            }
            Text(status.uppercased())
                .font(.caption2.weight(.heavy))
                .tracking(0.5)
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 3)
        .background(live ? deepGreen : Color.white.opacity(0.15), in: Capsule())
        .foregroundStyle(.white)
    }
}

/// Position | name | score | thru, one line each; your row in gold.
struct BoardRows: View {
    let rows: [LeaderboardAttributes.Row]
    let compact: Bool

    /// Casual rounds add a money column; the thru column then drops "Thru".
    private var hasExtra: Bool { rows.contains { $0.extra != nil } }

    var body: some View {
        VStack(spacing: compact ? 3 : 5) {
            ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                HStack(spacing: 8) {
                    Text(row.pos)
                        .frame(width: 30, alignment: .leading)
                        .foregroundStyle(row.me ? flagGold : .white.opacity(0.7))
                    Text(row.me ? "\(row.name) (you)" : row.name)
                        .lineLimit(1)
                        .foregroundStyle(row.me ? flagGold : .white)
                    Spacer(minLength: 4)
                    Text(row.score)
                        .monospacedDigit()
                        .foregroundStyle(row.me ? flagGold : scoreColor(row.score))
                    Text(row.thru.isEmpty ? "–" : (row.thru == "F" ? "F" : (hasExtra ? row.thru : "Thru \(row.thru)")))
                        .frame(width: hasExtra ? 26 : (compact ? 52 : 58), alignment: .trailing)
                        .foregroundStyle(.white.opacity(0.7))
                    if hasExtra {
                        Text(row.extra ?? "")
                            .monospacedDigit()
                            .frame(width: compact ? 50 : 56, alignment: .trailing)
                            .foregroundStyle(row.me ? flagGold : moneyColor(row.extra ?? ""))
                    }
                }
                .font((compact ? Font.caption : Font.subheadline).weight(row.me ? .bold : .medium))
            }
        }
    }
}
