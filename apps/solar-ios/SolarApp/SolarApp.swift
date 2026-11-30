import SwiftUI

@main
struct SolarApp: App {
    var body: some Scene {
        WindowGroup {
            RootTabView()
        }
    }
}

/// Three tabs: the live dashboard, historical charts, and the event log - Settings is reached
/// from a toolbar button on the Dashboard tab (its own screen is a sheet, not a fourth tab),
/// since it's a one-time setup step rather than something checked routinely.
struct RootTabView: View {
    var body: some View {
        TabView {
            DashboardView()
                .tabItem { Label("Dashboard", systemImage: "sun.max.fill") }
            NavigationStack { HistoryView() }
                .tabItem { Label("History", systemImage: "chart.bar.fill") }
            NavigationStack { EventLogView() }
                .tabItem { Label("Events", systemImage: "list.bullet.rectangle") }
        }
    }
}
