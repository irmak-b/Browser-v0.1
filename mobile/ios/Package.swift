// swift-tools-version: 5.9
import PackageDescription
let package = Package(name: "BrowserCore", platforms: [.iOS(.v16)], products: [.library(name: "BrowserCore", targets: ["BrowserCore"])], targets: [.target(name: "BrowserCore", resources: [.process("Resources")]), .testTarget(name: "BrowserCoreTests", dependencies: ["BrowserCore"])])
