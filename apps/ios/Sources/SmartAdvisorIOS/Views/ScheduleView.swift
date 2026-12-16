import SwiftUI

public struct ScheduleView: View {
    @ObservedObject var viewModel: SmartAdvisorViewModel
    @Binding var selectedTab: Int

    public init(viewModel: SmartAdvisorViewModel, selectedTab: Binding<Int>) {
        self.viewModel = viewModel
        self._selectedTab = selectedTab
    }

    public var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    aiOptimizationHeader
                    metricsSummaryRow
                    weeklyTimetableCard
                    stagedCoursesListCard
                    lockScheduleButton
                    if let receipt = viewModel.receipt {
                        receiptCard(receipt)
                    }
                }
                .padding(16)
            }
            .background(FigmaTheme.pageBackground)
            .navigationTitle("Instant Schedule")
            .navigationBarTitleDisplayMode(.inline)
            .refreshable {
                await viewModel.loadBootstrap()
            }
            .sheet(item: Binding(
                get: { viewModel.activeApprovedReceipt.map { ReceiptSheetWrapper(receipt: $0) } },
                set: { if $0 == nil { viewModel.activeApprovedReceipt = nil } }
            )) { wrapper in
                ApprovedInstantlySheet(
                    receipt: wrapper.receipt,
                    onViewSchedule: {
                        viewModel.activeApprovedReceipt = nil
                    },
                    onBrowseMore: {
                        viewModel.activeApprovedReceipt = nil
                        selectedTab = 1
                    }
                )
            }
        }
    }

    private var aiOptimizationHeader: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Label("AI Builder", systemImage: "sparkles")
                    .font(.system(size: 12, weight: .bold))
                    .foregroundStyle(FigmaTheme.tealPrimary)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 4)
                    .background(FigmaTheme.cyanSoft)
                    .clipShape(Capsule())
                Spacer()
                Text("Live Sync: P2")
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundStyle(FigmaTheme.emeraldText)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 3)
                    .background(FigmaTheme.emeraldBg)
                    .clipShape(Capsule())
            }

            Text("Conflict-Free Academic Optimization")
                .font(.system(size: 16, weight: .bold))
                .foregroundStyle(FigmaTheme.inkDark)

            Picker("Strategy", selection: $viewModel.selectedScheduleStrategy) {
                Text("Milestone First").tag("Milestone First")
                Text("Minimize Gaps").tag("Minimize Gaps")
            }
            .pickerStyle(.segmented)

            Text(viewModel.hasLocalClash
                 ? "Clash detected in your staged sections. Drop a conflicting section below."
                 : "0 timetable clashes detected across your staged morning & afternoon slots.")
                .font(.system(size: 12))
                .foregroundStyle(viewModel.hasLocalClash ? FigmaTheme.crimson : FigmaTheme.textSecondary)
        }
        .figmaCard()
    }

    private var metricsSummaryRow: some View {
        HStack(spacing: 10) {
            metricPill(
                title: "CREDITS",
                value: "\(String(format: "%.1f", viewModel.totalStagedCredits)) / 15.0",
                sub: "Term limit",
                accent: FigmaTheme.tealDeep
            )
            metricPill(
                title: "INTEGRITY",
                value: viewModel.hasLocalClash ? "Clash!" : "0 Clash",
                sub: viewModel.hasLocalClash ? "Resolve overlap" : "Zero overlaps",
                accent: viewModel.hasLocalClash ? FigmaTheme.crimson : FigmaTheme.emeraldText
            )
            metricPill(
                title: "PLAN FIT",
                value: "96%",
                sub: "Grad target",
                accent: FigmaTheme.tealPrimary
            )
        }
    }

    private func metricPill(title: String, value: String, sub: String, accent: Color) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title)
                .font(.system(size: 10, weight: .bold))
                .foregroundStyle(FigmaTheme.textMuted)
            Text(value)
                .font(.system(size: 14, weight: .heavy))
                .foregroundStyle(accent)
            Text(sub)
                .font(.system(size: 10))
                .foregroundStyle(FigmaTheme.textSecondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .figmaCard(cornerRadius: 10, padding: 12)
    }

    private var weeklyTimetableCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Weekly Timetable")
                    .font(.system(size: 15, weight: .bold))
                    .foregroundStyle(FigmaTheme.inkDark)
                Spacer()
                Text("5 Days • ST / MW / RA")
                    .font(.system(size: 11, weight: .medium))
                    .foregroundStyle(FigmaTheme.textMuted)
            }

            if viewModel.stagedSections.isEmpty {
                Text("Stage courses from the Catalog to populate your Sun–Thu timetable.")
                    .font(.system(size: 12))
                    .foregroundStyle(FigmaTheme.textMuted)
                    .padding(.vertical, 8)
            } else {
                ForEach(["ST", "MW", "RA", "Thu"], id: \.self) { dayGroup in
                    let dayCourses = viewModel.stagedSections.filter { $0.days.contains(dayGroup) || ($0.days == "ST" && dayGroup == "ST") }
                    if !dayCourses.isEmpty {
                        VStack(alignment: .leading, spacing: 6) {
                            Text(dayLabel(dayGroup))
                                .font(.system(size: 11, weight: .bold))
                                .foregroundStyle(FigmaTheme.tealDeep)
                            ForEach(dayCourses) { sec in
                                HStack {
                                    RoundedRectangle(cornerRadius: 2)
                                        .fill(FigmaTheme.tealPrimary)
                                        .frame(width: 4)
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text("\(sec.courseCode) Sec \(sec.sectionNumber)")
                                            .font(.system(size: 13, weight: .bold))
                                        Text("\(sec.timeSlot) • \(sec.room)")
                                            .font(.system(size: 11))
                                            .foregroundStyle(FigmaTheme.textSecondary)
                                    }
                                    Spacer()
                                    Text(sec.days)
                                        .font(.system(size: 11, weight: .bold))
                                        .foregroundStyle(FigmaTheme.tealDeep)
                                }
                                .padding(8)
                                .background(FigmaTheme.cyanSoft.opacity(0.6))
                                .clipShape(RoundedRectangle(cornerRadius: 8))
                            }
                        }
                    }
                }
            }
        }
        .figmaCard()
    }

    private func dayLabel(_ code: String) -> String {
        switch code {
        case "ST": return "Sunday & Tuesday (ST)"
        case "MW": return "Monday & Wednesday (MW)"
        case "RA": return "Thursday & Saturday (RA)"
        default: return code
        }
    }

    private var stagedCoursesListCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Staged Sections (\(viewModel.stagedSections.count))")
                .font(.system(size: 15, weight: .bold))
                .foregroundStyle(FigmaTheme.inkDark)

            if viewModel.stagedSections.isEmpty {
                Button("Browse Course Catalog") {
                    selectedTab = 1
                }
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(FigmaTheme.tealPrimary)
            } else {
                ForEach(viewModel.stagedSections) { section in
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("\(section.courseCode) • Sec \(section.sectionNumber)")
                                .font(.system(size: 14, weight: .bold))
                            Text("\(section.days) \(section.timeSlot) • \(section.room)")
                                .font(.system(size: 12))
                                .foregroundStyle(FigmaTheme.textSecondary)
                            Text("\(section.faculty) • \(String(format: "%.1f", section.credits)) cr")
                                .font(.system(size: 11))
                                .foregroundStyle(FigmaTheme.textMuted)
                        }
                        Spacer()
                        Button(role: .destructive) {
                            Task { await viewModel.drop(sectionId: section.id) }
                        } label: {
                            Image(systemName: "trash")
                                .foregroundStyle(FigmaTheme.crimson)
                                .padding(8)
                                .background(FigmaTheme.crimsonBg)
                                .clipShape(Circle())
                        }
                        .disabled(viewModel.isSubmitting)
                    }
                    if section.id != viewModel.stagedSections.last?.id {
                        Divider()
                    }
                }
            }
        }
        .figmaCard()
    }

    @ViewBuilder
    private var lockScheduleButton: some View {
        if !viewModel.stagedSections.isEmpty {
            Button {
                Task { await viewModel.confirmEnrollment() }
            } label: {
                HStack {
                    if viewModel.isSubmitting {
                        ProgressView().tint(.white)
                    } else {
                        Image(systemName: "lock.shield.fill")
                        Text("Confirm & Lock Schedule")
                            .font(.system(size: 15, weight: .bold))
                    }
                }
                .foregroundStyle(.white)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
                .background(viewModel.hasLocalClash ? Color.gray : FigmaTheme.tealPrimary)
                .clipShape(RoundedRectangle(cornerRadius: 12))
            }
            .disabled(viewModel.isSubmitting || viewModel.hasLocalClash)
        }
    }

    private func receiptCard(_ receipt: ScheduleReceipt) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Label("Official RDS Receipt", systemImage: "checkmark.seal.fill")
                    .font(.system(size: 13, weight: .bold))
                    .foregroundStyle(FigmaTheme.emeraldText)
                Spacer()
                Text("Atomic Sync OK")
                    .font(.system(size: 10, weight: .bold))
                    .foregroundStyle(FigmaTheme.emeraldText)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 3)
                    .background(FigmaTheme.emeraldBg)
                    .clipShape(Capsule())
            }
            Text(receipt.transactionId)
                .font(.system(size: 15, weight: .heavy, design: .monospaced))
                .foregroundStyle(FigmaTheme.inkDark)
            Text("Signature: \(receipt.digitalSignature)")
                .font(.system(size: 11, design: .monospaced))
                .foregroundStyle(FigmaTheme.textSecondary)
                .lineLimit(2)
            Text("Total Locked: \(String(format: "%.1f", receipt.totalCredits)) Credits • \(receipt.timestamp)")
                .font(.system(size: 11))
                .foregroundStyle(FigmaTheme.textMuted)
        }
        .figmaCard()
    }
}

