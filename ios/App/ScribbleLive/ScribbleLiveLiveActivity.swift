//
//  ScribbleLiveLiveActivity.swift
//  The live leaderboard on the lock screen and in the Dynamic Island while a
//  league or tournament round is being played. The app sends the rows
//  (LeaderboardAttributes.ContentState); this file only draws them.
//

import ActivityKit
import WidgetKit
import SwiftUI

// The app's colors (src/styles.css tokens).
private let pine = Color(red: 24 / 255, green: 46 / 255, blue: 41 / 255)
private let logoGreen = Color(red: 6 / 255, green: 80 / 255, blue: 37 / 255)
private let citron = Color(red: 221 / 255, green: 244 / 255, blue: 155 / 255)
private let secondary = Color(red: 75 / 255, green: 91 / 255, blue: 85 / 255)
private let hairline = Color(red: 196 / 255, green: 206 / 255, blue: 198 / 255)
private let negative = Color(red: 163 / 255, green: 52 / 255, blue: 45 / 255)

/// "-3" -> "−3": a real minus sign, as wide as the plus.
private func signed(_ text: String) -> String {
    text.hasPrefix("-") ? "\u{2212}" + text.dropFirst() : text
}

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

/// Your place for the Dynamic Island, or a flag when there isn't one
/// (match play, not started).
struct PlaceBadge: View {
    let pos: String?

    var body: some View {
        if let pos, pos.first?.isLetter == true || pos.first?.isNumber == true {
            Text(pos)
        } else {
            Image(systemName: "flag.fill")
        }
    }
}

struct ScribbleLiveLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: LeaderboardAttributes.self) { context in
            LockScreenBoard(attributes: context.attributes, state: context.state)
                .activityBackgroundTint(.white)
                .activitySystemActionForegroundColor(pine)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    ScribbleLogo(height: 20)
                        .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    StatusPill(status: context.state.status, onBlack: true)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(context.attributes.title)
                            .font(.caption.weight(.bold))
                            .foregroundStyle(.white)
                            .lineLimit(1)
                        BoardRows(rows: islandRows(context.state.rows), scoreLabel: nil, compact: true)
                    }
                }
            } compactLeading: {
                PlaceBadge(pos: context.state.myPos)
                    .font(.caption.weight(.bold))
                    .foregroundStyle(citron)
            } compactTrailing: {
                Text(signed(context.state.myScore ?? context.state.status))
                    .font(.caption.weight(.bold))
                    .foregroundStyle(.white)
            } minimal: {
                PlaceBadge(pos: context.state.myPos)
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(citron)
            }
            .keylineTint(citron)
        }
    }
}

/// Three rows fit in the island: keep yours when it's the fourth.
private func islandRows(_ rows: [LeaderboardAttributes.Row]) -> [LeaderboardAttributes.Row] {
    let top = Array(rows.prefix(3))
    guard !top.contains(where: { $0.me }), let mine = rows.first(where: { $0.me }) else { return top }
    return Array(top.prefix(2)) + [mine]
}

/// The lock-screen card: logo, event, LIVE, then the board. iOS cuts the
/// card off at 160 points, so four rows have to fit in that (this is 158).
/// The white is painted here as well as set as the tint: iOS 26 draws the
/// tint alone as see-through glass.
struct LockScreenBoard: View {
    let attributes: LeaderboardAttributes
    let state: LeaderboardAttributes.ContentState

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack(alignment: .center, spacing: 10) {
                ScribbleLogo(height: 30, color: logoGreen)
                Rectangle()
                    .fill(hairline)
                    .frame(width: 1, height: 30)
                VStack(alignment: .leading, spacing: 0) {
                    Text(attributes.title)
                        .font(.system(size: 16, weight: .bold))
                        .foregroundStyle(pine)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                    Text(attributes.subtitle)
                        .font(.system(size: 12))
                        .foregroundStyle(secondary)
                        .lineLimit(1)
                }
                Spacer(minLength: 6)
                StatusPill(status: state.status, onBlack: false)
            }
            .frame(height: 32)
            .padding(.horizontal, 8)
            Rectangle().fill(hairline).frame(height: 1).padding(.horizontal, 8)
            BoardRows(rows: state.rows, scoreLabel: attributes.scoreLabel ?? "Score", compact: false)
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 7)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.white)
        .environment(\.colorScheme, .light)
    }
}

