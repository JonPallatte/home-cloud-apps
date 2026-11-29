import SwiftUI

@main
struct VoIPPhoneApp: App {
    @StateObject private var sip = SIPManager.shared

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(sip)
                .onAppear { sip.start() }
        }
    }
}

struct ContentView: View {
    @EnvironmentObject var sip: SIPManager

    var body: some View {
        TabView {
            DialerView()
                .tabItem { Label("Keypad", systemImage: "circle.grid.3x3.fill") }
            AccountView()
                .tabItem { Label("Account", systemImage: "person.crop.circle") }
        }
        .fullScreenCover(isPresented: .constant(sip.activeCall != nil)) {
            InCallView().environmentObject(sip)
        }
    }
}
