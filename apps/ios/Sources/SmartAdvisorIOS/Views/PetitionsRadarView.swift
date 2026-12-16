import SwiftUI

public struct PetitionsRadarView: View {
    @ObservedObject var viewModel: SmartAdvisorViewModel
    private let filterOptions = ["All", "Approved", "Pending", "Waitlisted", "Rejected"]

    public init(viewModel: SmartAdvisorViewModel) {
        self.viewModel = viewModel
    }

    private var filteredExceptions: [ExceptionCase] {
        if viewModel.selectedPetitionFilter == "All" {
            return viewModel.exceptions
        }
        return viewModel.exceptions.filter {
            $0.status.lowercased() == viewModel.selectedPetitionFilter.lowercased()
        }
    }

    public var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                statusHeader
                filterBar

                List {
                    Section("Seat Requests & Petitions") {
                        if filteredExceptions.isEmpty {
                            Text("No petitions in '\(viewModel.selectedPetitionFilter)' status.")
                                .font(.subheadline)
                                .foregroundStyle(FigmaTheme.textMuted)
                        } else {
                            ForEach(filteredExceptions) { item in
                                petitionCard(item)
                            }
                        }
                    }

                    Section("Academic Senate Bypass Rules") {
                        ForEach(viewModel.bypassRules) { rule in
                            HStack {
                                VStack(alignment: .leading, spacing: 3) {
                                    Text("\(rule.code) • \(rule.title)")
                                        .font(.system(size: 13, weight: .bold))
                                    Text(rule.description)
                                        .font(.system(size: 11))
                                        .foregroundStyle(FigmaTheme.textSecondary)
                                }
                                Spacer()
                                Text(rule.enabled ? "Active" : "Bypassed")
                                    .font(.system(size: 10, weight: .bold))
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 4)
                                    .background(rule.enabled ? FigmaTheme.emeraldBg : FigmaTheme.amberBg)
                                    .foregroundStyle(rule.enabled ? FigmaTheme.emeraldText : FigmaTheme.amber)
                                    .clipShape(Capsule())
                            }
                            .padding(.vertical, 2)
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
            .navigationTitle("Seat Requests & Petitions")
            .navigationBarTitleDisplayMode(.inline)
        }
    }

    private var statusHeader: some View {
        HStack {
            Text("Synced with RDS Registrar • Phase 2")
                .font(.caption.weight(.medium))
                .foregroundStyle(FigmaTheme.textSecondary)
            Spacer()
            Label("Live Push", systemImage: "antenna.radiowaves.left.and.right")
                .font(.caption2.bold())
                .foregroundStyle(FigmaTheme.emeraldText)
                .padding(.horizontal, 8)
                .padding(.vertical, 3)
                .background(FigmaTheme.emeraldBg)
                .clipShape(Capsule())
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        .background(FigmaTheme.cardSurface)
    }

    private var filterBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(filterOptions, id: \.self) { option in
                    let isSelected = viewModel.selectedPetitionFilter == option
                    Button {
                        viewModel.selectedPetitionFilter = option
                    } label: {
                        Text(option)
                            .font(.system(size: 12, weight: .semibold))
                            .padding(.horizontal, 12)
                            .padding(.vertical, 6)
                            .background(isSelected ? FigmaTheme.inkDark : FigmaTheme.cardSurface)
                            .foregroundStyle(isSelected ? .white : FigmaTheme.textSecondary)
                            .clipShape(Capsule())
                            .overlay(
                                Capsule().stroke(isSelected ? Color.clear : FigmaTheme.borderSubtle, lineWidth: 1)
                            )
                    }
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
        }
        .background(FigmaTheme.pageBackground)
    }

    private func petitionCard(_ item: ExceptionCase) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("\(item.courseCode) • Sec \(item.sectionNumber)")
                    .font(.system(size: 15, weight: .heavy))
                    .foregroundStyle(FigmaTheme.inkDark)
                Spacer()
                statusPill(item.status)
            }

            Text(item.courseTitle)
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(FigmaTheme.textPrimary)

            Text("\(item.id) • \(item.category)")
                .font(.system(size: 11, design: .monospaced))
                .foregroundStyle(FigmaTheme.textMuted)

            Text(item.statement)
                .font(.system(size: 12))
                .foregroundStyle(FigmaTheme.textSecondary)
                .lineLimit(2)

            Divider()

            VStack(alignment: .leading, spacing: 4) {
                Text("AUDIT TIMELINE")
                    .font(.system(size: 10, weight: .bold))
                    .foregroundStyle(FigmaTheme.textMuted)
                HStack {
                    Image(systemName: "clock.arrow.circlepath")
                        .font(.system(size: 11))
                        .foregroundStyle(FigmaTheme.tealPrimary)
                    Text("Submitted via Advising Cart • \(item.submittedAt)")
                        .font(.system(size: 11))
                        .foregroundStyle(FigmaTheme.textSecondary)
                }
            }
        }
        .padding(.vertical, 4)
    }

    private func statusPill(_ status: String) -> some View {
        let bg: Color
        let fg: Color
        switch status.lowercased() {
        case "approved":
            bg = FigmaTheme.emeraldBg; fg = FigmaTheme.emeraldText
        case "rejected":
            bg = FigmaTheme.crimsonBg; fg = FigmaTheme.crimson
        case "flagged", "waitlisted":
            bg = FigmaTheme.amberBg; fg = FigmaTheme.amber
        default:
            bg = FigmaTheme.cyanSoft; fg = FigmaTheme.tealDeep
        }
        return Text(status.uppercased())
            .font(.system(size: 10, weight: .bold))
            .padding(.horizontal, 8)
            .padding(.vertical, 4)
            .background(bg)
            .foregroundStyle(fg)
            .clipShape(Capsule())
    }
}
