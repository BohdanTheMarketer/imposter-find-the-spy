import SwiftUI
import UIKit
import CoreText

// MARK: - Colors
extension Color {
    // Claude Design system tokens (mapped to SwiftUI)
    static let appBackground = Color(red: 0.055, green: 0.043, blue: 0.122) // #0E0B1F
    static let appBackgroundElevated = Color(red: 0.098, green: 0.082, blue: 0.212) // #191536
    static let appAccent = Color(red: 1.0, green: 0.063, blue: 0.620) // #FF109E
    static let appAccentHigh = Color(red: 1.0, green: 0.345, blue: 0.745) // #FF58BE
    static let appTextOnAccent = Color.white
    static let appSurface = Color(red: 0.102, green: 0.090, blue: 0.188) // #1A1730
    static let appSurface2 = Color(red: 0.141, green: 0.125, blue: 0.239) // #24203D
    static let appCardBackground = Color.appSurface

    // Gradient colors from reference images
    static let gradientRedTop = Color(red: 1.0, green: 0.25, blue: 0.3)
    static let gradientRedBottom = Color(red: 0.9, green: 0.1, blue: 0.2)
    static let gradientPinkTop = Color(red: 1.0, green: 0.2, blue: 0.35)
    static let gradientPinkBottom = Color(red: 0.85, green: 0.05, blue: 0.15)

    // Screen-specific backgrounds
    static let onboardingGreen = Color(red: 0.35, green: 0.78, blue: 0.4)
    static let onboardingRed = Color(red: 0.95, green: 0.3, blue: 0.35)
    static let onboardingBlue = Color(red: 0.3, green: 0.7, blue: 0.95)
    static let paywallPurpleTop = Color(red: 0.478, green: 0.298, blue: 1.0) // #7A4CFF
    static let paywallPurple = Color(red: 0.357, green: 0.169, blue: 0.878) // #5B2BE0
    static let paywallPurpleDeep = Color(red: 0.243, green: 0.090, blue: 0.710) // #3E17B5

    // Stitch design guide (DESIGN.md) — onboarding / premium energy
    /// Electric Purple #8B44FF
    static let stitchElectricPurple = Color(red: 0.545, green: 0.267, blue: 1.0)
    /// Deep Onyx #1A1A1A — primary buttons
    static let stitchDeepOnyx = Color(red: 0.102, green: 0.102, blue: 0.102)
    /// Dark stage background (navy / purple night)
    static let stitchNightBase = Color(red: 0.07, green: 0.05, blue: 0.14)

    // Role reveal colors
    static let revealOrange = Color(red: 1.0, green: 0.65, blue: 0.0)
    static let revealGreen = Color(red: 0.3, green: 0.8, blue: 0.35)
    static let revealBlue = Color(red: 0.3, green: 0.55, blue: 0.95)
    static let revealPurple = Color(red: 0.6, green: 0.3, blue: 0.9)
    static let revealPink = Color(red: 0.95, green: 0.3, blue: 0.5)

    // Core gameplay theme (exclude onboarding/paywall/reveal).
    static let gameplayBackgroundTop = Color.appBackground
    static let gameplayBackgroundBottom = Color.appBackgroundElevated
    static let gameplayTitle = Color.white
    static let gameplaySurface = Color.appSurface
    static let gameplayButtonPrimary = Color.appAccent
    static let gameplayButtonSecondary = Color.appSurface2

    // MARK: - Seasonal
    // Event pack card (`CategoryCard` when `category.isEvent`). Retune per event; currently Christmas.
    // Green and gold rather than red: the screens already sit on a red gradient.
    static let seasonalAccent = Color(red: 0.961, green: 0.773, blue: 0.259) // #F5C542
    /// Text and icons drawn on `seasonalAccent` (white is unreadable on gold).
    static let seasonalOnAccent = Color(red: 0.039, green: 0.149, blue: 0.125) // #0A2620
    static let seasonalSurfaceTop = Color(red: 0.059, green: 0.231, blue: 0.180) // #0F3B2E
    static let seasonalSurfaceBottom = Color(red: 0.039, green: 0.149, blue: 0.125) // #0A2620
}

