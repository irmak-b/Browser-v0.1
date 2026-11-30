import XCTest
@testable import BrowserCore
final class AddressTests: XCTestCase {
    func testDirectHTTPOnly() {
        XCTAssertNotNil(Address.direct("https://example.com/path?q=1"))
        for input in ["javascript:alert(1)", "https://a:b@example.com/", "https://example.com:99999/", "https://example.com/\n"] { XCTAssertNil(Address.direct(input)) }
    }
    func testOmniboxRejectsCredentialsAndSearchesText() {
        XCTAssertNil(Address.webURL("user:pass@example.com"))
        XCTAssertEqual(Address.webURL("örnek arama")?.host, "www.google.com")
        XCTAssertEqual(Address.webURL("example.com")?.host, "example.com")
    }
    func testHistoryStripsQueryAndFragment() {
        XCTAssertEqual(Address.clean(URL(string: "https://example.com/path?secret=1#token")), "https://example.com/path")
    }
}
