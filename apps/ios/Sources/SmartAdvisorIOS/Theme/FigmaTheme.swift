import SwiftUI

public enum FigmaTheme {
    // Brand & Surface Colors from Figma (Mohammad-Asif-s-team-library)
    public static let loginBackground = Color(red: 243/255, green: 246/255, blue: 251/255) // #F3F6FB
    public static let pageBackground = Color(red: 247/255, green: 249/255, blue: 254/255)  // #F7F9FE
    public static let cardSurface = Color.white
    public static let mutedSurface = Color(red: 241/255, green: 244/255, blue: 249/255)   // #F1F4F9

    public static let inkDark = Color(red: 11/255, green: 18/255, blue: 32/255)          // #0B1220
    public static let navyCard = Color(red: 21/255, green: 27/255, blue: 42/255)         // #151B2A

    public static let tealPrimary = Color(red: 14/255, green: 143/255, blue: 168/255)    // #0E8FA8
    public static let tealDeep = Color(red: 0/255, green: 104/255, blue: 123/255)        // #00687B
    public static let cyanSoft = Color(red: 230/255, green: 247/255, blue: 250/255)      // #E6F7FA
    public static let cyanLight = Color(red: 174/255, green: 236/255, blue: 255/255)     // #AEECFF

    public static let textPrimary = Color(red: 24/255, green: 28/255, blue: 32/255)      // #181C20
    public static let textSecondary = Color(red: 71/255, green: 85/255, blue: 105/255)   // #475569
    public static let textMuted = Color(red: 100/255, green: 116/255, blue: 139/255)     // #64748B
    public static let slateSubtle = Color(red: 125/255, green: 132/255, blue: 150/255)   // #7D8496

    public static let emerald = Color(red: 16/255, green: 185/255, blue: 129/255)        // #10B981
    public static let emeraldText = Color(red: 4/255, green: 120/255, blue: 87/255)      // #047857
    public static let emeraldBg = Color(red: 209/255, green: 250/255, blue: 229/255)     // #D1FAE5

    public static let crimson = Color(red: 186/255, green: 26/255, blue: 26/255)         // #BA1A1A
    public static let crimsonBg = Color(red: 254/255, green: 226/255, blue: 226/255)     // #FEE2E2

    public static let amber = Color(red: 217/255, green: 119/255, blue: 6/255)           // #D97706
    public static let amberBg = Color(red: 254/255, green: 243/255, blue: 199/255)       // #FEF3C7

    public static let borderSubtle = Color(red: 226/255, green: 232/255, blue: 240/255)  // #E2E8F0
}

public struct FigmaCardModifier: ViewModifier {
    var cornerRadius: CGFloat = 12
    var padding: CGFloat = 16

    public func body(content: Content) -> some View {
        content
            .padding(padding)
            .background(FigmaTheme.cardSurface)
            .clipShape(RoundedRectangle(cornerRadius: cornerRadius))
            .shadow(color: .black.opacity(0.05), radius: 4, x: 0, y: 1)
    }
}

public extension View {
    func figmaCard(cornerRadius: CGFloat = 12, padding: CGFloat = 16) -> some View {
        modifier(FigmaCardModifier(cornerRadius: cornerRadius, padding: padding))
    }
}
