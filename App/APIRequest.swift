import Foundation

enum WebAddress {
    static func parse(_ value: Any?) -> URL? {
        guard let text = value as? String, text.utf8.count <= 8192,
              text.rangeOfCharacter(from: .controlCharacters) == nil,
              let parts = URLComponents(string: text),
              let scheme = parts.scheme?.lowercased(), ["http", "https"].contains(scheme),
              let host = parts.host, !host.isEmpty, parts.user == nil, parts.password == nil,
              let url = parts.url, url.host != nil else { return nil }
        return url
    }

    static func api(_ value: Any?) -> URL? {
        guard let url = parse(value),
              let parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
              parts.scheme == "https", parts.port == nil, parts.fragment == nil,
              let host = parts.percentEncodedHost else { return nil }
        switch (host, parts.percentEncodedPath) {
        case ("api.open-meteo.com", "/v1/forecast"),
             ("geocoding-api.open-meteo.com", "/v1/search"),
             ("api.sideloading.net", "/api/certificates/list/all"):
            return url
        default:
            return nil
        }
    }
}

final class APIRequest: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                    completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
        completionHandler(nil)
    }

    static func load(_ url: URL) async throws -> String {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 10
        config.timeoutIntervalForResource = 15
        config.httpShouldSetCookies = false
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        config.urlCache = nil
        let session = URLSession(configuration: config, delegate: APIRequest(), delegateQueue: nil)
        defer { session.invalidateAndCancel() }

        let limit = 2 * 1024 * 1024
        let (bytes, response) = try await session.bytes(from: url)
        guard let http = response as? HTTPURLResponse, http.statusCode == 200,
              http.url == url, http.expectedContentLength <= Int64(limit) else {
            throw URLError(.badServerResponse)
        }
        var data = Data()
        for try await byte in bytes {
            guard data.count < limit else { throw URLError(.dataLengthExceedsMaximum) }
            data.append(byte)
        }
        guard let text = String(data: data, encoding: .utf8) else {
            throw URLError(.cannotDecodeContentData)
        }
        return text
    }
}
