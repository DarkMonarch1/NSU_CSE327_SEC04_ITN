import SwiftUI

public struct CatalogView: View {
    @ObservedObject var viewModel: SmartAdvisorViewModel
    @Binding var selectedTab: Int

    private let filterChips = ["All", "Eligible for me", "Available Seats", "Core (CS)", "GED Electives"]

    public init(viewModel: SmartAdvisorViewModel, selectedTab: Binding<Int>) {
        self.viewModel = viewModel
        self._selectedTab = selectedTab
    }

    public var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                headerStatusBar
                filterChipsBar

                List {
                    Section {
                        ForEach(viewModel.filteredSections) { section in
                            NavigationLink {
                                CourseDetailView(section: section, viewModel: viewModel)
                            } label: {
                                CatalogSectionRow(
                                    section: section,
                                    isStaged: viewModel.stagedSectionIds.contains(section.id),
                                    isEligible: (viewModel.student?.creditsCompleted ?? 0) >= (section.minCreditsRequired ?? 0),
                                    isSubmitting: viewModel.isSubmitting
                                ) {
                                    Task {
                                        if viewModel.stagedSectionIds.contains(section.id) {
                                            await viewModel.drop(sectionId: section.id)
                                        } else {
                                            await viewModel.stage(sectionId: section.id)
                                        }
                                    }
                                }
                            }
                        }
                    } header: {
                        HStack {
                            Text("\(viewModel.filteredSections.count) sections available in Phase 2")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(FigmaTheme.textSecondary)
                            Spacer()
                            Text("Sort: Available Seats")
                                .font(.caption2)
                                .foregroundStyle(FigmaTheme.tealPrimary)
                        }
                    }
                }
                .listStyle(.insetGrouped)
                .scrollContentBackground(.hidden)
                .background(FigmaTheme.pageBackground)
                .searchable(text: $viewModel.searchQuery, prompt: "Search course code, title, or faculty...")
                .refreshable {
                    await viewModel.loadBootstrap()
                }
            }
            .navigationTitle("Course Catalog")
            .navigationBarTitleDisplayMode(.inline)
            .sheet(item: Binding(
                get: { viewModel.activeRuleAlert.map { RuleAlertWrapper(payload: $0) } },
                set: { if $0 == nil { viewModel.activeRuleAlert = nil } }
            )) { wrapper in
                RuleAlertSheet(payload: wrapper.payload) {
                    viewModel.activeRuleAlert = nil
                }
            }
            .sheet(item: Binding(
                get: { viewModel.activeSectionFull.map { SectionFullWrapper(payload: $0) } },
                set: { if $0 == nil { viewModel.activeSectionFull = nil } }
            )) { wrapper in
                SectionFullSheet(
                    payload: wrapper.payload,
                    isNotifyEnabled: viewModel.notifySectionIds.contains(wrapper.payload.fullSection.id),
                    onToggleNotify: {
                        viewModel.toggleNotify(sectionId: wrapper.payload.fullSection.id)
                    },
                    onSelectAlternative: { alt in
                        viewModel.activeSectionFull = nil
                        Task { await viewModel.stage(sectionId: alt.id) }
                    },
                    onDismiss: {
                        viewModel.activeSectionFull = nil
                    }
                )
            }
        }
    }

    private var headerStatusBar: some View {
        HStack {
            Text("Spring 2025")
                .font(.caption.bold())
                .foregroundStyle(FigmaTheme.inkDark)
            Text("•")
                .foregroundStyle(FigmaTheme.textMuted)
            Label("Sync: RDS", systemImage: "arrow.triangle.2.circlepath")
                .font(.caption.weight(.semibold))
                .foregroundStyle(FigmaTheme.tealPrimary)
            Spacer()
            Text("Advising Validated")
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

    private var filterChipsBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(filterChips, id: \.self) { chip in
                    let isSelected = viewModel.selectedCatalogFilter == chip
                    Button {
                        viewModel.selectedCatalogFilter = chip
                    } label: {
                        Text(chip)
                            .font(.system(size: 12, weight: .semibold))
                            .padding(.horizontal, 12)
                            .padding(.vertical, 7)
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
}

private struct CatalogSectionRow: View {
    let section: CourseSection
    let isStaged: Bool
    let isEligible: Bool
    let isSubmitting: Bool
    let onToggle: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text(section.courseCode)
                    .font(.system(size: 15, weight: .heavy))
                    .foregroundStyle(FigmaTheme.inkDark)
                Text(isEligible ? "Eligible" : "Rule 4.2")
                    .font(.system(size: 10, weight: .bold))
                    .foregroundStyle(isEligible ? FigmaTheme.emeraldText : FigmaTheme.amber)
                    .padding(.horizontal, 7)
                    .padding(.vertical, 2)
                    .background(isEligible ? FigmaTheme.emeraldBg : FigmaTheme.amberBg)
                    .clipShape(Capsule())
                Spacer()
                Text("\(String(format: "%.1f", section.credits)) Credits")
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundStyle(FigmaTheme.textMuted)
            }

            Text(section.courseTitle)
                .font(.system(size: 14, weight: .semibold))
                .foregroundStyle(FigmaTheme.textPrimary)

            HStack(spacing: 10) {
                Text("Sec \(section.sectionNumber)")
                    .font(.system(size: 11, weight: .bold))
                    .foregroundStyle(FigmaTheme.tealDeep)
                    .padding(.horizontal, 6)
                    .padding(.vertical, 2)
                    .background(FigmaTheme.cyanSoft)
                    .clipShape(RoundedRectangle(cornerRadius: 4))
                Text(section.faculty)
                    .font(.system(size: 12))
                    .foregroundStyle(FigmaTheme.textSecondary)
            }

            HStack(spacing: 12) {
                Label("\(section.days) • \(section.timeSlot)", systemImage: "clock")
                Label(section.room, systemImage: "mappin.and.ellipse")
            }
            .font(.system(size: 11))
            .foregroundStyle(FigmaTheme.textMuted)

            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text("LIVE AVAILABILITY")
                        .font(.system(size: 9, weight: .bold))
                        .foregroundStyle(FigmaTheme.textMuted)
                    Text("\(section.availableSeats) / \(section.capacity) seats remaining")
                        .font(.system(size: 12, weight: .bold))
                        .foregroundStyle(section.isFull ? FigmaTheme.crimson : FigmaTheme.emeraldText)
                }

                Spacer()

                Button(action: onToggle) {
                    Text(isStaged ? "Staged ✓" : (section.isFull ? "Full" : "+ Stage"))
                        .font(.system(size: 12, weight: .bold))
                        .padding(.horizontal, 14)
                        .padding(.vertical, 7)
                }
                .buttonStyle(.borderedProminent)
                .tint(isStaged ? FigmaTheme.emerald : (section.isFull ? .gray : FigmaTheme.tealPrimary))
                .disabled(isSubmitting)
            }
            .padding(.top, 2)
        }
        .padding(.vertical, 6)
    }
}