private struct ReceiptSheetWrapper: Identifiable {
    let id = UUID()
    let receipt: ScheduleReceipt
}

// Matches Figma frame 3311:3294 (Seat Request: Approved Instantly)
private struct ApprovedInstantlySheet: View {
    let receipt: ScheduleReceipt
    let onViewSchedule: () -> Void
    let onBrowseMore: () -> Void

    var body: some View {
        NavigationStack {
            VStack(spacing: 18) {
                ZStack {
                    Circle()
                        .fill(FigmaTheme.emeraldBg)
                        .frame(width: 72, height: 72)
                    Image(systemName: "checkmark.circle.fill")
                        .font(.system(size: 40))
                        .foregroundStyle(FigmaTheme.emerald)
                }

                Text("Seat Request Approved!")
                    .font(.system(size: 22, weight: .heavy))
                    .foregroundStyle(FigmaTheme.inkDark)

                Text("You are officially enrolled. Your advising cart and RDS portal have locked this slot with zero conflicts.")
                    .font(.system(size: 13))
                    .foregroundStyle(FigmaTheme.textSecondary)
                    .multilineTextAlignment(.center)

                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        Text("\(receipt.sections.count) Courses • \(String(format: "%.1f", receipt.totalCredits)) Credits")
                            .font(.system(size: 14, weight: .bold))
                        Spacer()
                        Text("LOCKED")
                            .font(.system(size: 10, weight: .bold))
                            .foregroundStyle(FigmaTheme.emeraldText)
                            .padding(.horizontal, 8)
                            .padding(.vertical, 3)
                            .background(FigmaTheme.emeraldBg)
                            .clipShape(Capsule())
                    }

                    ForEach(receipt.sections) { sec in
                        Text("• \(sec.courseCode) Sec \(sec.sectionNumber) (\(sec.days) \(sec.timeSlot) • \(sec.room))")
                            .font(.system(size: 12))
                            .foregroundStyle(FigmaTheme.textSecondary)
                    }

                    Divider()

                    HStack {
                        Text(receipt.transactionId)
                            .font(.system(size: 12, weight: .bold, design: .monospaced))
                            .foregroundStyle(FigmaTheme.tealDeep)
                        Spacer()
                        Text("Atomic Sync OK")
                            .font(.system(size: 11, weight: .semibold))
                            .foregroundStyle(FigmaTheme.emeraldText)
                    }
                }
                .figmaCard()

                Spacer()

                VStack(spacing: 10) {
                    Button(action: onViewSchedule) {
                        Text("View Conflict-Free Schedule")
                            .font(.system(size: 15, weight: .bold))
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 12)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(FigmaTheme.tealPrimary)

                    Button(action: onBrowseMore) {
                        Text("Browse More Courses")
                            .font(.system(size: 14, weight: .semibold))
                            .foregroundStyle(FigmaTheme.tealPrimary)
                    }
                }
            }
            .padding(20)
            .background(FigmaTheme.pageBackground)
            .navigationTitle("SmartAdvisor NSU")
            .navigationBarTitleDisplayMode(.inline)
        }
        .presentationDetents([.medium, .large])
    }
}
