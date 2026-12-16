import SwiftUI

@main
public struct SmartAdvisorIOSApp: App {
    @StateObject private var viewModel = SmartAdvisorViewModel()
    @AppStorage("isSignedIn") private var isSignedIn: Bool = false
    @State private var showSettings = false
    @State private var selectedTab: Int = 0

    public init() {}

    public var body: some Scene {
        WindowGroup {
            Group {
                if isSignedIn {
                    mainTabView
                        .task {
                            await viewModel.start()
                        }
                } else {
                    LoginView(viewModel: viewModel, isSignedIn: $isSignedIn)
                }
            }
            .tint(FigmaTheme.tealPrimary)
            .sheet(isPresented: $showSettings) {
                APISettingsSheet(viewModel: viewModel, isPresented: $showSettings, isSignedIn: $isSignedIn)
            }
        }
    }

    private var mainTabView: some View {
        TabView(selection: $selectedTab) {
            DashboardView(viewModel: viewModel, showSettings: $showSettings, selectedTab: $selectedTab)
                .tabItem {
                    Label("Home", systemImage: "house.fill")
                }
                .tag(0)

            CatalogView(viewModel: viewModel, selectedTab: $selectedTab)
                .tabItem {
                    Label("Catalog", systemImage: "books.vertical.fill")
                }
                .tag(1)

            ScheduleView(viewModel: viewModel, selectedTab: $selectedTab)
                .tabItem {
                    Label("Schedule", systemImage: "calendar")
                }
                .badge(viewModel.stagedSections.count)
                .tag(2)

            PetitionsRadarView(viewModel: viewModel)
                .tabItem {
                    Label("Petitions", systemImage: "doc.text.magnifyingglass")
                }
                .tag(3)

            AlertsView(viewModel: viewModel)
                .tabItem {
                    Label("Alerts", systemImage: "bell.badge.fill")
                }
                .badge(viewModel.unreadAlertsCount)
                .tag(4)
        }
    }
}

private struct APISettingsSheet: View {
    @ObservedObject var viewModel: SmartAdvisorViewModel
    @Binding var isPresented: Bool
    @Binding var isSignedIn: Bool
    @State private var urlDraft: String = ""

    var body: some View {
        NavigationStack {
            Form {
                Section("Backend API Endpoint") {
                    TextField("http://localhost:4000", text: $urlDraft)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .keyboardType(.URL)
                    Text("Use http://localhost:4000 on iOS Simulator, or your Mac's LAN IP (e.g. http://192.168.x.x:4000) on a physical iPhone.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }

                Section("Demo & Session Controls") {
                    Button("Reset Backend Demo State", role: .destructive) {
                        Task {
                            await viewModel.resetDemo()
                            isPresented = false
                        }
                    }

                    Button("Sign Out to Login Screen") {
                        viewModel.stopSSE()
                        isSignedIn = false
                        isPresented = false
                    }
                }
            }
            .navigationTitle("Connection Settings")
            .navigationBarTitleDisplayMode(.inline)
            .onAppear {
                urlDraft = viewModel.apiBaseURL
            }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { isPresented = false }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        let trimmed = urlDraft.trimmingCharacters(in: .whitespacesAndNewlines)
                        if !trimmed.isEmpty {
                            Task { await viewModel.updateBaseURL(trimmed) }
                        }
                        isPresented = false
                    }
                }
            }
        }
    }
}
