import SwiftUI

public struct LoginView: View {
    @ObservedObject var viewModel: SmartAdvisorViewModel
    @Binding var isSignedIn: Bool

    @State private var studentId: String = "2412159042"
    @State private var password: String = "••••••••••••"
    @State private var showPassword: Bool = false
    @State private var rememberDevice: Bool = true

    public init(viewModel: SmartAdvisorViewModel, isSignedIn: Binding<Bool>) {
        self.viewModel = viewModel
        self._isSignedIn = isSignedIn
    }

    public var body: some View {
        ZStack {
            FigmaTheme.loginBackground.ignoresSafeArea()

            // Ambient glows matching Figma background
            Circle()
                .fill(FigmaTheme.tealPrimary.opacity(0.10))
                .frame(width: 280, height: 280)
                .blur(radius: 50)
                .offset(x: 130, y: -320)

            Circle()
                .fill(Color.blue.opacity(0.08))
                .frame(width: 240, height: 240)
                .blur(radius: 40)
                .offset(x: -140, y: 120)

            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    // Live Server Status Chip + NSU Official
                    HStack {
                        HStack(spacing: 8) {
                            Circle()
                                .fill(FigmaTheme.emerald)
                                .frame(width: 8, height: 8)
                            Text("RDS GATEWAY LIVE")
                                .font(.system(size: 11, weight: .semibold))
                                .tracking(0.3)
                                .foregroundStyle(FigmaTheme.textSecondary)
                        }
                        .padding(.horizontal, 12)
                        .padding(.vertical, 6)
                        .background(.white.opacity(0.85))
                        .clipShape(Capsule())
                        .overlay(Capsule().stroke(FigmaTheme.borderSubtle, lineWidth: 1))

                        Spacer()

                        Text("NSU Official")
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundStyle(FigmaTheme.tealPrimary)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 4)
                            .background(FigmaTheme.tealPrimary.opacity(0.10))
                            .clipShape(RoundedRectangle(cornerRadius: 4))
                            .overlay(
                                RoundedRectangle(cornerRadius: 4)
                                    .stroke(FigmaTheme.tealPrimary.opacity(0.25), lineWidth: 1)
                            )
                    }

                    // App Logo & University Seal Mark
                    HStack(spacing: 12) {
                        ZStack {
                            RoundedRectangle(cornerRadius: 12)
                                .fill(FigmaTheme.inkDark)
                                .frame(width: 48, height: 48)
                                .shadow(color: FigmaTheme.inkDark.opacity(0.2), radius: 6, y: 3)
                            Image(systemName: "graduationcap.fill")
                                .font(.system(size: 22))
                                .foregroundStyle(FigmaTheme.cyanLight)
                        }

                        VStack(alignment: .leading, spacing: 2) {
                            HStack(spacing: 6) {
                                Text("SmartAdvisor")
                                    .font(.system(size: 20, weight: .heavy))
                                    .foregroundStyle(FigmaTheme.inkDark)
                                Text("NSU")
                                    .font(.system(size: 10, weight: .bold))
                                    .foregroundStyle(.white)
                                    .padding(.horizontal, 6)
                                    .padding(.vertical, 2)
                                    .background(FigmaTheme.tealPrimary)
                                    .clipShape(RoundedRectangle(cornerRadius: 4))
                            }
                            Text("North South University Advising")
                                .font(.system(size: 12, weight: .medium))
                                .foregroundStyle(FigmaTheme.textMuted)
                        }
                    }

                    // Welcome Typography
                    VStack(alignment: .leading, spacing: 6) {
                        VStack(alignment: .leading, spacing: 0) {
                            Text("Register smarter,")
                                .foregroundStyle(FigmaTheme.inkDark)
                            Text("not harder.")
                                .foregroundStyle(FigmaTheme.tealPrimary)
                        }
                        .font(.system(size: 26, weight: .bold))

                        Text("Real-time seat drop radar, instant prerequisite checks, and conflict-free schedules in one portal.")
                            .font(.system(size: 13))
                            .foregroundStyle(FigmaTheme.textMuted)
                            .fixedSize(horizontal: false, vertical: true)
                    }

                    // Phase 2 Registration Slot Card
                    HStack(spacing: 14) {
                        ZStack {
                            RoundedRectangle(cornerRadius: 8)
                                .fill(FigmaTheme.tealPrimary)
                                .frame(width: 44, height: 44)
                            Image(systemName: "calendar.badge.checkmark")
                                .font(.system(size: 20))
                                .foregroundStyle(.white)
                        }

                        VStack(alignment: .leading, spacing: 3) {
                            HStack {
                                Text("Phase 2 Registration Slot")
                                    .font(.system(size: 12, weight: .bold))
                                    .foregroundStyle(FigmaTheme.inkDark)
                                Spacer()
                                Text("Open")
                                    .font(.system(size: 10, weight: .semibold))
                                    .foregroundStyle(FigmaTheme.emeraldText)
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 2)
                                    .background(FigmaTheme.emeraldBg)
                                    .clipShape(Capsule())
                            }
                            Text("Senior standing (90+ Credits) currently admitted")
                                .font(.system(size: 11))
                                .foregroundStyle(FigmaTheme.textSecondary)
                        }
                    }
                    .padding(14)
                    .background(
                        LinearGradient(
                            colors: [FigmaTheme.cyanSoft, .white, FigmaTheme.cyanSoft.opacity(0.6)],
                            startPoint: .leading,
                            endPoint: .trailing
                        )
                    )
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                    .overlay(
                        RoundedRectangle(cornerRadius: 12)
                            .stroke(FigmaTheme.tealPrimary.opacity(0.2), lineWidth: 1)
                    )

