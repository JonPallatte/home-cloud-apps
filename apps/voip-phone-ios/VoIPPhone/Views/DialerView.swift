import SwiftUI

struct DialerView: View {
    @EnvironmentObject var sip: SIPManager
    @State private var number = ""

    private let keys: [[(String, String)]] = [
        [("1", ""), ("2", "ABC"), ("3", "DEF")],
        [("4", "GHI"), ("5", "JKL"), ("6", "MNO")],
        [("7", "PQRS"), ("8", "TUV"), ("9", "WXYZ")],
        [("*", ""), ("0", "+"), ("#", "")]
    ]

    var body: some View {
        VStack(spacing: 18) {
            HStack(spacing: 6) {
                Circle().fill(sip.registration == .registered ? .green : .gray).frame(width: 8, height: 8)
                Text("\(sip.registration.label) · \(sip.network.rawValue)")
                    .font(.footnote).foregroundStyle(.secondary)
            }
            .padding(.top)

            Spacer()

            TextField("Number or SIP address", text: $number)
                .font(.system(size: 34, weight: .light))
                .multilineTextAlignment(.center)
                .keyboardType(.phonePad)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .padding(.horizontal)

            ForEach(keys.indices, id: \.self) { row in
                HStack(spacing: 28) {
                    ForEach(keys[row], id: \.0) { key in
                        Button { number.append(key.0) } label: {
                            VStack(spacing: 0) {
                                Text(key.0).font(.system(size: 32))
                                if !key.1.isEmpty { Text(key.1).font(.caption2).foregroundStyle(.secondary) }
                            }
                            .frame(width: 78, height: 78)
                            .background(Circle().fill(Color(.systemGray5)))
                        }
                        .foregroundStyle(.primary)
                        .simultaneousGesture(LongPressGesture().onEnded { _ in
                            if key.0 == "0" { number.append("+") }
                        })
                    }
                }
            }

            HStack(spacing: 28) {
                Color.clear.frame(width: 78, height: 78)
                Button { sip.dial(number) } label: {
                    Image(systemName: "phone.fill").font(.title)
                        .frame(width: 78, height: 78)
                        .background(Circle().fill(.green))
                        .foregroundStyle(.white)
                }
                .disabled(number.isEmpty || sip.registration != .registered)
                Button { if !number.isEmpty { number.removeLast() } } label: {
                    Image(systemName: "delete.left").font(.title2)
                        .frame(width: 78, height: 78)
                }
                .foregroundStyle(.secondary)
                .opacity(number.isEmpty ? 0 : 1)
            }
            Spacer()
        }
    }
}
