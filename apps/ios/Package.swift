// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "SmartAdvisorIOS",
    platforms: [
        .iOS(.v17)
    ],
    products: [
        .library(
            name: "SmartAdvisorIOS",
            targets: ["SmartAdvisorIOS"]
        )
    ],
    targets: [
        .target(
            name: "SmartAdvisorIOS",
            path: "Sources/SmartAdvisorIOS"
        )
    ]
)