                    // Authentication Form Card
                    VStack(alignment: .leading, spacing: 16) {
                        VStack(alignment: .leading, spacing: 6) {
                            Text("NSU Student ID")
                                .font(.system(size: 12, weight: .semibold))
                                .foregroundStyle(FigmaTheme.inkDark)
                            HStack(spacing: 10) {
                                Image(systemName: "person.text.rectangle")
                                    .foregroundStyle(FigmaTheme.textMuted)
                                TextField("2412159042", text: $studentId)
                                    .keyboardType(.numberPad)
                                    .font(.system(size: 14, design: .monospaced))
                            }
                            .padding(12)
                            .background(FigmaTheme.mutedSurface)
                            .clipShape(RoundedRectangle(cornerRadius: 8))
                            .overlay(
                                RoundedRectangle(cornerRadius: 8)
                                    .stroke(FigmaTheme.borderSubtle, lineWidth: 1)
                            )
                            Text("Format: 10-digit NSU Registration Identification")
                                .font(.system(size: 11))
                                .foregroundStyle(FigmaTheme.textMuted)
                        }

                        VStack(alignment: .leading, spacing: 6) {
                            HStack {
                                Text("Password")
                                    .font(.system(size: 12, weight: .semibold))
                                    .foregroundStyle(FigmaTheme.inkDark)
                                Spacer()
                                Button("Forgot password?") {}
                                    .font(.system(size: 11, weight: .medium))
                                    .foregroundStyle(FigmaTheme.tealPrimary)
                            }

                            HStack(spacing: 10) {
                                Image(systemName: "lock")
                                    .foregroundStyle(FigmaTheme.textMuted)
                                if showPassword {
                                    TextField("Password", text: $password)
                                        .font(.system(size: 14))
                                } else {
                                    SecureField("Password", text: $password)
                                        .font(.system(size: 14))
                                }
                                Button {
                                    showPassword.toggle()
                                } label: {
                                    Image(systemName: showPassword ? "eye.slash" : "eye")
                                        .foregroundStyle(FigmaTheme.textMuted)
                                }
                            }
                            .padding(12)
                            .background(FigmaTheme.mutedSurface)
                            .clipShape(RoundedRectangle(cornerRadius: 8))
                            .overlay(
                                RoundedRectangle(cornerRadius: 8)
                                    .stroke(FigmaTheme.borderSubtle, lineWidth: 1)
                            )
                        }

                        HStack {
                            Toggle("Remember on this device", isOn: $rememberDevice)
                                .font(.system(size: 12))
                                .foregroundStyle(FigmaTheme.textSecondary)
                                .tint(FigmaTheme.tealPrimary)
                            Spacer()
                            Label("256-bit SSL", systemImage: "lock.shield")
                                .font(.system(size: 11, weight: .medium))
                                .foregroundStyle(FigmaTheme.emeraldText)
                        }

                        Button {
                            withAnimation(.easeInOut) {
                                isSignedIn = true
                            }
                            Task { await viewModel.start() }
                        } label: {
                            HStack {
                                Text("Sign in")
                                    .font(.system(size: 15, weight: .semibold))
                                Image(systemName: "arrow.right")
                                    .font(.system(size: 14, weight: .semibold))
                            }
                            .foregroundStyle(.white)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 13)
                            .background(FigmaTheme.tealPrimary)
                            .clipShape(RoundedRectangle(cornerRadius: 10))
                        }
                    }
                    .figmaCard(cornerRadius: 16, padding: 20)

                    // Footer
                    VStack(spacing: 6) {
                        Text("Secured with JWT authentication")
                            .font(.system(size: 11, weight: .medium))
                            .foregroundStyle(FigmaTheme.textMuted)
                        Text("SAC Registrar IT Desk: Ext. 1400 • Advising Guidelines")
                            .font(.system(size: 11))
                            .foregroundStyle(FigmaTheme.textMuted)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.top, 4)
                }
                .padding(.horizontal, 20)
                .padding(.vertical, 24)
            }
        }
    }
}
