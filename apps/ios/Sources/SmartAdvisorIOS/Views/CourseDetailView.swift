import SwiftUI

public struct CourseDetailView: View {
    let section: CourseSection
    @ObservedObject var viewModel: SmartAdvisorViewModel

    public init(section: CourseSection, viewModel: SmartAdvisorViewModel) {
        self.section = section
        self.viewModel = viewModel
    }

    private var sameCourseSections: [CourseSection] {
        viewModel.sections.filter { $0.courseCode == section.courseCode }
    }

    private var openSectionsCount: Int {
        sameCourseSections.filter { !$0.isFull }.count
    }

    public var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                // Header Badges
                HStack(spacing: 8) {
                    badgePill(section.department, bg: FigmaTheme.cyanSoft, fg: FigmaTheme.tealDeep)
                    badgePill("Spring 2025", bg: FigmaTheme.mutedSurface, fg: FigmaTheme.textSecondary)
                    badgePill("Phase 2 Priority", bg: FigmaTheme.emeraldBg, fg: FigmaTheme.emeraldText)
                }

                // Course Title & Credits
                VStack(alignment: .leading, spacing: 6) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(section.courseCode)
                            .font(.system(size: 28, weight: .heavy))
                            .foregroundStyle(FigmaTheme.inkDark)
                        Spacer()
                        Text("\(String(format: "%.1f", section.credits)) Credits")
                            .font(.system(size: 13, weight: .bold))
                            .foregroundStyle(FigmaTheme.tealPrimary)
                    }
                    Text(section.courseTitle)
                        .font(.system(size: 18, weight: .semibold))
                        .foregroundStyle(FigmaTheme.textPrimary)
                    Text("Departmental offering with automated prerequisite & seat-drop radar synchronization.")
                        .font(.system(size: 13))
                        .foregroundStyle(FigmaTheme.textSecondary)
                }
                .figmaCard()

                // 3-Column Metrics Row
                HStack(spacing: 10) {
                    metricBox(title: "Sections", value: String(format: "%02d Total", sameCourseSections.count), sub: section.department)
                    metricBox(title: "Open Seats", value: String(format: "%02d Sec", openSectionsCount), sub: "Ready to Enroll")
                    metricBox(title: "Selected Cap", value: "\(section.enrolled) / \(section.capacity)", sub: section.room)
                }

                // Prerequisites & Eligibility
                VStack(alignment: .leading, spacing: 12) {
                    HStack {
                        Text("Prerequisites & Eligibility")
                            .font(.system(size: 15, weight: .bold))
                            .foregroundStyle(FigmaTheme.inkDark)
                        Spacer()
                        let minCr = section.minCreditsRequired ?? 0
                        let studentCr = viewModel.student?.creditsCompleted ?? 0
                        let cleared = studentCr >= minCr
                        Text(cleared ? "Cleared" : "Rule 4.2 Hold")
                            .font(.system(size: 11, weight: .bold))
                            .foregroundStyle(cleared ? FigmaTheme.emeraldText : FigmaTheme.crimson)
                            .padding(.horizontal, 8)
                            .padding(.vertical, 3)
                            .background(cleared ? FigmaTheme.emeraldBg : FigmaTheme.crimsonBg)
                            .clipShape(Capsule())
                    }

                    if section.prerequisites.isEmpty {
                        Text("No prerequisite courses required.")
                            .font(.system(size: 12))
                            .foregroundStyle(FigmaTheme.textMuted)
                    } else {
                        ForEach(section.prerequisites, id: \.self) { prereq in
                            let cleared = viewModel.student?.clearedCourses.first(where: { $0.code == prereq })
                            HStack {
                                Image(systemName: cleared != nil ? "checkmark.circle.fill" : "exclamationmark.circle.fill")
                                    .foregroundStyle(cleared != nil ? FigmaTheme.emerald : FigmaTheme.amber)
                                Text(prereq)
                                    .font(.system(size: 13, weight: .bold))
                                Spacer()
                                Text(cleared != nil ? "Grade: \(cleared!.grade)" : "Required / Coreq")
                                    .font(.system(size: 12))
                                    .foregroundStyle(FigmaTheme.textSecondary)
                            }
                            .padding(10)
                            .background(FigmaTheme.mutedSurface)
                            .clipShape(RoundedRectangle(cornerRadius: 8))
                        }
                    }
                }
                .figmaCard()

                // All Sections for this Course
                VStack(alignment: .leading, spacing: 10) {
                    Text("Available Sections")
                        .font(.system(size: 15, weight: .bold))
                        .foregroundStyle(FigmaTheme.inkDark)

                    ForEach(sameCourseSections) { sec in
                        let isStaged = viewModel.stagedSectionIds.contains(sec.id)
                        HStack {
                            VStack(alignment: .leading, spacing: 3) {
                                Text("Sec \(sec.sectionNumber) • \(sec.faculty)")
                                    .font(.system(size: 14, weight: .semibold))
                                Text("\(sec.days) \(sec.timeSlot) • \(sec.room)")
                                    .font(.system(size: 12))
                                    .foregroundStyle(FigmaTheme.textSecondary)
                                Text("\(sec.availableSeats) / \(sec.capacity) seats remaining")
                                    .font(.system(size: 11, weight: .medium))
                                    .foregroundStyle(sec.isFull ? FigmaTheme.crimson : FigmaTheme.emeraldText)
                            }
                            Spacer()
                            Button {
                                Task {
                                    if isStaged {
                                        await viewModel.drop(sectionId: sec.id)
                                    } else {
                                        await viewModel.stage(sectionId: sec.id)
                                    }
                                }
                            } label: {
                                Text(isStaged ? "Staged" : (sec.isFull ? "Full" : "Stage"))
                                    .font(.system(size: 12, weight: .bold))
                                    .padding(.horizontal, 14)
                                    .padding(.vertical, 8)
                            }
                            .buttonStyle(.borderedProminent)
                            .tint(isStaged ? FigmaTheme.emerald : (sec.isFull ? .gray : FigmaTheme.tealPrimary))
                            .disabled(viewModel.isSubmitting)
                        }
                        .padding(12)
                        .background(FigmaTheme.mutedSurface)
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                    }
                }
                .figmaCard()
            }
            .padding(16)
        }
        .background(FigmaTheme.pageBackground)
        .navigationTitle(section.courseCode)
        .navigationBarTitleDisplayMode(.inline)
    }

    private func badgePill(_ text: String, bg: Color, fg: Color) -> some View {
        Text(text)
            .font(.system(size: 11, weight: .semibold))
            .foregroundStyle(fg)
            .padding(.horizontal, 8)
            .padding(.vertical, 4)
            .background(bg)
            .clipShape(Capsule())
    }

    private func metricBox(title: String, value: String, sub: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title.uppercased())
                .font(.system(size: 10, weight: .bold))
                .foregroundStyle(FigmaTheme.textMuted)
            Text(value)
                .font(.system(size: 15, weight: .heavy))
                .foregroundStyle(FigmaTheme.inkDark)
            Text(sub)
                .font(.system(size: 10))
                .foregroundStyle(FigmaTheme.textSecondary)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .figmaCard(cornerRadius: 10, padding: 12)
    }
}
