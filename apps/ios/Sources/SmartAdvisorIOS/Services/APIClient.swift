import Foundation

public enum StageOutcome: Sendable {
    case staged(BackendStatePayload)
    case ruleAlert(RuleAlertPayload)
    case sectionFull(SectionFullPayload)
}

public enum APIError: LocalizedError, Sendable {
    case invalidURL
    case serverError(Int, String)
    case decodingError(String)

    public var errorDescription: String? {
        switch self {
        case .invalidURL:
            return "Invalid API base URL."
        case .serverError(let code, let message):
            return "Server returned \(code): \(message)"
        case .decodingError(let details):
            return "Failed to decode response: \(details)"
        }
    }
}

public final class SmartAdvisorAPIClient: Sendable {
    private let baseURLString: String
    private let session: URLSession
    private let decoder: JSONDecoder

    public init(baseURL: String = "http://localhost:4000", session: URLSession = .shared) {
        self.baseURLString = baseURL.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        self.session = session
        self.decoder = JSONDecoder()
    }

    private func makeURL(_ path: String) throws -> URL {
        guard let url = URL(string: "\(baseURLString)\(path)") else {
            throw APIError.invalidURL
        }
        return url
    }

    public func fetchBootstrap() async throws -> BootstrapResponse {
        let url = try makeURL("/api/v1/bootstrap")
        let (data, response) = try await session.data(from: url)
        try validateHTTP(response, data: data)
        do {
            return try decoder.decode(BootstrapResponse.self, from: data)
        } catch {
            throw APIError.decodingError(error.localizedDescription)
        }
    }

    public func stageSection(sectionId: String) async throws -> StageOutcome {
        let url = try makeURL("/api/v1/student/cart/stage")
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(["sectionId": sectionId])

        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else {
            throw APIError.serverError(0, "Non-HTTP response")
        }

        switch http.statusCode {
        case 200:
            let decoded = try decoder.decode(StageSuccessResponse.self, from: data)
            return .staged(decoded.state)
        case 422:
            let decoded = try decoder.decode(RuleAlertResponse.self, from: data)
            return .ruleAlert(decoded.payload)
        case 409:
            let decoded = try decoder.decode(SectionFullResponse.self, from: data)
            return .sectionFull(decoded.payload)
        default:
            let body = String(data: data, encoding: .utf8) ?? "Unknown error"
            throw APIError.serverError(http.statusCode, body)
        }
    }

    public func dropSection(sectionId: String) async throws -> BackendStatePayload {
        let encodedId = sectionId.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? sectionId
        let url = try makeURL("/api/v1/student/cart/\(encodedId)")
        var request = URLRequest(url: url)
        request.httpMethod = "DELETE"

        let (data, response) = try await session.data(for: request)
        try validateHTTP(response, data: data)
        let decoded = try decoder.decode(StageSuccessResponse.self, from: data)
        return decoded.state
    }

    public func confirmEnrollment() async throws -> EnrollConfirmResponse {
        let url = try makeURL("/api/v1/student/enroll/confirm")
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")

        let (data, response) = try await session.data(for: request)
        try validateHTTP(response, data: data)
        return try decoder.decode(EnrollConfirmResponse.self, from: data)
    }

    public func resetDemoState() async throws -> BackendStatePayload {
        let url = try makeURL("/api/v1/demo/reset")
        var request = URLRequest(url: url)
        request.httpMethod = "POST"

        let (data, response) = try await session.data(for: request)
        try validateHTTP(response, data: data)
        let decoded = try decoder.decode(StageSuccessResponse.self, from: data)
        return decoded.state
    }

    public func streamEvents(onEvent: @escaping @Sendable () async -> Void) async {
        guard let url = try? makeURL("/api/v1/events") else { return }
        var request = URLRequest(url: url)
        request.setValue("text/event-stream", forHTTPHeaderField: "Accept")
        request.timeoutInterval = .infinity

        do {
            let (bytes, response) = try await session.bytes(for: request)
            guard let http = response as? HTTPURLResponse, http.statusCode == 200 else { return }
            for try await line in bytes.lines {
                if Task.isCancelled { break }
                if line.hasPrefix("data:") {
                    await onEvent()
                }
            }
        } catch {
            // Reconnect handled by caller loop
        }
    }

    private func validateHTTP(_ response: URLResponse, data: Data) throws {
        guard let http = response as? HTTPURLResponse else {
            throw APIError.serverError(0, "Non-HTTP response")
        }
        guard (200...299).contains(http.statusCode) else {
            let body = String(data: data, encoding: .utf8) ?? "Unknown error"
            throw APIError.serverError(http.statusCode, body)
        }
    }
}