// MARK: - Seasonal decoration

extension View {
    /// Event decoration on the game screens while an event with a `decoration` is active
    /// (`SeasonalEvent`). Purely decorative: never intercepts taps. Keep it off onboarding and paywalls.
    func seasonalDecoration() -> some View {
        overlay {
            if SeasonalEvent.active.contains(where: { $0.decoration == .snow }) {
                ZStack(alignment: .top) {
                    Snowfall()
                    HStack(alignment: .top) {
                        CornerGarland()
                            .frame(width: 150, height: 150)
                        Spacer()
                        CornerGarland()
                            .frame(width: 150, height: 150)
                            .scaleEffect(x: -1, y: 1)
                    }
                }
                .ignoresSafeArea()
                .allowsHitTesting(false)
                .accessibilityHidden(true)
            }
        }
    }
}

/// Top-leading corner decoration: the bundled `corner_garland_<suffix>` art when present, else a
/// string of fairy lights drawn in code. The wire runs below the 38 pt header buttons, not over them.
private struct CornerGarland: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private static let bulbColors: [Color] = [
        .seasonalAccent,
        Color(red: 0.506, green: 0.882, blue: 0.565), // #81E190
        .white,
        Color(red: 1.0, green: 0.627, blue: 0.275) // #FFA046
    ]
    private static let bulbCount = 7

    var body: some View {
        if let art = SeasonalEvent.seasonalImage(for: "corner_garland") {
            Image(uiImage: art)
                .resizable()
                .scaledToFit()
        } else if reduceMotion {
            Canvas { context, size in draw(in: &context, size: size, time: 0) }
        } else {
            TimelineView(.animation(minimumInterval: 1.0 / 12.0)) { timeline in
                Canvas { context, size in
                    draw(in: &context, size: size, time: timeline.date.timeIntervalSinceReferenceDate)
                }
            }
        }
    }

    /// Quadratic droop from the left edge to the top edge of the box.
    private func point(_ t: CGFloat, in size: CGSize) -> CGPoint {
        let start = CGPoint(x: 0, y: size.height)
        let control = CGPoint(x: size.width * 0.57, y: size.height * 0.57)
        let end = CGPoint(x: size.width, y: 0)
        let u = 1 - t
        return CGPoint(
            x: u * u * start.x + 2 * u * t * control.x + t * t * end.x,
            y: u * u * start.y + 2 * u * t * control.y + t * t * end.y
        )
    }

    private func draw(in context: inout GraphicsContext, size: CGSize, time: Double) {
        var wire = Path()
        wire.move(to: point(0, in: size))
        for step in 1...24 {
            wire.addLine(to: point(CGFloat(step) / 24, in: size))
        }
        context.stroke(wire, with: .color(Color.seasonalSurfaceTop.opacity(0.9)), lineWidth: 1.6)

        let radius = max(3, size.width / 40)
        for index in 0..<Self.bulbCount {
            let t = (CGFloat(index) + 0.6) / CGFloat(Self.bulbCount)
            let center = point(t, in: size)
            let color = Self.bulbColors[index % Self.bulbColors.count]
            // Neighbouring bulbs twinkle out of phase; Reduce Motion keeps them all lit.
            let glow = reduceMotion ? 1.0 : 0.65 + 0.35 * sin(time * 2.2 + Double(index) * 1.7)
            let halo = CGRect(x: center.x - radius * 2.4, y: center.y - radius * 2.4, width: radius * 4.8, height: radius * 4.8)
            context.fill(Path(ellipseIn: halo), with: .color(color.opacity(0.22 * glow)))
            let bulb = CGRect(x: center.x - radius, y: center.y - radius * 0.4, width: radius * 2, height: radius * 2.6)
            context.fill(Path(ellipseIn: bulb), with: .color(color.opacity(0.55 + 0.45 * glow)))
        }
    }
}

