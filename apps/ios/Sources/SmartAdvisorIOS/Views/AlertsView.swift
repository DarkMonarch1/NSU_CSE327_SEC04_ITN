import SwiftUI

// Matches Figma frame 3311:4332 (Notifications & Alerts)
public struct AlertsView: View {
    @ObservedObject var viewModel: SmartAdvisorViewModel
    @State private var selectedFilter: String = "All"

    private let filters = ["All", "Seats", "Decisions"]

    public init(viewModel: SmartAdvisorViewModel) {
        self.viewModel = viewModel
    }

    private var filteredLogs: [AuditLogItem] {
        switch selectedFilter {
        case "Seats":
            return viewModel.auditLog.filter {
                $0.action.lowercased().contains("seat") ||
                $0.action.lowercased().contains("section") ||
                $0.action.lowercased().contains("capacity")
            }
        case "Decisions":
            return viewModel.auditLog.filter {
                $0.action.lowercased().contains("exception") ||
                $0.action.lowercased().contains("rule") ||
                $0.action.lowercased().contains("lock")
            }
        default:
            return viewModel.auditLog
        }
    }

    public var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                gatewayBanner
                filterChips

                List {
                    if filteredLogs.isEmpty {
                        Text("No alerts in this category.")
                            .foregroundStyle(FigmaTheme.textMuted)
                    } else {
                        ForEach(filteredLogs) { item in
                            HStack(alignment: .top, spacing: 12) {
                                Circle()
                                    .fill(dotColor(item.badgeType))
                                    .frame(width: 10, height: 10)
                                    .padding(.top, 5)
                                VStack(alignment: .leading, spacing: 4) {
                                    HStack {
                                        Text(item.action)
                                            .font(.system(size: 14, weight: .bold))
                                            .foregroundStyle(FigmaTheme.inkDark)
                                        Spacer()
                                        Text(item.timestamp)
                                            .font(.system(size: 10))
                                            .foregroundStyle(FigmaTheme.textMuted)
                                    }
                                    Text(item.details)
                                        .font(.system(size: 12))
                                        .foregroundStyle(FigmaTheme.textSecondary)
                                    Text("Actor: \(item.actor)")
                                        .font(.system(size: 11, weight: .medium))
                                        .foregroundStyle(FigmaTheme.tealPrimary)
                                }
                            }
                            .padding(.vertical, 4)
                        }
                    }
                }
                .listStyle(.insetGrouped)
                .scrollContentBackground(.hidden)
                .background(FigmaTheme.pageBackground)
                .refreshable {
                    await viewModel.loadBootstrap()
                }
            }
            .navigationTitle("Alerts & Updates")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Mark read") {
                        viewModel.markAllAlertsRead()
                    }
                    .font(.caption.bold())
                    .foregroundStyle(FigmaTheme.tealPrimary)
                }
            }
        }
    }

    private var gatewayBanner: some View {
        HStack {
            Circle()
                .fill(viewModel.isSSEConnected ? FigmaTheme.emerald : FigmaTheme.amber)
                .frame(width: 8, height: 8)
            Text(viewModel.isSSEConnected ? "Connected to NSU Gateway SSE" : "Reconnecting to NSU Gateway...")
                .font(.caption.weight(.medium))
                .foregroundStyle(FigmaTheme.textSecondary)
            Spacer()
            Button("Retry") {
                Task { await viewModel.loadBootstrap() }
            }
            .font(.caption.bold())
            .foregroundStyle(FigmaTheme.tealPrimary)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        .background(FigmaTheme.cardSurface)
    }

    private var filterChips: some View {
        HStack(spacing: 8) {
            ForEach(filters, id: \.self) { chip in
                let isSelected = selectedFilter == chip
                Button {
                    selectedFilter = chip
                } label: {
                    Text(chip)
                        .font(.system(size: 12, weight: .semibold))
                        .padding(.horizontal, 14)
                        .padding(.vertical, 6)
                        .background(isSelected ? FigmaTheme.inkDark : FigmaTheme.cardSurface)
                        .foregroundStyle(isSelected ? .white : FigmaTheme.textSecondary)
                        .clipShape(Capsule())
                        .overlay(
                            Capsule().stroke(isSelected ? Color.clear : FigmaTheme.borderSubtle, lineWidth: 1)
                        )
                }
            }
            Spacer()
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
        .background(FigmaTheme.pageBackground)
    }

    private func dotColor(_ type: String) -> Color {
        switch type {
        case "emerald": return FigmaTheme.emerald
        case "amber": return FigmaTheme.amber
        case "crimson": return FigmaTheme.crimson
        default: return FigmaTheme.tealPrimary
        }
    }
}
