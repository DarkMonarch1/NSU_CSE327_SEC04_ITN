/**
 * Auth session management hook.
 *
 * Re-exports shared AuthContext so login, navigation, and route guards always
 * observe the exact same authenticated session and role.
 */
import { useAuthContext } from '@/components/AuthProvider';

export type { AuthContextValue } from '@/components/AuthProvider';

export function useAuth() {
  return useAuthContext();
}
