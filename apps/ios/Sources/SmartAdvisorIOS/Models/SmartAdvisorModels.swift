import Foundation

public struct ClearedCourse: Codable, Hashable, Sendable {
    public let code: String
    public let grade: String
}

public struct StudentProfile: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public let name: String
    public let email: String
    public let program: String
    public let standing: String
    public let creditsCompleted: Int
    public let creditsTotal: Int
    public let cgpa: Double
    public let cartToken: String
    public let clearedCourses: [ClearedCourse]
    public let advisingClearedBy: String
    public let slotClosesAt: String
}

public struct CourseSection: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public let courseCode: String
    public let courseTitle: String
    public let department: String
    public let credits: Double
    public let sectionNumber: String
    public let faculty: String
    public let days: String
    public let timeSlot: String
    public let room: String
    public let capacity: Int
    public let enrolled: Int
    public let waitlisted: Int
    public let minCreditsRequired: Int?
    public let prerequisites: [String]
    public let isLab: Bool?

    public var availableSeats: Int {
        max(0, capacity - enrolled)
    }

    public var isFull: Bool {
        availableSeats == 0
    }
}

public struct RuleAuditCheck: Codable, Hashable, Sendable {
    public let rule: String
    public let description: String
    public let passed: Bool
    public let notes: String
}

public struct ExceptionCase: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public let studentId: String
    public let studentName: String
    public let program: String
    public let standing: String
    public let cgpa: Double
    public let creditsCompleted: Int
    public let courseCode: String
    public let courseTitle: String
    public let sectionNumber: String
    public let category: String
    public let submittedAt: String
    public let status: String
    public let statement: String
    public let auditChecks: [RuleAuditCheck]
    public let facultyDecisionBy: String?
    public let facultyDecisionAt: String?
}

public struct BypassRule: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public let code: String
    public let title: String
    public let description: String
    public let category: String
    public let enabled: Bool
    public let lastUpdated: String
}

public struct AuditLogItem: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public let timestamp: String
    public let actor: String
    public let action: String
    public let details: String
    public let badgeType: String
}

public struct ScheduleReceipt: Codable, Hashable, Sendable {
    public let transactionId: String
    public let studentId: String
    public let cartToken: String
    public let timestamp: String
    public let totalCredits: Double
    public let sections: [CourseSection]
    public let digitalSignature: String
}

public struct ClashPair: Codable, Hashable, Sendable {
    public let sectionA: String
    public let sectionB: String
    public let reason: String?
}

public struct BackendStatePayload: Codable, Sendable {
    public let student: StudentProfile
    public let sections: [CourseSection]
    public let stagedSectionIds: [String]
    public let exceptions: [ExceptionCase]
    public let bypassRules: [BypassRule]
    public let auditLog: [AuditLogItem]
    public let receipt: ScheduleReceipt?
}

public struct BootstrapResponse: Codable, Sendable {
    public let student: StudentProfile
    public let sections: [CourseSection]
    public let stagedSectionIds: [String]
    public let exceptions: [ExceptionCase]
    public let bypassRules: [BypassRule]
    public let auditLog: [AuditLogItem]
    public let receipt: ScheduleReceipt?
    public let stagedSections: [CourseSection]?
    public let totalCredits: Double?
    public let clashes: [ClashPair]?
}

public struct StageSuccessResponse: Codable, Sendable {
    public let ok: Bool
    public let state: BackendStatePayload
}

public struct RuleAlertPayload: Codable, Sendable {
    public let section: CourseSection
    public let studentCredits: Int
    public let requiredCredits: Int
    public let ruleCode: String
}

public struct RuleAlertResponse: Codable, Sendable {
    public let ok: Bool
    public let modal: String
    public let payload: RuleAlertPayload
}

public struct SectionFullPayload: Codable, Sendable {
    public let fullSection: CourseSection
    public let alternatives: [CourseSection]
}

public struct SectionFullResponse: Codable, Sendable {
    public let ok: Bool
    public let modal: String
    public let payload: SectionFullPayload
}

public struct EnrollConfirmResponse: Codable, Sendable {
    public let ok: Bool
    public let receipt: ScheduleReceipt
    public let state: BackendStatePayload
}