private struct RuleAlertWrapper: Identifiable {
    let id = UUID()
    let payload: RuleAlertPayload
}

private struct SectionFullWrapper: Identifiable {
    let id = UUID()
    let payload: SectionFullPayload
}

// Matches Figma frame 3311:3433 (Seat Request: Prerequisite / Rule 4.2 Blocked)
private struct RuleAlertSheet: View {
    let payload: RuleAlertPayload
    let onDismiss: () -> Void

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    HStack(spacing: 8) {
                        Image(systemName: "exclamationmark.shield.fill")
                            .foregroundStyle(FigmaTheme.crimson)
                        Text("ADVISING \(payload.ruleCode) ENFORCEMENT")
                            .font(.system(size: 11, weight: .bold))
                            .foregroundStyle(FigmaTheme.crimson)
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 5)
                    .background(FigmaTheme.crimsonBg)
                    .clipShape(Capsule())

                    Text("Standing Requirement Not Met for \(payload.section.courseCode)")
                        .font(.system(size: 20, weight: .bold))
                        .foregroundStyle(FigmaTheme.inkDark)

                    Text("\(payload.section.courseCode) (\(payload.section.courseTitle)) requires at least \(payload.requiredCredits) completed credits. You currently have \(payload.studentCredits) credits.")
                        .font(.system(size: 14))
                        .foregroundStyle(FigmaTheme.textSecondary)

                    VStack(alignment: .leading, spacing: 10) {
                        Text("ELIGIBILITY PATHWAY")
                            .font(.system(size: 11, weight: .bold))
                            .foregroundStyle(FigmaTheme.textMuted)

                        pathwayRow(title: "Completed Credits", subtitle: "\(payload.studentCredits) credits earned", passed: false)
                        pathwayRow(title: "Required Standing", subtitle: "\(payload.requiredCredits)+ credits (Senior Standing)", passed: false)
                        pathwayRow(title: "Target Course", subtitle: "\(payload.section.courseCode) • \(payload.section.credits) Cr", passed: false)
                    }
                    .figmaCard()

