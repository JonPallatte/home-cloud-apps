import SwiftUI

struct InCallView: View {
    @EnvironmentObject var sip: SIPManager
    @State private var showKeypad = false
    @State private var dtmf = ""

    var body: some View {
        let call = sip.activeCall
        VStack(spacing: 24) {
            Spacer().frame(height: 40)
            Text(call?.remote ?? "").font(.largeTitle).lineLimit(1).minimumScaleFactor(0.5)

            if let start = call?.startedAt, call?.isConnected == true {
                TimelineView(.periodic(from: start, by: 1)) { ctx in
                    Text(duration(from: start, to: ctx.date)).font(.title3.monospacedDigit())
                }
            } else {
                Text(call?.state ?? "").font(.title3).foregroundStyle(.secondary)
            }

            if call?.isConnected == true {
                HStack(spacing: 12) {
                    Label(call?.codec ?? "—", systemImage: "waveform")
                    Label(sip.network.rawValue, systemImage: sip.network == .wifi ? "wifi" : "antenna.radiowaves.left.and.right")
                    QualityBars(score: call?.quality ?? 0)
                }
                .font(.footnote).foregroundStyle(.secondary)
            }

            if showKeypad {
                Text(dtmf).font(.title2.monospacedDigit()).frame(height: 30)
                DTMFPad { d in dtmf.append(d); sip.sendDTMF(d) }
            }

            Spacer()

            if call?.isIncoming == true && call?.isConnected == false {
                HStack(spacing: 80) {
                    RoundButton(icon: "phone.down.fill", color: .red) { sip.hangUp() }
                    RoundButton(icon: "phone.fill", color: .green) { sip.answer() }
                }
            } else {
                HStack(spacing: 32) {
                    ToggleButton(icon: sip.isMuted ? "mic.slash.fill" : "mic.fill", label: "Mute", on: sip.isMuted) { sip.isMuted.toggle() }
                    ToggleButton(icon: "circle.grid.3x3.fill", label: "Keypad", on: showKeypad) { showKeypad.toggle() }
                    ToggleButton(icon: "speaker.wave.3.fill", label: "Speaker", on: sip.isSpeaker) { sip.isSpeaker.toggle() }
                }
                RoundButton(icon: "phone.down.fill", color: .red) { sip.hangUp() }
            }
            Spacer().frame(height: 30)
        }
        .padding()
    }

    private func duration(from: Date, to: Date) -> String {
        let s = max(0, Int(to.timeIntervalSince(from)))
        return String(format: "%02d:%02d", s / 60, s % 60)
    }
}

private struct QualityBars: View {
    let score: Float   // 0–5
    var body: some View {
        HStack(alignment: .bottom, spacing: 2) {
            ForEach(1...4, id: \.self) { i in
                RoundedRectangle(cornerRadius: 1)
                    .fill(Float(i) <= (score / 5 * 4).rounded() ? Color.green : Color.gray.opacity(0.4))
                    .frame(width: 4, height: CGFloat(4 + i * 3))
            }
        }
    }
}

private struct RoundButton: View {
    let icon: String, color: Color, action: () -> Void
    var body: some View {
        Button(action: action) {
            Image(systemName: icon).font(.title)
                .frame(width: 78, height: 78)
                .background(Circle().fill(color)).foregroundStyle(.white)
        }
    }
}

private struct ToggleButton: View {
    let icon: String, label: String, on: Bool, action: () -> Void
    var body: some View {
        Button(action: action) {
            VStack {
                Image(systemName: icon).font(.title2)
                    .frame(width: 70, height: 70)
                    .background(Circle().fill(on ? Color.primary : Color(.systemGray5)))
                    .foregroundStyle(on ? Color(.systemBackground) : .primary)
                Text(label).font(.caption).foregroundStyle(.primary)
            }
        }
    }
}

private struct DTMFPad: View {
    let onPress: (Character) -> Void
    private let rows = ["123", "456", "789", "*0#"]
    var body: some View {
        VStack(spacing: 10) {
            ForEach(rows, id: \.self) { row in
                HStack(spacing: 20) {
                    ForEach(Array(row), id: \.self) { d in
                        Button { onPress(d) } label: {
                            Text(String(d)).font(.title2)
                                .frame(width: 60, height: 60)
                                .background(Circle().fill(Color(.systemGray5)))
                        }
                        .foregroundStyle(.primary)
                    }
                }
            }
        }
    }
}
