import Foundation

enum Address {
    static func direct(_ input: String) -> URL? {
        guard input.count <= 8192, !input.isEmpty,
              input.rangeOfCharacter(from: .controlCharacters) == nil,
              !input.contains("\\"), !input.contains(" "),
              let c = URLComponents(string: input),
              let scheme = c.scheme?.lowercased(), ["http", "https"].contains(scheme),
              let host = c.host, !host.isEmpty, c.user == nil, c.password == nil,
              c.port.map({ (1...65535).contains($0) }) ?? true,
              let url = c.url else { return nil }
        return url
    }
    static func webURL(_ input: String) -> URL? {
        let s = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !s.isEmpty, s.count <= 8192, s.rangeOfCharacter(from: .controlCharacters) == nil else { return nil }
        if s.contains("://") { return direct(s) }
        if !s.contains(" "), s.contains("."), !s.contains("@") { return direct("https://" + s) }
        if !s.contains(" "), s.contains(":") || s.contains("@") { return nil }
        var c = URLComponents(string: "https://www.google.com/search")!
        c.queryItems = [URLQueryItem(name: "q", value: s)]
        return c.url
    }
    static func clean(_ url: URL?) -> String? {
        guard let url, direct(url.absoluteString) != nil,
              var c = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return nil }
        c.user = nil; c.password = nil; c.query = nil; c.fragment = nil
        return c.string
    }
}
