import Foundation

// MARK: - LifeFlow native API client for Siri App Intents

/// Lightweight URLSession-based client for calling the LifeFlow command API.
/// Used exclusively by App Intents to send voice commands to the backend.
enum LifeFlowAPI {

    // MARK: - Response types

    struct CommandResponse: Codable {
        let status: String           // "executed", "draft", "needs_confirmation", "error", "unknown"
        let spokenReply: String
        let objectType: String?
        let objectId: String?
        let deepLink: String?
        let data: [String: AnyCodable]?
    }

    struct ErrorResponse: Codable {
        let error: String?
        let message: String?
    }

    // MARK: - Execute command

    /// Sends a voice command to the LifeFlow AI router and returns the result.
    /// - Parameters:
    ///   - text: The raw spoken text from Siri
    ///   - source: The intent source identifier (e.g. "siri_add_grocery")
    /// - Returns: A `CommandResponse` with the execution result and spoken reply
    static func executeCommand(text: String, source: String = "siri") async throws -> CommandResponse {
        guard LifeFlowSharedConfig.isAuthenticated else {
            throw LifeFlowAPIError.notAuthenticated
        }

        guard let token = LifeFlowSharedConfig.authToken else {
            throw LifeFlowAPIError.notAuthenticated
        }

        let baseURL = LifeFlowSharedConfig.apiBaseURL
        guard let url = URL(string: "\(baseURL)/api/commands/execute") else {
            throw LifeFlowAPIError.invalidURL
        }

        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.timeoutInterval = 30

        var body: [String: Any] = [
            "text": text,
            "source": source,
        ]
        if let deviceId = LifeFlowSharedConfig.deviceId {
            body["deviceId"] = deviceId
        }

        request.httpBody = try JSONSerialization.data(withJSONObject: body)

        let (data, response) = try await URLSession.shared.data(for: request)

        guard let httpResponse = response as? HTTPURLResponse else {
            throw LifeFlowAPIError.invalidResponse
        }

        switch httpResponse.statusCode {
        case 200...299:
            let decoder = JSONDecoder()
            decoder.keyDecodingStrategy = .convertFromSnakeCase
            return try decoder.decode(CommandResponse.self, from: data)
        case 401:
            throw LifeFlowAPIError.notAuthenticated
        case 403:
            throw LifeFlowAPIError.forbidden
        default:
            let errorBody = try? JSONDecoder().decode(ErrorResponse.self, from: data)
            throw LifeFlowAPIError.serverError(
                statusCode: httpResponse.statusCode,
                message: errorBody?.error ?? errorBody?.message ?? "Unknown error"
            )
        }
    }

    // MARK: - Errors

    enum LifeFlowAPIError: LocalizedError {
        case notAuthenticated
        case forbidden
        case invalidURL
        case invalidResponse
        case serverError(statusCode: Int, message: String)

        var errorDescription: String? {
            switch self {
            case .notAuthenticated:
                return "Please open LifeFlow and sign in first."
            case .forbidden:
                return "You don't have permission to perform this action."
            case .invalidURL:
                return "Invalid API URL configuration."
            case .invalidResponse:
                return "Received an unexpected response from the server."
            case .serverError(_, let message):
                return message
            }
        }
    }
}

// MARK: - AnyCodable helper

/// A type-erased Codable wrapper for arbitrary JSON values in API responses.
struct AnyCodable: Codable {
    let value: Any

    init(_ value: Any) {
        self.value = value
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if container.decodeNil() {
            value = NSNull()
        } else if let bool = try? container.decode(Bool.self) {
            value = bool
        } else if let int = try? container.decode(Int.self) {
            value = int
        } else if let double = try? container.decode(Double.self) {
            value = double
        } else if let string = try? container.decode(String.self) {
            value = string
        } else if let array = try? container.decode([AnyCodable].self) {
            value = array.map(\.value)
        } else if let dict = try? container.decode([String: AnyCodable].self) {
            value = dict.mapValues(\.value)
        } else {
            value = NSNull()
        }
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        switch value {
        case is NSNull:
            try container.encodeNil()
        case let bool as Bool:
            try container.encode(bool)
        case let int as Int:
            try container.encode(int)
        case let double as Double:
            try container.encode(double)
        case let string as String:
            try container.encode(string)
        default:
            try container.encodeNil()
        }
    }
}
