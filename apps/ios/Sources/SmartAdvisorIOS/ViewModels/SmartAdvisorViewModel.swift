import Foundation
import SwiftUI

@MainActor
public final class SmartAdvisorViewModel: ObservableObject {
    @Published public var apiBaseURL: String = "http://localhost:4000"
    @Published public var student: StudentProfile?
    @Published public var sections: [CourseSection] = []
    @Published public var stagedSectionIds: [String] = []
    @Published public var exceptions: [ExceptionCase] = []
    @Published public var bypassRules: [BypassRule] = []
    @Published public var auditLog: [AuditLogItem] = []
    @Published public var receipt: ScheduleReceipt?
    @Published public var clashes: [ClashPair] = []

    @Published public var isLoading: Bool = false
    @Published public var isSubmitting: Bool = false
    @Published public var isSSEConnected: Bool = false
    @Published public var errorMessage: String?
    @Published public var statusBanner: String?

    @Published public var activeRuleAlert: RuleAlertPayload?
    @Published public var activeSectionFull: SectionFullPayload?
    @Published public var activeApprovedReceipt: ScheduleReceipt?

    @Published public var searchQuery: String = ""
    @Published public var selectedDepartment: String = "All"
    @Published public var selectedCatalogFilter: String = "All"
    @Published public var selectedScheduleStrategy: String = "Milestone First"
    @Published public var selectedPetitionFilter: String = "All"
    @Published public var notifySectionIds: Set<String> = []
    @Published public var readAlertIds: Set<String> = []

    private var sseTask: Task<Void, Never>?

    public init() {}

    private var client: SmartAdvisorAPIClient {
        SmartAdvisorAPIClient(baseURL: apiBaseURL)
    }

    public var departments: [String] {
        let unique = Set(sections.map(\.department)).sorted()
        return ["All"] + unique
    }

    public var unreadAlertsCount: Int {
        max(0, auditLog.prefix(5).filter { !readAlertIds.contains($0.id) }.count)
    }

    public func markAllAlertsRead() {
        for item in auditLog {
            readAlertIds.insert(item.id)
        }
    }

    public func toggleNotify(sectionId: String) {
        if notifySectionIds.contains(sectionId) {
            notifySectionIds.remove(sectionId)
        } else {
            notifySectionIds.insert(sectionId)
        }
    }

    public var filteredSections: [CourseSection] {
        let credits = student?.creditsCompleted ?? 0
        return sections.filter { section in
            let matchesDept = selectedDepartment == "All" || section.department == selectedDepartment
            let matchesChip: Bool
            switch selectedCatalogFilter {
            case "Eligible for me":
                matchesChip = (section.minCreditsRequired ?? 0) <= credits
            case "Available Seats":
                matchesChip = !section.isFull
            case "Core (CS)":
                matchesChip = section.department.contains("CSE") || section.courseCode.hasPrefix("CSE")
            case "GED Electives":
                matchesChip = !section.courseCode.hasPrefix("CSE")
            default:
                matchesChip = true
            }
            let query = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            if query.isEmpty { return matchesDept && matchesChip }
            return matchesDept && matchesChip && (
                section.courseCode.lowercased().contains(query) ||
                section.courseTitle.lowercased().contains(query) ||
                section.faculty.lowercased().contains(query) ||
                section.room.lowercased().contains(query)
            )
        }
    }

    public var stagedSections: [CourseSection] {
        stagedSectionIds.compactMap { id in
            sections.first(where: { $0.id == id })
        }
    }

    public var totalStagedCredits: Double {
        stagedSections.reduce(0) { $0 + $1.credits }
    }

    public var hasLocalClash: Bool {
        if !clashes.isEmpty { return true }
        for i in 0..<stagedSections.count {
            for j in (i + 1)..<stagedSections.count {
                let a = stagedSections[i]
                let b = stagedSections[j]
                if a.timeSlot == b.timeSlot && daysOverlap(a.days, b.days) {
                    return true
                }
            }
        }
        return false
    }

    private func daysOverlap(_ a: String, _ b: String) -> Bool {
        let setA = Set(a)
        let setB = Set(b)
        return !setA.isDisjoint(with: setB)
    }

    public func start() async {
        await loadBootstrap()
        startSSELoop()
    }

    public func stopSSE() {
        sseTask?.cancel()
        sseTask = nil
        isSSEConnected = false
    }

    public func updateBaseURL(_ newURL: String) async {
        apiBaseURL = newURL
        stopSSE()
        await start()
    }

    public func loadBootstrap() async {
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }

        do {
            let bootstrap = try await client.fetchBootstrap()
            student = bootstrap.student
            sections = bootstrap.sections
            stagedSectionIds = bootstrap.stagedSectionIds
            exceptions = bootstrap.exceptions
            bypassRules = bootstrap.bypassRules
            auditLog = bootstrap.auditLog
            receipt = bootstrap.receipt
            clashes = bootstrap.clashes ?? []
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    public func stage(sectionId: String) async {
        isSubmitting = true
        errorMessage = nil
        defer { isSubmitting = false }

        do {
            let outcome = try await client.stageSection(sectionId: sectionId)
            switch outcome {
            case .staged(let state):
                applyState(state)
                statusBanner = "Section staged to cart."
            case .ruleAlert(let alert):
                activeRuleAlert = alert
            case .sectionFull(let full):
                activeSectionFull = full
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    public func drop(sectionId: String) async {
        isSubmitting = true
        errorMessage = nil
        defer { isSubmitting = false }

        do {
            let state = try await client.dropSection(sectionId: sectionId)
            applyState(state)
            statusBanner = "Section removed from cart."
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    public func confirmEnrollment() async {
        isSubmitting = true
        errorMessage = nil
        defer { isSubmitting = false }

        do {
            let response = try await client.confirmEnrollment()
            applyState(response.state)
            receipt = response.receipt
            activeApprovedReceipt = response.receipt
            statusBanner = "Schedule locked: \(response.receipt.transactionId)"
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    public func resetDemo() async {
        isSubmitting = true
        errorMessage = nil
        defer { isSubmitting = false }

        do {
            let state = try await client.resetDemoState()
            applyState(state)
            statusBanner = "Demo state restored."
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func applyState(_ state: BackendStatePayload) {
        student = state.student
        sections = state.sections
        stagedSectionIds = state.stagedSectionIds
        exceptions = state.exceptions
        bypassRules = state.bypassRules
        auditLog = state.auditLog
        receipt = state.receipt
        clashes = []
    }

    private func startSSELoop() {
        sseTask?.cancel()
        sseTask = Task { [weak self] in
            guard let self else { return }
            while !Task.isCancelled {
                await MainActor.run { self.isSSEConnected = true }
                await self.client.streamEvents { [weak self] in
                    await self?.loadBootstrap()
                }
                await MainActor.run { self.isSSEConnected = false }
                try? await Task.sleep(nanoseconds: 3_000_000_000)
            }
        }
    }
}