/// Light snowfall drawn in one Canvas. Flakes are seeded, so every screen shows the same pattern
/// and there is no per-flake state; with Reduce Motion the flakes stay still.
private struct Snowfall: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private struct Flake {
        let x: CGFloat
        let y: CGFloat
        let radius: CGFloat
        let speed: Double
        let sway: CGFloat
        let swayRate: Double
        let opacity: Double
    }

    private static let flakes: [Flake] = {
        var seed: UInt64 = 0x5EED
        func next() -> Double {
            seed = seed &* 6364136223846793005 &+ 1442695040888963407
            return Double(seed >> 11) / Double(1 << 53)
        }
        return (0..<36).map { _ in
            Flake(
                x: CGFloat(next()),
                y: CGFloat(next()),
                radius: 1.2 + CGFloat(next()) * 2.0,
                speed: 18 + next() * 27,
                sway: 6 + CGFloat(next()) * 12,
                swayRate: 0.3 + next() * 0.6,
                opacity: 0.30 + next() * 0.45
            )
        }
    }()

    var body: some View {
        if reduceMotion {
            Canvas { context, size in draw(in: &context, size: size, time: 0) }
        } else {
            TimelineView(.animation(minimumInterval: 1.0 / 30.0)) { timeline in
                Canvas { context, size in
                    draw(in: &context, size: size, time: timeline.date.timeIntervalSinceReferenceDate)
                }
            }
        }
    }

    private func draw(in context: inout GraphicsContext, size: CGSize, time: Double) {
        let travel = size.height + 20
        guard travel > 0 else { return }
        for flake in Self.flakes {
            let fallen = (Double(flake.y * travel) + time * flake.speed).truncatingRemainder(dividingBy: Double(travel))
            let x = flake.x * size.width + flake.sway * CGFloat(sin(time * flake.swayRate + Double(flake.x) * 6.28))
            let y = CGFloat(fallen) - 10
            let rect = CGRect(x: x - flake.radius, y: y - flake.radius, width: flake.radius * 2, height: flake.radius * 2)
            context.fill(Path(ellipseIn: rect), with: .color(.white.opacity(flake.opacity)))
        }
    }
}

// MARK: - Gradients
extension LinearGradient {
    static let appRedGradient = LinearGradient(
        colors: [Color.gradientRedTop, Color.gradientRedBottom],
        startPoint: .top,
        endPoint: .bottom
    )

    static let appPinkGradient = LinearGradient(
        colors: [Color.gradientPinkTop, Color.gradientPinkBottom],
        startPoint: .top,
        endPoint: .bottom
    )

    static let appPurpleGradient = LinearGradient(
        colors: [Color.paywallPurpleTop, Color.paywallPurple, Color.paywallPurpleDeep],
        startPoint: .top,
        endPoint: .bottom
    )

    static let darkGradient = LinearGradient(
        colors: [Color(red: 0.12, green: 0.12, blue: 0.14), Color(red: 0.06, green: 0.06, blue: 0.08)],
        startPoint: .top,
        endPoint: .bottom
    )

    static let gameplayBackground = LinearGradient(
        colors: [Color.gameplayBackgroundTop, Color.gameplayBackgroundBottom],
        startPoint: .topLeading,
        endPoint: .bottomTrailing
    )
}

// MARK: - View Modifiers
struct CardStyle: ViewModifier {
    var backgroundColor: Color = Color(white: 0.15)

    func body(content: Content) -> some View {
        content
            .padding(16)
            .background(backgroundColor)
            .clipShape(RoundedRectangle(cornerRadius: 16))
    }
}

struct PrimaryButtonStyle: ButtonStyle {
    var backgroundColor: Color = Color(white: 0.12)

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.evolventa(size: 18, weight: .bold))
            .foregroundColor(.appTextOnAccent)
            .frame(maxWidth: .infinity)
            .frame(height: 56)
            .background(backgroundColor)
            .clipShape(RoundedRectangle(cornerRadius: 28))
            .overlay(
                RoundedRectangle(cornerRadius: 28)
                    .stroke(Color.white.opacity(0.22), lineWidth: 1)
            )
            .shadow(color: Color.appAccent.opacity(0.45), radius: 12, x: 0, y: 6)
            .scaleEffect(configuration.isPressed ? 0.96 : 1.0)
            .animation(.easeInOut(duration: 0.1), value: configuration.isPressed)
    }
}