struct StatusPill: View {
    let status: String
    let onBlack: Bool

    var body: some View {
        let live = status == "Live"
        HStack(spacing: 4) {
            if live {
                Circle().fill(citron).frame(width: 6, height: 6)
            }
            Text(status.uppercased())
                .font(.system(size: 11, weight: .bold))
                .tracking(0.6)
        }
        .padding(.horizontal, 9)
        .padding(.vertical, 4)
        .background(onBlack ? Color.white.opacity(0.16) : pine, in: Capsule())
        .foregroundStyle(.white)
        .fixedSize()
    }
}

/// Position | name | score | thru (| money), aligned in columns; your row
/// on citron (citron text in the black Dynamic Island).
struct BoardRows: View {
    let rows: [LeaderboardAttributes.Row]
    let scoreLabel: String?
    let compact: Bool

    /// Casual rounds add a money column.
    private var hasExtra: Bool { rows.contains { $0.extra != nil } }
    /// Match rows have no position: the name starts at the edge.
    private var hasPos: Bool { rows.contains { !$0.pos.isEmpty } }

    private func columns(pos: Text, name: Text, score: Text, thru: Text, extra: Text) -> some View {
        HStack(spacing: 8) {
            if hasPos {
                pos.frame(width: compact ? 34 : 36, alignment: .leading)
            }
            name.lineLimit(1)
            Spacer(minLength: 4)
            score.lineLimit(1).frame(minWidth: 44, alignment: .trailing)
            thru.frame(width: 40, alignment: .trailing)
            if hasExtra {
                extra.lineLimit(1).minimumScaleFactor(0.8).frame(width: compact ? 56 : 62, alignment: .trailing)
            }
        }
        .monospacedDigit()
        .padding(.horizontal, compact ? 0 : 8)
    }

    private func moneyColor(_ row: LeaderboardAttributes.Row) -> Color {
        if compact { return row.me ? citron : .white }
        return (row.extra ?? "").hasPrefix("-") ? negative : pine
    }

    var body: some View {
        VStack(spacing: compact ? 3 : 0) {
            if let scoreLabel {
                columns(
                    pos: Text("POS"),
                    name: Text(hasPos ? "PLAYER" : "MATCH"),
                    score: Text(hasPos ? scoreLabel.uppercased() : "STATUS"),
                    thru: Text("THRU"),
                    extra: Text("MONEY")
                )
                .font(.system(size: 10, weight: .semibold))
                .tracking(0.6)
                .foregroundStyle(secondary)
                .frame(height: 13)
                .accessibilityHidden(true)
            }
            ForEach(Array(rows.enumerated()), id: \.offset) { i, row in
                columns(
                    pos: Text(row.pos),
                    name: Text(row.me ? "\(row.name) (you)" : row.name),
                    score: Text(signed(row.score)),
                    thru: Text(row.thru.isEmpty ? "–" : row.thru),
                    extra: Text(signed(row.extra ?? "")).foregroundColor(moneyColor(row))
                )
                .font(.system(size: compact ? 13 : 17, weight: row.me ? .bold : .semibold))
                .foregroundStyle(compact ? (row.me ? citron : .white) : pine)
                .frame(height: compact ? 17 : 23)
                .background {
                    if row.me && !compact {
                        RoundedRectangle(cornerRadius: 7).fill(citron)
                    }
                }
                .overlay(alignment: .bottom) {
                    // Hairlines between rows, not touching your highlight.
                    if !compact && !row.me && i < rows.count - 1 && !rows[i + 1].me {
                        Rectangle().fill(hairline).frame(height: 0.5).padding(.horizontal, 8)
                    }
                }
                .accessibilityElement(children: .combine)
            }
        }
    }
}
