import type { AuthSession } from '@/lib/api';

export type DashboardVariant = 'animated' | 'classic';

export const DEFAULT_DASHBOARD_VARIANT: DashboardVariant =
  process.env.NEXT_PUBLIC_DASHBOARD_VARIANT === 'classic' ? 'classic' : 'animated';

/**
 * Resolves the active dashboard design variant.
 * Explicit `?view=classic` or `?view=animated` overrides the build-time
 * `NEXT_PUBLIC_DASHBOARD_VARIANT` default so Port 3000 (`animated`) and
 * Port 3001 (`classic`) can also be previewed via query parameter.
 */
export function resolveDashboardVariant(
  searchParams?: Pick<URLSearchParams, 'get'> | null
): DashboardVariant {
  const view = searchParams?.get('view');
  if (view === 'classic') return 'classic';
  if (view === 'animated') return 'animated';
  return DEFAULT_DASHBOARD_VARIANT === 'classic' ? 'classic' : 'animated';
}

/**
 * Matches all Student, Faculty, Department Chair, and IT Admin portal routes
 * that participate in Animated Crest shell gating.
 */
export function isAnimatedPortalRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return (
    pathname === '/student' ||
    pathname.startsWith('/student/') ||
    pathname === '/faculty' ||
    pathname.startsWith('/faculty/') ||
    pathname === '/admin' ||
    pathname.startsWith('/admin/')
  );
}

export const ITN_FACULTY_EMAIL = 'intisar.naheen@northsouth.edu';

export type PortalRoleTone = 'faculty' | 'chair' | 'admin';

export interface PortalIdentityMeta {
  tone: PortalRoleTone;
  isChair: boolean;
  isItn: boolean;
  departmentCode: string | null;
  roleBadgeLabel: string;
  displayName: string;
  railShortName: string;
  initials: string;
}

const CHAIR_DEPARTMENT_NAMES: Readonly<Record<string, string>> = {
  chair_ece: 'Electrical & Computer Engineering',
  chair_cee: 'Civil & Environmental Engineering',
  chair_arch: 'Architecture',
  chair_mps: 'Mathematics & Physics',
  chair_af: 'Accounting & Finance',
  chair_econ: 'Economics',
  chair_mgt: 'Management',
  chair_mkt: 'Marketing & International Business',
  chair_eng: 'English & Modern Languages',
  chair_pss: 'Political Science & Sociology',
  chair_law: 'Law',
  chair_bbt: 'Biochemistry & Microbiology',
  chair_esm: 'Environmental Science & Management',
  chair_pharm: 'Pharmaceutical Sciences',
  chair_dph: 'Public Health',
};

export function getDepartmentTitleForRole(role?: string | null): string | null {
  if (!role) return null;
  return CHAIR_DEPARTMENT_NAMES[role] ?? null;
}

function deriveInitials(name: string, fallback: string): string {
  const tokens = name
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/^(dr\.?|prof\.?|mr\.?|ms\.?|mrs\.?)\s+/i, '')
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return fallback;
  if (tokens.length === 1) return tokens[0].slice(0, 2).toUpperCase();
  return `${tokens[0][0] ?? ''}${tokens[tokens.length - 1][0] ?? ''}`.toUpperCase();
}

function deriveRailShortName(
  displayName: string,
  tone: PortalRoleTone,
  departmentCode: string | null
): string {
  if (tone === 'admin') return 'IT Ops';
  const cleaned = displayName
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/^(dr\.?|prof\.?|mr\.?|ms\.?|mrs\.?)\s+/i, '')
    .trim();
  if (!cleaned || /^faculty advisor$/i.test(cleaned)) return 'Faculty';
  if (/^chair\s*·/i.test(cleaned)) return departmentCode || 'Chair';
  const firstToken = cleaned.split(/\s+/)[0] ?? '';
  return firstToken.length <= 9 ? firstToken : firstToken.slice(0, 8);
}

/**
 * Derives role hue, department chair status, ITN supervisor flag, and readable
 * identity metadata from the active AuthSession.
 */
export function getPortalIdentityMeta(
  session?: Pick<AuthSession, 'email' | 'name' | 'role'> | null
): PortalIdentityMeta {
  const role = session?.role;
  const email = session?.email?.trim().toLowerCase() ?? '';
  const isItn = email === ITN_FACULTY_EMAIL;
  const isChair = typeof role === 'string' && role.startsWith('chair_');
  const tone: PortalRoleTone = role === 'admin' ? 'admin' : isChair ? 'chair' : 'faculty';

  const departmentCode = isChair && role ? role.replace('chair_', '').toUpperCase() : null;

  const roleBadgeLabel =
    tone === 'admin'
      ? 'IT Operations'
      : tone === 'chair'
        ? departmentCode
          ? `Department Chair · ${departmentCode}`
          : 'Department Chair'
        : isItn
          ? 'Course Supervisor · ITN'
          : 'Faculty Advisor';

  const rawName = session?.name?.trim();
  const displayName = isItn
    ? rawName || 'Intisar Tahmid Naheen [ITN]'
    : rawName
      ? rawName
      : tone === 'admin'
        ? 'IT Operations'
        : isChair && departmentCode
          ? `Chair · ${departmentCode}`
          : 'Faculty Advisor';

  const initials = isItn
    ? 'ITN'
    : deriveInitials(
        displayName,
        tone === 'admin' ? 'IT' : departmentCode ? departmentCode.slice(0, 2) : 'FA'
      );

  const railShortName = deriveRailShortName(displayName, tone, departmentCode);

  return {
    tone,
    isChair,
    isItn,
    departmentCode,
    roleBadgeLabel,
    displayName,
    railShortName,
    initials,
  };
}
