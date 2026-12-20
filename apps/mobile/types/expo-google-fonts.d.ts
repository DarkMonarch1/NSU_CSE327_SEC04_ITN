/**
 * Ambient declarations for the Expo Google Fonts packages.
 *
 * The runtime packages are declared in package.json; these declarations keep
 * `tsc --noEmit` green in environments where node_modules are not fully
 * hydrated while preserving strongly typed font exports.
 */

declare module '@expo-google-fonts/inter' {
  export const Inter_400Regular: number;
  export const Inter_500Medium: number;
  export const Inter_600SemiBold: number;
  export function useFonts(
    fonts: Record<string, number | string>
  ): [boolean, Error | null];
}

declare module '@expo-google-fonts/plus-jakarta-sans' {
  export const PlusJakartaSans_600SemiBold: number;
  export const PlusJakartaSans_700Bold: number;
  export const PlusJakartaSans_800ExtraBold: number;
  export function useFonts(
    fonts: Record<string, number | string>
  ): [boolean, Error | null];
}