struct GameplayPrimaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.evolventa(size: 18, weight: .bold))
            .foregroundColor(.appTextOnAccent)
            .frame(maxWidth: .infinity)
            .frame(height: 56)
            .background(Color.gameplayButtonPrimary)
            .clipShape(RoundedRectangle(cornerRadius: 28))
            .overlay(
                RoundedRectangle(cornerRadius: 28)
                    .stroke(Color.white.opacity(0.22), lineWidth: 1)
            )
            .shadow(color: Color.appAccent.opacity(0.45), radius: 12, x: 0, y: 6)
            .scaleEffect(configuration.isPressed ? 0.97 : 1.0)
            .animation(.easeInOut(duration: 0.12), value: configuration.isPressed)
    }
}

struct GameplayRoundIconButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .foregroundColor(.white)
            .frame(width: 50, height: 50)
            .background(Color.gameplayButtonPrimary)
            .clipShape(Circle())
            .scaleEffect(configuration.isPressed ? 0.95 : 1.0)
            .animation(.easeInOut(duration: 0.12), value: configuration.isPressed)
    }
}

extension View {
    func cardStyle(backgroundColor: Color = Color(white: 0.15)) -> some View {
        modifier(CardStyle(backgroundColor: backgroundColor))
    }

    func gameplayScreenBackground(gridOpacity: Double = 0.10) -> some View {
        background(
            LinearGradient.gameplayBackground
                .ignoresSafeArea()
                .overlay(
                    GridPatternView()
                        .opacity(gridOpacity)
                )
        )
    }
}

// MARK: - App fonts (design-system aligned sans typography)

extension Font {
    /// Legacy app font helper now mapped to the app sans family.
    static func evolventa(size: CGFloat, weight: Font.Weight = .regular) -> Font {
        appSans(size: size, weight: weight)
    }

    /// Kept for compatibility; app-wide typography uses app sans.
    static func antropicSans(size: CGFloat, weight: Font.Weight = .regular) -> Font {
        appSans(size: size, weight: weight)
    }

    /// Kept for compatibility; app-wide typography uses app sans.
    static func antropicSerif(size: CGFloat, weight: Font.Weight = .regular) -> Font {
        appSans(size: size, weight: weight)
    }

    /// Kept for backward compatibility with previous name.
    static func nanumMyeongjo(size: CGFloat, weight: Font.Weight = .regular) -> Font {
        appSans(size: size, weight: weight)
    }

    /// Primary app font family (Inter if available, otherwise system sans).
    static func appSans(size: CGFloat, weight: Font.Weight = .regular) -> Font {
        let candidates: [String]
        switch weight {
        case .black, .heavy, .bold:
            candidates = ["Inter-Bold", "Inter-SemiBold", "SFProDisplay-Bold"]
        case .semibold:
            candidates = ["Inter-SemiBold", "Inter-Medium", "SFProText-Semibold"]
        case .medium:
            candidates = ["Inter-Medium", "Inter-Regular", "SFProText-Medium"]
        default:
            candidates = ["Inter-Regular", "Inter", "SFProText-Regular"]
        }
        return customFontFromCandidates(candidates, size: size, fallbackWeight: weight)
    }

    private static func customFontFromCandidates(
        _ postScriptCandidates: [String],
        size: CGFloat,
        fallbackWeight: Font.Weight
    ) -> Font {
        for name in postScriptCandidates where AppFontRegistrar.isFontAvailable(name: name, size: size) {
            return .custom(name, size: size)
        }
        return .system(size: size, weight: fallbackWeight)
    }
}

enum AppFontRegistrar {
    private static let libreFontFiles = [
        "LibreBaskerville-Regular",
        "LibreBaskerville-Medium",
        "LibreBaskerville-SemiBold",
        "LibreBaskerville-Bold",
        "LibreBaskerville-Italic",
        "LibreBaskerville-MediumItalic",
        "LibreBaskerville-SemiBoldItalic",
        "LibreBaskerville-BoldItalic"
    ]

