// swift-tools-version: 5.9
import PackageDescription

let package = Package(name: "AnkiRead", platforms: [.macOS(.v14)], targets: [
    .executableTarget(name: "AnkiRead"),
    .testTarget(name: "AnkiReadTests", dependencies: ["AnkiRead"]),
])
