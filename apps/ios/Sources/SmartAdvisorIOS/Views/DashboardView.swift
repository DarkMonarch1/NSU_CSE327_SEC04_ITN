import SwiftUI

public struct DashboardView: View {
    @ObservedObject var viewModel: SmartAdvisorViewModel
    @Binding var showSettings: Bool
    @Binding var selectedTab: Int

    public init(viewModel: SmartAdvisorViewModel, showSettings: Binding<Bool>, selectedTab: Binding<Int>) {
        self.viewModel = viewModel
        self._showSettings = showSettings
        self._selectedTab = selectedTab
    }

    public var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    if let student = viewModel.student {
                        welcomeBanner(student)
                        priorityWindowCard(student)
                        creditSummaryCard(student)
                        stagedQuickChips
                        recentAuditCard
                    } else if viewModel.isLoading {
                        ProgressView("Syncing with NSU RDS Gateway...")
                            .padding(.top, 60)
                    } else {
                        connectionErrorCard
                    }
                }
                .padding(16)
            }
            .background(FigmaTheme.pageBackground)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    HStack(spacing: 6) {
                        Circle()
                            .fill(viewModel.isSSEConnected ? FigmaTheme.emerald : FigmaTheme.amber)
                            .frame(width: 8, height: 8)
                        Text(viewModel.isSSEConnected ? "RDS Sync Live" : "Reconnecting")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(FigmaTheme.textSecondary)
                    }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        showSettings = true
                    } label: {
                        Image(systemName: "gearshape")
                            .foregroundStyle(FigmaTheme.inkDark)
                    }
                }
            }
            .refreshable {
                await viewModel.loadBootstrap()
            }
        }
    }

    private func welcomeBanner(_ student: StudentProfile) -> some View {
        HStack(spacing: 12) {
            ZStack(alignment: .bottomTrailing) {
                Circle()
                    .fill(FigmaTheme.tealDeep.opacity(0.15))
                    .frame(width: 48, height: 48)
                    .overlay(
                        Text(String(student.name.prefix(2)).uppercased())
                            .font(.system(size: 16, weight: .bold))
                            .foregroundStyle(FigmaTheme.tealDeep)
                    )
                Circle()
                    .fill(FigmaTheme.tealDeep)
                    .frame(width: 12, height: 12)
                    .overlay(Circle().stroke(.white, lineWidth: 2))
            }

            VStack(alignment: .leading, spacing: 2) {
                Text("Good morning, \(student.name.components(separatedBy: " ").first ?? student.name)")
                    .font(.system(size: 18, weight: .semibold))
                    .foregroundStyle(FigmaTheme.textPrimary)
                Text("ID: \(student.id) • \(student.standing)")
                    .font(.system(size: 12))
                    .foregroundStyle(FigmaTheme.textSecondary)
            }

            Spacer()

            Button {
                selectedTab = 4 // Alerts Tab
            } label: {
                ZStack(alignment: .topTrailing) {
                    Circle()
                        .fill(FigmaTheme.mutedSurface)
                        .frame(width: 40, height: 40)
                        .overlay(
                            Image(systemName: "bell.fill")
                                .font(.system(size: 16))
                                .foregroundStyle(FigmaTheme.inkDark)
                        )
                    if viewModel.unreadAlertsCount > 0 {
                        Text("\(viewModel.unreadAlertsCount)")
                            .font(.system(size: 10, weight: .bold))
                            .foregroundStyle(.white)
                            .frame(width: 16, height: 16)
                            .background(FigmaTheme.crimson)
                            .clipShape(Circle())
                            .offset(x: 2, y: -2)
                    }
                }
            }
        }
        .figmaCard(cornerRadius: 12, padding: 16)
    }

    private func priorityWindowCard(_ student: StudentProfile) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                HStack(spacing: 6) {
                    Image(systemName: "bolt.fill")
                        .font(.system(size: 11))
                    Text("PRIORITY WINDOW")
                        .font(.system(size: 11, weight: .bold))
                        .tracking(0.5)
                }
                .foregroundStyle(FigmaTheme.cyanLight)
                .padding(.horizontal, 10)
                .padding(.vertical, 4)
                .background(FigmaTheme.cyanLight.opacity(0.2))
                .clipShape(Capsule())

                Spacer()

                HStack(spacing: 4) {
                    Image(systemName: "clock")
                        .font(.system(size: 11))
                    Text("Slot: 11:00 AM – 01:00 PM")
                        .font(.system(size: 11, weight: .semibold))
                }
                .foregroundStyle(FigmaTheme.slateSubtle)
                .padding(.horizontal, 8)
                .padding(.vertical, 4)
                .background(.white.opacity(0.1))
                .clipShape(Capsule())
            }

            VStack(alignment: .leading, spacing: 6) {
                Text("Advising window closes in")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(FigmaTheme.slateSubtle)

                HStack(spacing: 6) {
                    countdownBox("02")
                    Text(":")
                        .font(.system(size: 32, weight: .bold))
                        .foregroundStyle(FigmaTheme.tealDeep)
                    countdownBox("14")
                    Text(":")
                        .font(.system(size: 32, weight: .bold))
                        .foregroundStyle(FigmaTheme.tealDeep)
                    countdownBox("34")
                    Text("HRS")
                        .font(.system(size: 11, weight: .bold))
                        .foregroundStyle(FigmaTheme.slateSubtle)
                        .padding(.leading, 4)
                }
            }

            HStack {
                Text("\(viewModel.stagedSections.count) courses staged in plan")
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(.white.opacity(0.85))
                Spacer()
                Text(viewModel.hasLocalClash ? "Clash Alert" : "Cart Ready")
                    .font(.system(size: 11, weight: .bold))
                    .foregroundStyle(viewModel.hasLocalClash ? FigmaTheme.crimson : FigmaTheme.emeraldText)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 4)
                    .background(viewModel.hasLocalClash ? FigmaTheme.crimsonBg : FigmaTheme.emeraldBg)
                    .clipShape(Capsule())
            }
        }
        .padding(20)
        .background(FigmaTheme.navyCard)
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .shadow(color: .black.opacity(0.12), radius: 8, y: 4)
    }

    private func countdownBox(_ value: String) -> some View {
        Text(value)
            .font(.system(size: 30, weight: .bold, design: .rounded))
            .foregroundStyle(.white)
            .padding(.horizontal, 10)
            .padding(.vertical, 4)
            .background(.white.opacity(0.1))
            .clipShape(RoundedRectangle(cornerRadius: 8))
    }

    private func creditSummaryCard(_ student: StudentProfile) -> some View {
        let maxTermCredits = 15.0
        let pct = min(1.0, viewModel.totalStagedCredits / maxTermCredits)

        return HStack(spacing: 16) {
            ZStack {
                Circle()
                    .stroke(FigmaTheme.mutedSurface, lineWidth: 10)
                Circle()
                    .trim(from: 0, to: pct)
                    .stroke(FigmaTheme.tealDeep, style: StrokeStyle(lineWidth: 10, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                VStack(spacing: 0) {
                    Text("\(Int(pct * 100))%")
                        .font(.system(size: 16, weight: .bold))
                        .foregroundStyle(FigmaTheme.textPrimary)
                    Text("Utilized")
                        .font(.system(size: 10))
                        .foregroundStyle(FigmaTheme.textMuted)
                }
            }
            .frame(width: 78, height: 78)

            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Text("Credit Summary")
                        .font(.system(size: 15, weight: .bold))
                        .foregroundStyle(FigmaTheme.textPrimary)
                    Spacer()
                    Text(viewModel.hasLocalClash ? "Clash" : "No Clashes")
                        .font(.system(size: 11, weight: .semibold))
                        .foregroundStyle(viewModel.hasLocalClash ? FigmaTheme.crimson : FigmaTheme.emeraldText)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 3)
                        .background(viewModel.hasLocalClash ? FigmaTheme.crimsonBg : FigmaTheme.emeraldBg)
                        .clipShape(Capsule())
                }

                Text("\(String(format: "%.0f", viewModel.totalStagedCredits)) / 15 Credits")
                    .font(.system(size: 18, weight: .heavy))
                    .foregroundStyle(FigmaTheme.tealDeep)

                Text("Degree: \(student.creditsCompleted)/\(student.creditsTotal) cr • CGPA \(String(format: "%.2f", student.cgpa))")
                    .font(.system(size: 11))
                    .foregroundStyle(FigmaTheme.textSecondary)
            }
        }
        .figmaCard(cornerRadius: 12, padding: 16)
    }

    private var stagedQuickChips: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Staged Plan")
                    .font(.system(size: 14, weight: .bold))
                    .foregroundStyle(FigmaTheme.textPrimary)
                Spacer()
                Button("Open Builder →") {
                    selectedTab = 2
                }
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(FigmaTheme.tealPrimary)
            }

            if viewModel.stagedSections.isEmpty {
                Text("No courses staged yet. Browse the Catalog to add sections.")
                    .font(.system(size: 12))
                    .foregroundStyle(FigmaTheme.textMuted)
            } else {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(viewModel.stagedSections) { sec in
                            HStack(spacing: 6) {
                                Text(sec.courseCode.replacingOccurrences(of: " ", with: ""))
                                    .font(.system(size: 12, weight: .bold))
                                Text("• \(sec.sectionNumber)")
                                    .font(.system(size: 11))
                                    .foregroundStyle(FigmaTheme.textSecondary)
                            }
                            .padding(.horizontal, 12)
                            .padding(.vertical, 6)
                            .background(FigmaTheme.cyanSoft)
                            .foregroundStyle(FigmaTheme.tealDeep)
                            .clipShape(Capsule())
                        }
                    }
                }
            }
        }
        .figmaCard(cornerRadius: 12, padding: 16)
    }

    private var recentAuditCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Recent RDS Activity")
                .font(.system(size: 14, weight: .bold))
                .foregroundStyle(FigmaTheme.textPrimary)

            ForEach(viewModel.auditLog.prefix(4)) { item in
                HStack(alignment: .top, spacing: 10) {
                    Circle()
                        .fill(badgeColor(item.badgeType))
                        .frame(width: 8, height: 8)
                        .padding(.top, 5)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(item.action)
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(FigmaTheme.textPrimary)
                        Text(item.details)
                            .font(.system(size: 11))
                            .foregroundStyle(FigmaTheme.textSecondary)
                    }
                    Spacer()
                }
                if item.id != viewModel.auditLog.prefix(4).last?.id {
                    Divider()
                }
            }
        }
        .figmaCard(cornerRadius: 12, padding: 16)
    }

    private var connectionErrorCard: some View {
        VStack(spacing: 12) {
            Image(systemName: "wifi.exclamationmark")
                .font(.largeTitle)
                .foregroundStyle(FigmaTheme.amber)
            Text("Unable to reach NSU Gateway")
                .font(.headline)
            Text(viewModel.errorMessage ?? "Ensure services/api is running on \(viewModel.apiBaseURL)")
                .font(.caption)
                .multilineTextAlignment(.center)
                .foregroundStyle(FigmaTheme.textSecondary)
            Button("Retry") {
                Task { await viewModel.loadBootstrap() }
            }
            .buttonStyle(.borderedProminent)
            .tint(FigmaTheme.tealPrimary)
        }
        .figmaCard(cornerRadius: 12, padding: 20)
    }

    private func badgeColor(_ type: String) -> Color {
        switch type {
        case "emerald": return FigmaTheme.emerald
        case "amber": return FigmaTheme.amber
        case "crimson": return FigmaTheme.crimson
        default: return FigmaTheme.tealPrimary
        }
    }
}