    private static let searchSubdirectories: [String?] = [nil, "Fonts", "Resources/Fonts"]

    static func registerAppFonts() {
        for fileBaseName in libreFontFiles {
            guard let url = fontURL(baseName: fileBaseName) else { continue }
            guard let provider = CGDataProvider(url: url as CFURL),
                  let cgFont = CGFont(provider)
            else { continue }

            var error: Unmanaged<CFError>?
            CTFontManagerRegisterGraphicsFont(cgFont, &error)
            // Ignore "already registered" errors; availability check below handles final state.
            _ = error
        }
    }

    static func isFontAvailable(name: String, size: CGFloat) -> Bool {
        UIFont(name: name, size: size) != nil
    }

    private static func fontURL(baseName: String) -> URL? {
        for subdirectory in searchSubdirectories {
            if let url = Bundle.main.url(forResource: baseName, withExtension: "ttf", subdirectory: subdirectory) {
                return url
            }
        }
        return nil
    }
}

// MARK: - Player profiles (bundled portraits: `player_1` … `player_12`, thumbnails: `small_player_1` … `small_player_12`)

enum PlayerProfiles {
    static let count = 12

    static func slot(for avatarIndex: Int) -> Int {
        let m = avatarIndex % count
        return m >= 0 ? m : m + count
    }

    /// Full-screen portrait for role reveal (`player_1` … `player_12`).
    static func fullPortraitBaseName(for avatarIndex: Int) -> String {
        "player_\(slot(for: avatarIndex) + 1)"
    }

    /// Small circular asset for lists (`small_player_1` … `small_player_12`).
    static func thumbnailBaseName(for avatarIndex: Int) -> String {
        "small_player_\(slot(for: avatarIndex) + 1)"
    }

    /// Legacy alias: full portrait basename.
    static func bundleImageName(for avatarIndex: Int) -> String {
        fullPortraitBaseName(for: avatarIndex)
    }

    /// Loads the large reveal portrait.
    static func roleRevealUIImage(for avatarIndex: Int) -> UIImage? {
        loadBundledImage(named: fullPortraitBaseName(for: avatarIndex))
    }

    /// Loads avatar image by basename across common image extensions. While a seasonal event is
    /// active, its `<baseName>_<suffix>` variant wins when bundled (see `SeasonalEvent.seasonalImage`).
    static func loadBundledImage(named baseName: String) -> UIImage? {
        if let seasonal = SeasonalEvent.seasonalImage(for: baseName) {
            return seasonal
        }
        if let image = UIImage(named: baseName) {
            return image
        }
        let searchSubdirectories: [String?] = [
            nil,
            "Onboarding",
            "Resources/Onboarding",
            "PlayerAvatars",
            "Resources/PlayerAvatars"
        ]
        for ext in ["png", "jpg", "jpeg"] {
            for subdirectory in searchSubdirectories {
                if let url = Bundle.main.url(
                    forResource: baseName,
                    withExtension: ext,
                    subdirectory: subdirectory
                ), let image = UIImage(contentsOfFile: url.path) {
                    return image
                }
            }
        }
        // Last-resort lookup: scan bundle contents in case Xcode nests resources unexpectedly.
        if let resourceURL = Bundle.main.resourceURL,
           let enumerator = FileManager.default.enumerator(
               at: resourceURL,
               includingPropertiesForKeys: nil,
               options: [.skipsHiddenFiles]
           ) {
            let validExtensions = Set(["png", "jpg", "jpeg"])
            for case let fileURL as URL in enumerator {
                let ext = fileURL.pathExtension.lowercased()
                guard validExtensions.contains(ext) else { continue }
                guard fileURL.deletingPathExtension().lastPathComponent == baseName else { continue }
                if let image = UIImage(contentsOfFile: fileURL.path) {
                    return image
                }
            }
        }
        return nil
    }
}

// MARK: - Avatar theme colors (aligned with `player_1` … `player_12` for slots 0 … 11)

