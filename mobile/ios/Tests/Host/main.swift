import Foundation
func expect(_ condition: @autoclosure () -> Bool, _ name: String) {
    guard condition() else { fputs("FAIL: \(name)\n", stderr); exit(1) }
}
expect(Address.direct("https://example.com/path?q=1") != nil, "HTTP address")
expect(Address.direct("javascript:alert(1)") == nil, "scheme")
expect(Address.direct("https://a:b@example.com/") == nil, "credentials")
expect(Address.direct("https://example.com:99999/") == nil, "port")
expect(Address.direct("https://example.com/\n") == nil, "control")
expect(Address.webURL("user:pass@example.com") == nil, "schemeless credentials")
expect(Address.webURL("example.com")?.host == "example.com", "bare host")
expect(Address.webURL("örnek arama")?.host == "www.google.com", "search")
expect(Address.clean(URL(string: "https://example.com/path?secret=1#token")) == "https://example.com/path", "history redaction")
print("Address policy checks passed")