                    Button(action: onDismiss) {
                        Text("Understood • Return to Catalog")
                            .font(.system(size: 15, weight: .semibold))
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 12)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(FigmaTheme.tealPrimary)
                }
                .padding(20)
            }
            .background(FigmaTheme.pageBackground)
            .navigationTitle("Phase 2 (90+ Cr) • Active")
            .navigationBarTitleDisplayMode(.inline)
        }
        .presentationDetents([.medium, .large])
    }

    private func pathwayRow(title: String, subtitle: String, passed: Bool) -> some View {
        HStack {
            Image(systemName: passed ? "checkmark.circle.fill" : "xmark.circle.fill")
                .foregroundStyle(passed ? FigmaTheme.emerald : FigmaTheme.crimson)
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.system(size: 13, weight: .bold))
                Text(subtitle)
                    .font(.system(size: 12))
                    .foregroundStyle(FigmaTheme.textSecondary)
            }
            Spacer()
        }
    }
}

// Matches Figma frame 3311:3598 (Seat Request: Section Full & Alternatives)
private struct SectionFullSheet: View {
    let payload: SectionFullPayload
    let isNotifyEnabled: Bool
    let onToggleNotify: () -> Void
    let onSelectAlternative: (CourseSection) -> Void
    let onDismiss: () -> Void

    var body: some View {
        NavigationStack {
            List {
                Section {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("CAPACITY REACHED (\(payload.fullSection.enrolled)/\(payload.fullSection.capacity))")
                            .font(.system(size: 11, weight: .bold))
                            .foregroundStyle(FigmaTheme.crimson)
                        Text("Section \(payload.fullSection.sectionNumber) is Full")
                            .font(.system(size: 20, weight: .bold))
                            .foregroundStyle(FigmaTheme.inkDark)
                        Text("\(payload.fullSection.faculty)'s section is at full capacity. We found \(payload.alternatives.count) conflict-free alternative sections for \(payload.fullSection.courseCode).")
                            .font(.system(size: 13))
                            .foregroundStyle(FigmaTheme.textSecondary)

                        Toggle(isOn: Binding(get: { isNotifyEnabled }, set: { _ in onToggleNotify() })) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Notify me if Sec \(payload.fullSection.sectionNumber) opens")
                                    .font(.system(size: 13, weight: .semibold))
                                Text("Instant Seat Drop Radar + 30s auto-reserve")
                                    .font(.system(size: 11))
                                    .foregroundStyle(FigmaTheme.textMuted)
                            }
                        }
                        .tint(FigmaTheme.tealPrimary)
                        .padding(.top, 4)
                    }
                    .padding(.vertical, 4)
                }

                Section("RECOMMENDED ALTERNATIVES (AUTO-CHECKED)") {
                    if payload.alternatives.isEmpty {
                        Text("No open alternative sections available right now.")
                            .foregroundStyle(FigmaTheme.textSecondary)
                    } else {
                        ForEach(payload.alternatives) { alt in
                            HStack {
                                VStack(alignment: .leading, spacing: 3) {
                                    HStack(spacing: 6) {
                                        Text("Section \(alt.sectionNumber)")
                                            .font(.system(size: 14, weight: .bold))
                                        Text("0 Conflicts")
                                            .font(.system(size: 10, weight: .bold))
                                            .foregroundStyle(FigmaTheme.emeraldText)
                                            .padding(.horizontal, 6)
                                            .padding(.vertical, 2)
                                            .background(FigmaTheme.emeraldBg)
                                            .clipShape(Capsule())
                                    }
                                    Text(alt.faculty)
                                        .font(.system(size: 12))
                                        .foregroundStyle(FigmaTheme.textSecondary)
                                    Text("\(alt.days) \(alt.timeSlot) • \(alt.room) • \(alt.availableSeats) seats left")
                                        .font(.system(size: 11))
                                        .foregroundStyle(FigmaTheme.textMuted)
                                }
                                Spacer()
                                Button("Stage") {
                                    onSelectAlternative(alt)
                                }
                                .buttonStyle(.borderedProminent)
                                .tint(FigmaTheme.tealPrimary)
                            }
                            .padding(.vertical, 4)
                        }
                    }
                }
            }
            .navigationTitle("Section Full")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close", action: onDismiss)
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}