enum AvatarColors {
    private static func rgb(_ r: CGFloat, _ g: CGFloat, _ b: CGFloat) -> Color {
        Color(red: r / 255, green: g / 255, blue: b / 255)
    }

    private static let colors: [Color] = [
        rgb(242, 145, 4), // player_1  #f29104
        rgb(74, 141, 219), // player_2  #4a8ddb
        rgb(199, 64, 12), // player_3  #c7400c
        rgb(238, 145, 12), // player_4  #ee910c
        rgb(198, 67, 14), // player_5  #c6430e
        rgb(77, 161, 29), // player_6  #4da11d
        rgb(74, 160, 27), // player_7  #4aa01b
        rgb(202, 65, 10), // player_8  #ca410a
        rgb(74, 141, 219), // player_9  #4a8ddb
        rgb(242, 145, 8), // player_10 #f29108
        rgb(79, 141, 221), // player_11 #4f8ddd
        rgb(73, 160, 27) // player_12 #49a01b
    ]

    static func color(for avatarIndex: Int) -> Color {
        colors[PlayerProfiles.slot(for: avatarIndex)]
    }
}

// MARK: - Avatar thumbnails (mini profile icons)

struct PlayerAvatarThumbnailView: View {
    let avatarIndex: Int
    var size: CGFloat = 44
    /// Use `size / 2` for a circle.
    var cornerRadius: CGFloat

    private var fillColor: Color {
        AvatarColors.color(for: avatarIndex)
    }

    var body: some View {
        GeometryReader { geo in
            ZStack {
                RoundedRectangle(cornerRadius: cornerRadius)
                    .fill(fillColor)
                if let ui = PlayerProfiles.loadBundledImage(named: PlayerProfiles.thumbnailBaseName(for: avatarIndex)) {
                    Image(uiImage: ui)
                        .renderingMode(.original)
                        .resizable()
                        .scaledToFill()
                        .frame(width: geo.size.width, height: geo.size.height)
                        .clipped()
                }
            }
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: cornerRadius))
    }
}

/// Square tile for voting grid; pair with `aspectRatio(1, contentMode: .fit)` on the parent.
struct PlayerAvatarSquareTileView: View {
    let avatarIndex: Int
    var cornerRadius: CGFloat = 14

    private var fillColor: Color {
        AvatarColors.color(for: avatarIndex)
    }

    var body: some View {
        GeometryReader { geo in
            ZStack {
                RoundedRectangle(cornerRadius: cornerRadius)
                    .fill(fillColor)
                if let ui = PlayerProfiles.loadBundledImage(named: PlayerProfiles.thumbnailBaseName(for: avatarIndex)) {
                    Image(uiImage: ui)
                        .renderingMode(.original)
                        .resizable()
                        .scaledToFit()
                        .frame(width: geo.size.width, height: geo.size.height)
                }
            }
            .clipShape(RoundedRectangle(cornerRadius: cornerRadius))
        }
    }
}

// MARK: - Previews

#Preview("Avatar thumbnails (all 12)") {
    ScrollView {
        VStack(alignment: .leading, spacing: 20) {
            Text("Circle (setup row)")
                .font(.headline)
                .foregroundStyle(.white)
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 56), spacing: 12)], spacing: 12) {
                ForEach(0 ..< PlayerProfiles.count, id: \.self) { i in
                    VStack(spacing: 6) {
                        PlayerAvatarThumbnailView(avatarIndex: i, size: 52, cornerRadius: 26)
                        Text("\(i)")
                            .font(.caption2)
                            .foregroundStyle(.white.opacity(0.7))
                    }
                }
            }

            Text("Square tile (voting)")
                .font(.headline)
                .foregroundStyle(.white)
                .padding(.top, 8)
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible()), GridItem(.flexible())], spacing: 12) {
                ForEach(0 ..< PlayerProfiles.count, id: \.self) { i in
                    PlayerAvatarSquareTileView(avatarIndex: i)
                        .aspectRatio(1, contentMode: .fit)
                }
            }
        }
        .padding()
    }
    .background(Color(red: 0.08, green: 0.08, blue: 0.1))
}
