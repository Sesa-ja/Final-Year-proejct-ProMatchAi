import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import './styles/globals.css';
import LanguageSwitcher from './components/LanguageSwitcher';
import NotificationBell from './components/NotificationBell';
import { Home, Briefcase, BookOpen, User, ArrowLeft, ExternalLink, ShieldCheck, X } from 'lucide-react';
import type { ProfileAchievement } from './utils/profileAchievements';
import { apiFetch } from './utils/supabase/api';
import { supabase } from './utils/supabase/client';
import { toast, ToastContainer, useToast } from './components/ui/toast';
import { applyLanguageDirection, getLanguageMeta, getTranslation, supportedLanguages } from './utils/translations';
import { Handshake } from 'lucide-react';

const Onboarding = lazy(() => import('./components/Onboarding'));
const SkillProfiling = lazy(() => import('./components/SkillProfiling'));
const Dashboard = lazy(() => import('./components/Dashboard'));
const JobsTab = lazy(() => import('./components/JobsTab'));
const LearnTab = lazy(() => import('./components/LearnTab'));
const ProfileTab = lazy(() => import('./components/ProfileTab'));
const RefugeeLogin = lazy(() => import('./components/RefugeeLogin'));
const RefugeeSignup = lazy(() => import('./components/RefugeeSignup'));
const AdminLogin = lazy(() => import('./components/AdminLogin'));
const AdminSignup = lazy(() => import('./components/AdminSignup'));
const AdminPanel = lazy(() => import('./components/AdminPanel'));
const ResetPassword = lazy(() => import('./components/ResetPassword'));
const AICareerAssistant = lazy(() => import('./components/AICareerAssistant'));
const NotificationsView = lazy(() => import('./components/NotificationsView'));
const MobileUIDemo = lazy(() => import('./components/MobileUIDemo'));

const ScreenFallback = () => (
  <div className="flex min-h-screen items-center justify-center bg-white text-slate-600">
    Loading ProMatchAI...
  </div>
);

// Helper function to remove duplicate applications
const cleanupDuplicateApplications = (applications: Application[]): Application[] => {
  if (!applications || applications.length === 0) return [];
  
  const seen = new Set<string>();
  const uniqueApplications: Application[] = [];
  
  for (const app of applications) {
    if (!seen.has(app.id)) {
      seen.add(app.id);
      uniqueApplications.push(app);
    }
  }
  
  return uniqueApplications;
};

export type UserType = 'refugee' | 'employer' | 'admin' | 'professional' | 'university_student' | null;
export type Language = 'en' | 'ar' | 'fr' | 'de' | 'uk' | 'es' | 'it' | 'tr' | 'fa' | 'ru' | 'ps' | 'ur' | 'ky';

export interface Education {
  id?: string;
  school: string;
  degree: string;
  field: string;
  startYear: string;
  endYear: string;
}

export interface Experience {
  id?: string;
  company: string;
  position: string;
  location: string;
  startDate: string;
  endDate: string;
  description: string;
}

export type ApplicationStatus = 'submitted' | 'under_review' | 'shortlisted' | 'interview_scheduled' | 'accepted' | 'rejected';

export interface Application {
  id: string;
  jobId: string;
  jobTitle: string;
  company: string;
  location: string;
  status: ApplicationStatus;
  appliedDate: string;
  introduction?: string;
  interviewNote?: string;
  interviewReason?: string;
  interviewProposedAt?: string;
  interviewMode?: 'video' | 'phone' | 'in_person';
  interviewLocation?: string;
  interviewAgreementStatus?: 'pending' | 'accepted' | 'rejected' | 'change_requested';
  interviewRequestedAt?: string;
  interviewRequestedMode?: 'video' | 'phone' | 'in_person';
  interviewRequestedLocation?: string;
  interviewChangeMessage?: string;
}

export interface CourseProgress {
  progress: number;
  downloaded: boolean;
  lastAccessedAt?: string;
  completedLessonIds?: string[];
  activeLessonId?: string;
}

export interface EarnedCertificate {
  id: string;
  courseId?: string;
  courseTitle: string;
  certificateName: string;
  issuer: string;
  completedAt: string;
}

export interface UserProfile {
  id?: string;
  name: string;
  email?: string;
  phone?: string;
  location?: string;
  languages?: string[];
  profilePicture?: string;
  organizationName?: string; // For employers
  organizationDescription?: string; // For employers
  organizationLogo?: string; // For employers
  jobsOffered?: string[]; // For employers
  skills: string[];
  learning?: string[];
  education: Education[];
  experience: Experience[];
  completedCourses: number;
  badges: string[];
  earnedCertificates?: EarnedCertificate[];
  interests?: string[];
  preferredSectors?: string[];
  preferredOpportunityTypes?: string[];
  bio?: string;
  summary?: string;
  workModePreference?: string;
  language: Language;
  userType: UserType;
  applications?: Application[];
  achievements?: ProfileAchievement[];
  courseProgress?: Record<string, CourseProgress>;
  refugeeSubType?: 'refugee_student' | 'professional_job_seeker' | 'university_student'; // New field for refugee subcategories
}

type ScreenType = 'onboarding' | 'refugee-login' | 'refugee-signup' | 'profiling' | 'main' | 'admin-login' | 'admin-signup' | 'admin' | 'reset-password';
export type OAuthProvider = 'google' | 'facebook' | 'twitter' | 'linkedin_oidc' | 'apple';
type ManagementPortal = 'employer' | 'admin';
type OAuthIntent = {
  mode: 'signin' | 'signup';
  role: 'refugee' | 'employer' | 'admin';
  organizationName?: string;
  name?: string;
  language?: Language;
};

const oauthProviderLabels: Record<OAuthProvider, string> = {
  google: 'Google',
  facebook: 'Facebook',
  twitter: 'X',
  linkedin_oidc: 'LinkedIn',
  apple: 'Apple',
};

const getInitialScreenFromPath = (): ScreenType => {
  const path = window.location.pathname;
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  if (
    hashParams.get('type') === 'recovery' ||
    hashParams.get('error_code') === 'otp_expired'
  ) {
    return 'reset-password';
  }
  if (path.startsWith('/reset-password')) return 'reset-password';
  if (path.startsWith('/admin')) return 'admin-login';
  if (path.startsWith('/employer')) return 'admin-login';
  if (path.startsWith('/dashboard')) return 'refugee-login';
  return 'onboarding';
};

const getInitialPortalFromPath = (): ManagementPortal =>
  window.location.pathname.startsWith('/admin') ? 'admin' : 'employer';

const getAppOrigin = () =>
  (import.meta.env.VITE_APP_URL as string | undefined)?.replace(/\/$/, '') || window.location.origin;

const profileFromRow = (row: any): UserProfile & { role?: string; organizationRole?: string } =>
  buildDefaultProfile(row.id, row.email || '', row.name || 'User', (row.language as Language) || 'en', row.role || 'refugee', {
    ...(row.data || {}),
    role: row.role || 'refugee',
    userType: row.role || 'refugee',
    phone: row.phone || undefined,
    location: row.location || undefined,
    languages: row.languages || ['English'],
    skills: row.skills || [],
    learning: row.learning || [],
    education: row.education || [],
    experience: row.experience || [],
    completedCourses: row.completed_courses || 0,
    badges: row.badges || [],
    earnedCertificates: row.earned_certificates || [],
    interests: row.interests || [],
    preferredSectors: row.preferred_sectors || [],
    preferredOpportunityTypes: row.preferred_opportunity_types || [],
    bio: row.bio || '',
    summary: row.summary || '',
    workModePreference: row.work_mode_preference || 'flexible',
    organizationName: row.organization_name || undefined,
    organizationDescription: row.organization_description || undefined,
    organizationLogo: row.organization_logo || undefined,
    profilePicture: row.profile_picture || undefined,
  });

const isSupportedLanguage = (value?: string | null): value is Language =>
  Boolean(value && supportedLanguages.some((language) => language.code === value));

const getStoredLanguagePreference = (): Language => {
  try {
    const storedLanguage = localStorage.getItem('promatchai_language_preference');
    return isSupportedLanguage(storedLanguage) ? storedLanguage : 'en';
  } catch {
    return 'en';
  }
};

const loadProfileDirectly = async (userId: string) => {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error || !data) return null;
  return profileFromRow(data);
};

const createEmptyProfile = (): UserProfile => ({
  name: '',
  skills: [],
  languages: ['English'],
  learning: [],
  education: [],
  experience: [],
  completedCourses: 0,
  badges: [],
  earnedCertificates: [],
  interests: [],
  preferredSectors: [],
  preferredOpportunityTypes: [],
  bio: '',
  summary: '',
  workModePreference: 'flexible',
  language: getStoredLanguagePreference(),
  userType: null,
});

const buildDefaultProfile = (
  id: string,
  email: string,
  name: string,
  language: Language,
  userType: Exclude<UserType, null>,
  extra: Partial<UserProfile & { role?: string; organizationRole?: string; adminRegistrationCode?: string }> = {},
): UserProfile & { role?: string; organizationRole?: string; adminRegistrationCode?: string } => ({
  id,
  email,
  name,
  role: extra.role || userType,
  language,
  userType,
  skills: [],
  languages: extra.languages || ['English'],
  learning: [],
  education: [],
  experience: [],
  completedCourses: 0,
  badges: [],
  earnedCertificates: [],
  interests: [],
  preferredSectors: [],
  preferredOpportunityTypes: [],
  bio: '',
  summary: '',
  workModePreference: 'flexible',
  ...extra,
});

const pendingSignupKey = (id: string) => `promatchai_pending_signup_${id}`;
const oauthIntentKey = 'promatchai_oauth_intent';

const isNetworkFetchError = (error: unknown) =>
  error instanceof Error && /failed to fetch|networkerror|load failed/i.test(error.message);

const rememberLocalUser = (profile: UserProfile & { email?: string }) => {
  const storedUsers = localStorage.getItem('promatchai_users');
  const users = storedUsers ? JSON.parse(storedUsers) : [];
  const existingIndex = users.findIndex((user: UserProfile) => user.id === profile.id || user.email === profile.email);
  if (existingIndex >= 0) {
    users[existingIndex] = profile;
  } else {
    users.push(profile);
  }
  localStorage.setItem('promatchai_users', JSON.stringify(users));
  localStorage.setItem('promatchai_current_user', JSON.stringify(profile));
};

const rememberPendingSignup = (profile: UserProfile & { role?: string; adminRegistrationCode?: string }) => {
  if (!profile.id) return;
  localStorage.setItem(pendingSignupKey(profile.id), JSON.stringify(profile));
};

const getPendingSignup = (id: string) => {
  const stored = localStorage.getItem(pendingSignupKey(id));
  return stored ? JSON.parse(stored) : null;
};

const rememberOAuthIntent = (intent: {
  mode: 'signin' | 'signup';
  role: 'refugee' | 'employer' | 'admin';
  organizationName?: string;
  name?: string;
  language?: Language;
}) => {
  localStorage.setItem(oauthIntentKey, JSON.stringify(intent));
};

const getOAuthIntent = () => {
  const stored = localStorage.getItem(oauthIntentKey);
  return stored ? JSON.parse(stored) : null;
};

const clearOAuthIntent = () => {
  localStorage.removeItem(oauthIntentKey);
};

export default function App() {
  const [currentScreen, setCurrentScreen] = useState<ScreenType>(getInitialScreenFromPath);
  const [managementPortal, setManagementPortal] = useState<ManagementPortal>(getInitialPortalFromPath);
  const [activeTab, setActiveTab] = useState<'home' | 'jobs' | 'learn' | 'profile'>('home');
  const [showNotifications, setShowNotifications] = useState(false);
  const [pendingOAuth, setPendingOAuth] = useState<{ provider: OAuthProvider; intent: OAuthIntent } | null>(null);
  const [oauthRedirecting, setOauthRedirecting] = useState(false);
  const { toasts, removeToast } = useToast();
  const [userProfile, setUserProfile] = useState<UserProfile>(createEmptyProfile);

  const t = getTranslation(userProfile.language);
  useEffect(() => {
    applyLanguageDirection(userProfile.language || getStoredLanguagePreference());
  }, [userProfile.language]);

  async function confirmOAuthRedirect() {
    if (!pendingOAuth) return;
    setOauthRedirecting(true);
    try {
      await startOAuth(pendingOAuth.provider, pendingOAuth.intent);
    } catch {
      setOauthRedirecting(false);
      setPendingOAuth(null);
    }
  }

  const renderOAuthConfirmation = () => {
    if (!pendingOAuth) return null;

    const providerName = oauthProviderLabels[pendingOAuth.provider];
    const portalName =
      pendingOAuth.intent.role === 'admin'
        ? 'Admin Portal'
        : pendingOAuth.intent.role === 'employer'
        ? 'Employer Portal'
        : 'refugee account';
    const actionText = pendingOAuth.intent.mode === 'signup' ? 'create your account' : 'sign in';

    return (
      <div className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-950/45 px-4 py-4 backdrop-blur-sm sm:items-center">
        <div className="w-full max-w-md overflow-hidden rounded-[28px] border border-white/70 bg-white shadow-[0_24px_70px_rgba(15,23,42,0.24)]">
          <div className="relative bg-[linear-gradient(135deg,#EEF6FF_0%,#F7ECFF_100%)] px-6 pb-5 pt-6">
            <button
              type="button"
              onClick={() => setPendingOAuth(null)}
              className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/80 text-slate-500 shadow-sm transition hover:bg-white hover:text-slate-800"
              aria-label="Cancel social sign-in"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-lg font-bold text-[#2563EB] shadow-sm">
              {providerName === 'Google' ? 'G' : providerName === 'Facebook' ? 'f' : providerName === 'LinkedIn' ? 'in' : providerName === 'Apple' ? 'A' : 'X'}
            </div>
            <h2 className="mt-4 text-xl font-semibold text-[#173B57]">
              Continue with {providerName}
            </h2>
            <p className="mt-2 text-sm leading-6 text-[#4C667D]">
              You are leaving ProMatchAI briefly to {actionText} securely with {providerName}. After approval, you will return to your {portalName}.
            </p>
          </div>

          <div className="space-y-4 px-6 py-5">
            <div className="flex gap-3 rounded-2xl border border-blue-100 bg-blue-50/80 p-4">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" />
              <div>
                <p className="text-sm font-semibold text-[#173B57]">Secure redirect</p>
                <p className="mt-1 text-sm leading-5 text-[#4C667D]">
                  ProMatchAI will never see your provider password. You can cancel here before opening the provider screen.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPendingOAuth(null)}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </button>
              <button
                type="button"
                disabled={oauthRedirecting}
                onClick={confirmOAuthRedirect}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-[linear-gradient(135deg,#2563EB_0%,#7C3AED_100%)] text-sm font-semibold text-white shadow-[0_14px_28px_rgba(37,99,235,0.22)] transition hover:opacity-95 disabled:opacity-70"
              >
                {oauthRedirecting ? 'Opening...' : 'Continue'}
                <ExternalLink className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const screenWithToasts = (content: ReactNode) => (
    <>
      {content}
      {renderOAuthConfirmation()}
      <ToastContainer toasts={toasts} onClose={removeToast} />
    </>
  );

  const navigateTo = (screen: ScreenType, path?: string) => {
    setCurrentScreen(screen);
    if (path && window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
  };

  const handlePasswordResetRequest = async (
    email: string,
    portal: 'student' | 'employer' | 'admin',
  ) => {
    localStorage.setItem('promatchai_password_reset_portal', portal);
    const redirectTo = `${getAppOrigin()}/reset-password?portal=${portal}`;
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo,
    });

    if (error) throw error;
    toast.success('Password reset link has been sent to your email.', 'Reset Email Sent');
  };

  const handleResendVerification = async (
    email: string,
    portal: 'student' | 'employer' | 'admin',
  ) => {
    const redirectPath =
      portal === 'student'
        ? '/dashboard/login?verified=1'
        : portal === 'admin'
        ? '/admin/login?verified=1'
        : '/employer/login?verified=1';

    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: {
        emailRedirectTo: `${getAppOrigin()}${redirectPath}`,
      },
    });

    if (error) throw error;
    toast.success('Verification email sent successfully. Please check your inbox and spam folder.', 'Check Your Email');
  };

  const handleResetComplete = (portal: 'student' | 'employer' | 'admin') => {
    if (portal === 'admin') {
      setManagementPortal('admin');
      navigateTo('admin-login', '/admin/login');
    } else if (portal === 'employer') {
      setManagementPortal('employer');
      navigateTo('admin-login', '/employer/login');
    } else {
      navigateTo('refugee-login', '/dashboard/login');
    }
  };

  useEffect(() => {
    if (window.location.pathname.startsWith('/reset-password')) {
      return;
    }

    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const searchParams = new URLSearchParams(window.location.search);
    const errorDescription = hashParams.get('error_description') || searchParams.get('error_description');
    const authType = hashParams.get('type') || searchParams.get('type');

    if (errorDescription) {
      toast.error(
        decodeURIComponent(errorDescription.replace(/\+/g, ' ')),
        'Authentication Link Problem',
      );
      return;
    }

    if (authType === 'signup' || searchParams.get('verified') === '1') {
      toast.success('Email verified successfully. You can now sign in.', 'Email Verified');
    }
  }, []);

  useEffect(() => {
    const restoreSession = async () => {
      if (window.location.pathname.startsWith('/reset-password') || currentScreen === 'reset-password') {
        return;
      }

      const { data } = await supabase.auth.getSession();
      const user = data.session?.user;
      if (!user) return;

      try {
        const directProfile = await loadProfileDirectly(user.id);
        let result: { success: boolean; data?: any; error?: string } = directProfile
          ? { success: true, data: directProfile }
          : { success: false };
        let response: Response | null = null;
        const oauthIntent = getOAuthIntent();

        if (!directProfile) {
          response = await apiFetch(`/users/${user.id}`);
          result = await response.json();
        }

        let createdFromOAuthIntent = false;
        if (response?.status === 404 && oauthIntent) {
          const email = user.email || '';
          const name =
            oauthIntent.name ||
            (typeof user.user_metadata?.name === 'string' ? user.user_metadata.name : '') ||
            email.split('@')[0] ||
            (oauthIntent.role === 'employer' ? 'Organization Owner' : 'New user');

          if (oauthIntent.role === 'admin') {
            await supabase.auth.signOut();
            clearOAuthIntent();
            setManagementPortal('admin');
            navigateTo('admin-login', '/admin/login');
            toast.warning(
              'This social account does not have an admin profile yet. Ask a platform owner to promote the profile before signing in again.',
              'Admin Access Required',
            );
            return;
          }

          const organizationName = oauthIntent.role === 'employer'
            ? oauthIntent.organizationName ||
              (typeof user.user_metadata?.company === 'string' ? user.user_metadata.company : '') ||
              `${name}'s Organization`
            : undefined;

          const newProfile = buildDefaultProfile(
            user.id,
            email,
            name,
            oauthIntent.language || 'en',
            oauthIntent.role,
            {
              role: oauthIntent.role,
              organizationName,
              organizationRole: oauthIntent.role === 'employer' ? 'owner' : undefined,
              languages: [getLanguageLabel(oauthIntent.language || 'en')],
            },
          );

          const createResponse = await apiFetch('/users', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(newProfile),
          });
          result = await createResponse.json();
          if (createResponse.ok && result.success) {
            createdFromOAuthIntent = true;
            clearOAuthIntent();
            toast.success('Social sign-in completed successfully.', 'Welcome');
          }
        }

        if (result.success && result.data) {
          const role = result.data.role || result.data.userType;
          if (oauthIntent && !createdFromOAuthIntent) {
            const expectedRole = oauthIntent.role;
            const normalizedRole = role === 'admin' ? 'admin' : role === 'employer' ? 'employer' : 'refugee';
            if (expectedRole !== normalizedRole) {
              await supabase.auth.signOut();
              clearOAuthIntent();
              setUserProfile(createEmptyProfile());
              navigateTo(
                expectedRole === 'admin' || expectedRole === 'employer' ? 'admin-login' : 'refugee-login',
                expectedRole === 'admin' ? '/admin/login' : expectedRole === 'employer' ? '/employer/login' : '/dashboard/login',
              );
              toast.warning(
                `This social account already belongs to the ${normalizedRole} portal. Please use the correct sign-in page or a different provider account.`,
                'Portal Mismatch',
              );
              return;
            }
            clearOAuthIntent();
          }
          setUserProfile(result.data);
          localStorage.setItem('promatchai_current_user', JSON.stringify(result.data));
          if (role === 'admin') {
            setManagementPortal('admin');
            navigateTo('admin', '/admin/dashboard');
          } else if (role === 'employer') {
            setManagementPortal('employer');
            navigateTo('admin', '/employer/dashboard');
          } else if (createdFromOAuthIntent && oauthIntent?.mode === 'signup') {
            navigateTo('profiling', '/dashboard/onboarding');
          } else {
            navigateTo('main', '/dashboard');
          }
        }
      } catch (error) {
        console.error('Could not restore Supabase session:', error);
      }
    };

    restoreSession();

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        navigateTo('reset-password', '/reset-password');
        return;
      }

      if (!session && !window.location.pathname.startsWith('/reset-password')) {
        setUserProfile(createEmptyProfile());
        navigateTo('onboarding', '/');
      }
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  const getLanguageLabel = (language: Language) => getLanguageMeta(language).englishName;

  // Check for demo mode in URL
  const urlParams = new URLSearchParams(window.location.search);
  const isDemoMode = urlParams.get('demo') === 'mobile';

  if (isDemoMode) {
    return (
      <Suspense fallback={<ScreenFallback />}>
        <MobileUIDemo />
      </Suspense>
    );
  }

  const handleLanguageChange = (language: Language) => {
    const languageLabel = getLanguageLabel(language);
    const updatedProfile = { ...userProfile, language, languages: [languageLabel] };
    setUserProfile(updatedProfile);
    localStorage.setItem('promatchai_language_preference', language);
    
    // Update in localStorage if user exists
    if (userProfile.id) {
      try {
        const storedUsers = localStorage.getItem('promatchai_users');
        if (storedUsers) {
          const users = JSON.parse(storedUsers);
          const userIndex = users.findIndex((u: any) => u.id === userProfile.id);
          if (userIndex !== -1) {
            users[userIndex] = { ...users[userIndex], language, languages: [languageLabel] };
            localStorage.setItem('promatchai_users', JSON.stringify(users));
          }
        }
        localStorage.setItem('promatchai_current_user', JSON.stringify(updatedProfile));
      } catch (error) {
        console.error('Error updating language in localStorage:', error);
      }

      apiFetch(`/users/${userProfile.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language, languages: [languageLabel] }),
      }).catch((error) => console.error('Error updating language through profile API:', error));

      supabase
        .from('profiles')
        .update({ language, languages: [languageLabel] })
        .eq('id', userProfile.id)
        .then(({ error }) => {
          if (error) console.error('Error updating language in Supabase profile:', error);
        });
    }
  };

  const handleLanguageSelect = (language: Language, userType: UserType) => {
    localStorage.setItem('promatchai_language_preference', language);
    if (userType === 'employer') {
      // Employers and organizations use the employer portal.
      setManagementPortal('employer');
      navigateTo('admin-login', '/employer/login');
    } else {
      // Refugees go to login/signup
      setUserProfile({
        ...userProfile,
        language,
        userType,
        languages: [getLanguageLabel(language)],
      });
      navigateTo('refugee-login', '/dashboard/login');
    }
  };

  const handleRefugeeSignup = async (email: string, password: string, name: string, language: Language) => {
    try {
      let authUserId = '';
      let hasSupabaseSession = false;

      try {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${getAppOrigin()}/dashboard/login?verified=1`,
            data: {
              name,
              role: 'refugee',
              language,
            },
          },
        });

        if (error) throw error;
        if (!data.user) throw new Error('Supabase did not return a user.');

        authUserId = data.user.id;
        hasSupabaseSession = Boolean(data.session);
      } catch (error) {
        if (!isNetworkFetchError(error)) throw error;
        authUserId = `local-user-${Date.now()}`;
        hasSupabaseSession = false;
        console.warn('Supabase Auth is unreachable. Creating a local development profile instead.');
      }

      const newUser = buildDefaultProfile(authUserId, email, name, language, 'refugee', {
        role: 'refugee',
        languages: [getLanguageLabel(language)],
      });
      
      setUserProfile(newUser);

      if (authUserId.startsWith('local-user-')) {
        rememberLocalUser(newUser);
        toast.warning(
          'Supabase is unreachable, so a local development profile was created. Email verification will work after Supabase connectivity is restored.',
          'Development Mode',
        );
        navigateTo('profiling', '/dashboard/onboarding');
        return;
      }

      if (!hasSupabaseSession) {
        rememberPendingSignup(newUser);
        toast.success(
          'Account created successfully. Please verify your email to continue.',
          'Check Your Email',
        );
        navigateTo('refugee-login', '/dashboard/login');
        return;
      }

      let response: Response;
      try {
        response = await apiFetch('/users', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(newUser),
        });
      } catch (error) {
        throw new Error('Signup account was created, but the backend profile API could not be reached. Check VITE_SUPABASE_FUNCTION_URL and redeploy the Supabase function.');
      }

      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || 'Could not create profile.');

      localStorage.setItem('promatchai_current_user', JSON.stringify(result.data));
      setUserProfile(result.data);
      toast.success('Account created successfully.', 'Welcome');
      navigateTo('profiling', '/dashboard/onboarding');
    } catch (error) {
      console.error('Error signing up:', error);
      toast.error(error instanceof Error ? error.message : 'Signup failed. Please try again.', 'Signup Failed');
    }
  };

  const handleRefugeeLogin = async (email: string, password: string) => {
    try {
      let userId = '';
      let authEmail = email;
      let authName = '';
      let authLanguage: Language = userProfile.language || 'en';
      let directProfile: Awaited<ReturnType<typeof loadProfileDirectly>> = null;
      try {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        if (!data.user) throw new Error('Login failed. Please try again.');
        userId = data.user.id;
        authEmail = data.user.email || email;
        authName = typeof data.user.user_metadata?.name === 'string' ? data.user.user_metadata.name : '';
        authLanguage = (data.user.user_metadata?.language as Language) || authLanguage;
        directProfile = await loadProfileDirectly(userId);
      } catch (error) {
        if (isNetworkFetchError(error)) {
          throw new Error('Cannot verify your account role while the authentication service is unavailable. Please try again when the connection is restored.');
        }
        throw error;
      }

      let response: Response | null = null;
      let result: { success: boolean; data?: any; error?: string } = directProfile
        ? { success: true, data: directProfile }
        : { success: false };

      if (!directProfile) {
        response = await apiFetch(`/users/${userId}`);
        result = await response.json();
      }

      if (response?.status === 404) {
        const pendingProfile = getPendingSignup(userId);
        const pendingRole = pendingProfile?.role || pendingProfile?.userType;
        if (pendingRole && pendingRole !== 'refugee') {
          throw new Error('This email is registered for the employer portal. Please use the employer sign-in page.');
        }
        const repairedProfile = {
          ...buildDefaultProfile(
            userId,
            authEmail,
            pendingProfile?.name || authName || email.split('@')[0],
            pendingProfile?.language || authLanguage || 'en',
            'refugee',
            {
              role: 'refugee',
              languages: pendingProfile?.languages || [getLanguageLabel(pendingProfile?.language || authLanguage || 'en')],
            },
          ),
          ...pendingProfile,
          id: userId,
          email: authEmail,
          role: 'refugee',
          userType: 'refugee' as UserType,
        };

        const createResponse = await apiFetch('/users', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(repairedProfile),
        });
        result = await createResponse.json();
        if (!createResponse.ok || !result.success) {
          throw new Error(result.error || 'Your email is verified, but your app profile could not be created.');
        }
        localStorage.removeItem(pendingSignupKey(userId));
      } else if (response && (!response.ok || !result.success)) {
        throw new Error(result.error || 'Could not load profile.');
      }

      const profile = result.data;
      if ((profile.role || profile.userType) !== 'refugee') {
        await supabase.auth.signOut();
        toast.warning('This account is not a job seeker account. Please use the employer portal.', 'Wrong Portal');
        return;
      }

      if (profile.applications && profile.applications.length > 0) {
        profile.applications = cleanupDuplicateApplications(profile.applications);
      }

      localStorage.setItem('promatchai_current_user', JSON.stringify(profile));
      setUserProfile(profile);
      toast.success('Signed in successfully.', 'Welcome Back');
      navigateTo('main', '/dashboard');
    } catch (error) {
      console.error('Error logging in:', error);
      toast.error(error instanceof Error ? error.message : 'Invalid credentials. Please try again.', 'Sign In Failed');
    }
  };

  const handleAdminSignup = async (
    email: string,
    password: string,
    name: string,
    organizationName: string,
    organizationProfile: Record<string, any> = {},
  ) => {
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${getAppOrigin()}/employer/login?verified=1`,
            data: {
              name,
              role: 'employer',
              organizationName,
              ...organizationProfile,
            },
          },
        });

      if (error) throw error;
      if (!data.user) throw new Error('Supabase did not return a user.');

      if (!data.session) {
        rememberPendingSignup(buildDefaultProfile(data.user.id, email, name, 'en', 'employer', {
          role: 'employer',
          organizationName,
          organizationRole: 'owner',
          organizationDescription: organizationProfile.organizationDescription,
          organizationLogo: organizationProfile.organizationLogo,
          location: organizationProfile.location,
          phone: organizationProfile.phone,
          ...organizationProfile,
        }));
        toast.success(
          'Organization account created. Please verify your email, then sign in to finish setup.',
          'Check Your Email',
        );
        setManagementPortal('employer');
        navigateTo('admin-login', '/employer/login');
        return;
      }

      let response: Response;
      try {
        response = await apiFetch('/users', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            id: data.user.id,
            email,
            name,
            role: 'employer',
            organizationName,
            userType: 'employer',
            organizationRole: 'owner',
            organizationDescription: organizationProfile.organizationDescription,
            organizationLogo: organizationProfile.organizationLogo,
            location: organizationProfile.location,
            phone: organizationProfile.phone,
            ...organizationProfile,
            languages: ['English'],
            language: 'en',
            skills: [],
            education: [],
            experience: [],
            badges: [],
            completedCourses: 0,
          }),
        });
      } catch (error) {
        throw new Error('Organization account was created, but the backend profile API could not be reached. Check VITE_SUPABASE_FUNCTION_URL and redeploy the Supabase function.');
      }

      const result = await response.json();
      
      if (result.success) {
        setUserProfile(result.data);
        toast.success('Organization account created successfully.', 'Welcome');
        setManagementPortal('employer');
        navigateTo('admin', '/employer/dashboard');
      } else {
        throw new Error(result.error || 'Organization signup failed. Please try again.');
      }
    } catch (error) {
      console.error('Error signing up organization:', error);
      toast.error(error instanceof Error ? error.message : 'Organization signup failed. Please try again.', 'Signup Failed');
    }
  };

  const startOAuth = async (
    provider: OAuthProvider,
    intent: OAuthIntent,
  ) => {
    rememberOAuthIntent(intent);
    toast.loading('Redirecting to the secure provider sign-in page...', 'Connecting');

    const redirectPath =
      intent.role === 'admin'
        ? '/admin/login'
        : intent.role === 'employer'
        ? '/employer/login'
        : '/dashboard/login';

    const { error } = await supabase.auth.signInWithOAuth({
      provider: provider as any,
      options: {
        redirectTo: `${getAppOrigin()}${redirectPath}`,
        queryParams: provider === 'google' ? { prompt: 'select_account' } : undefined,
      },
    });

    if (error) {
      clearOAuthIntent();
      toast.error(error.message, 'Social Sign-In Failed');
      throw error;
    }
  };

  const handleRefugeeSocialAuth = async (
    provider: OAuthProvider,
    mode: 'signin' | 'signup',
    language: Language = userProfile.language || 'en',
    name?: string,
  ) => {
    setOauthRedirecting(false);
    setPendingOAuth({
      provider,
      intent: {
      mode,
      role: 'refugee',
      language,
      name,
      },
    });
  };

  const handleEmployerSocialAuth = async (
    provider: OAuthProvider,
    mode: 'signin' | 'signup',
    organizationName?: string,
    name?: string,
  ) => {
    setOauthRedirecting(false);
    setPendingOAuth({
      provider,
      intent: {
        mode,
        role: managementPortal === 'admin' ? 'admin' : 'employer',
        organizationName,
        name,
      },
    });
  };

  const handleSkillsComplete = async (skills: string[], name: string) => {
    const updatedProfile = { ...userProfile, skills, name };
    setUserProfile(updatedProfile);
    
    // Update in localStorage
    if (userProfile.id) {
      try {
        const storedUsers = localStorage.getItem('promatchai_users');
        if (storedUsers) {
          const users = JSON.parse(storedUsers);
          const userIndex = users.findIndex((u: any) => u.id === userProfile.id);
          if (userIndex !== -1) {
            users[userIndex] = { ...users[userIndex], skills, name };
            localStorage.setItem('promatchai_users', JSON.stringify(users));
          }
        }
      } catch (error) {
        console.error('Error updating localStorage:', error);
      }
      
      apiFetch(`/users/${userProfile.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ skills, name }),
      }).catch(() => {
        console.log('Backend unavailable, using local storage only');
      });
    }
    
    navigateTo('main', '/dashboard');
  };

  const handleCourseComplete = async (certificate: EarnedCertificate) => {
    const nextBadges = [...userProfile.badges, certificate.certificateName];
    const nextEarnedCertificates = [...(userProfile.earnedCertificates || []), certificate];
    const updatedProfile = {
      ...userProfile,
      completedCourses: userProfile.completedCourses + 1,
      badges: nextBadges,
      earnedCertificates: nextEarnedCertificates,
    };

    setUserProfile(updatedProfile);

    if (userProfile.id) {
      try {
        const storedUsers = localStorage.getItem('promatchai_users');
        if (storedUsers) {
          const users = JSON.parse(storedUsers);
          const updatedUsers = users.map((user: UserProfile) =>
            String(user.id) === String(userProfile.id) ? updatedProfile : user,
          );
          localStorage.setItem('promatchai_users', JSON.stringify(updatedUsers));
        }
      } catch (error) {
        console.error('Error updating earned certificates in localStorage:', error);
      }

      try {
        await apiFetch(`/users/${userProfile.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            completedCourses: updatedProfile.completedCourses,
            badges: updatedProfile.badges,
            earnedCertificates: updatedProfile.earnedCertificates,
          }),
        });
      } catch (error) {
        console.error('Error syncing earned certificates to backend:', error);
      }
    }
  };

  const handleAdminLogin = async (email: string, password: string) => {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      if (!data.user) throw new Error('Login failed. Please try again.');

      const directProfile = await loadProfileDirectly(data.user.id);
      const pendingProfile = getPendingSignup(data.user.id);
      let response: Response | null = null;
      let result: { success: boolean; data?: any; error?: string } = directProfile
        ? { success: true, data: directProfile }
        : { success: false };

      if (!directProfile) {
        response = await apiFetch(`/users/${data.user.id}`);
        result = await response.json();
      }

      if (response?.status === 404) {
        const authRole = data.user.user_metadata?.role;
        const pendingRole = pendingProfile?.role || pendingProfile?.userType || authRole;
        if (pendingRole && pendingRole !== 'employer' && pendingRole !== 'admin') {
          throw new Error('This email is registered as a job seeker account. Please use the student portal.');
        }
        const repairedProfile = {
          ...buildDefaultProfile(
            data.user.id,
            data.user.email || email,
            pendingProfile?.name || data.user.user_metadata?.name || email.split('@')[0],
            'en',
            'employer',
            {
              ...pendingProfile,
              role: 'employer',
              userType: 'employer',
              organizationRole: 'owner',
            },
          ),
          id: data.user.id,
          email: data.user.email || email,
        };

        const createResponse = await apiFetch('/users', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(repairedProfile),
        });
        result = await createResponse.json();
        if (!createResponse.ok || !result.success) {
          throw new Error(result.error || 'Your organization profile could not be created.');
        }
        localStorage.removeItem(pendingSignupKey(data.user.id));
      } else if (response && (!response.ok || !result.success)) {
        throw new Error(result.error || 'Could not load employer profile.');
      }

      const pendingRole = pendingProfile?.role || pendingProfile?.userType;
      const loadedRole = result.data?.role || result.data?.userType;
      if (directProfile && pendingRole && pendingRole !== loadedRole) {
        localStorage.removeItem(pendingSignupKey(data.user.id));
      }

      const role = result.data.role || result.data.userType;
      if (managementPortal === 'admin' && role !== 'admin') {
        await supabase.auth.signOut();
        const message = 'This account is not a platform admin. Please use the employer or student portal.';
        toast.warning(message, 'Wrong Portal');
        throw new Error(message);
      }

      if (role !== 'admin' && role !== 'employer') {
        await supabase.auth.signOut();
        const message = 'This account does not have employer portal access.';
        toast.warning(message, 'Access Denied');
        throw new Error(message);
      }

      setUserProfile(result.data);
      if (role === 'admin') {
        setManagementPortal('admin');
        toast.success('Signed in to the Admin Portal.', 'Welcome Back');
        navigateTo('admin', '/admin/dashboard');
      } else {
        setManagementPortal('employer');
        toast.success('Signed in to the Employer Portal.', 'Welcome Back');
        navigateTo('admin', '/employer/dashboard');
      }
    } catch (error) {
      console.error('Error logging in to employer portal:', error);
      const message = error instanceof Error ? error.message : 'Employer portal login failed. Please try again.';
      toast.error(message, 'Sign In Failed');
      throw new Error(message);
    }
  };

  const handleAdminLogout = async () => {
    await supabase.auth.signOut();
    setUserProfile(createEmptyProfile());
    navigateTo('onboarding', '/');
  };

  const handleRefugeeLogout = async () => {
    supabase.auth.signOut();
    setShowNotifications(false);
    setUserProfile(createEmptyProfile());
    navigateTo('onboarding', '/');
  };

  // Screen routing
  if (currentScreen === 'reset-password') {
    return screenWithToasts(
      <Suspense fallback={<ScreenFallback />}>
        <ResetPassword
          onComplete={handleResetComplete}
          onBack={() => navigateTo('onboarding', '/')}
        />
      </Suspense>,
    );
  }

  if (currentScreen === 'refugee-login') {
    return screenWithToasts(
      <Suspense fallback={<ScreenFallback />}>
        <RefugeeLogin
          onLogin={handleRefugeeLogin}
          onSocialAuth={(provider) => handleRefugeeSocialAuth(provider, 'signin')}
          onSignup={() => navigateTo('refugee-signup', '/dashboard/signup')}
          onBack={() => navigateTo('onboarding', '/')}
          onPasswordReset={handlePasswordResetRequest}
          onResendVerification={handleResendVerification}
        />
      </Suspense>,
    );
  }

  if (currentScreen === 'refugee-signup') {
    return screenWithToasts(
      <Suspense fallback={<ScreenFallback />}>
        <RefugeeSignup
          onSignup={handleRefugeeSignup}
          onSocialAuth={(provider, language, name) => handleRefugeeSocialAuth(provider, 'signup', language, name)}
          onBackToLogin={() => navigateTo('refugee-login', '/dashboard/login')}
          language={userProfile.language}
        />
      </Suspense>,
    );
  }

  if (currentScreen === 'admin-login') {
    return screenWithToasts(
      <Suspense fallback={<ScreenFallback />}>
        <AdminLogin
          portal={managementPortal}
          onLogin={handleAdminLogin}
          onSocialAuth={(provider) => handleEmployerSocialAuth(provider, 'signin')}
          onPasswordReset={handlePasswordResetRequest}
          onResendVerification={handleResendVerification}
          onSignup={() => {
            setManagementPortal('employer');
            navigateTo('admin-signup', '/employer/signup');
          }}
          onBack={() => navigateTo('onboarding', '/')}
        />
      </Suspense>,
    );
  }

  if (currentScreen === 'admin-signup') {
    return screenWithToasts(
      <Suspense fallback={<ScreenFallback />}>
        <AdminSignup
          onSignup={handleAdminSignup}
          onSocialAuth={(provider, organizationName, name) =>
            handleEmployerSocialAuth(provider, 'signup', organizationName, name)
          }
          onBackToLogin={() => {
            setManagementPortal('employer');
            navigateTo('admin-login', '/employer/login');
          }}
        />
      </Suspense>,
    );
  }

  if (currentScreen === 'admin') {
    return screenWithToasts(
      <Suspense fallback={<ScreenFallback />}>
        <AdminPanel portal={managementPortal} currentUser={userProfile} onLogout={handleAdminLogout} />
      </Suspense>,
    );
  }

  if (currentScreen === 'onboarding') {
    return screenWithToasts(
      <Suspense fallback={<ScreenFallback />}>
        <Onboarding onLanguageSelect={handleLanguageSelect} />
      </Suspense>,
    );
  }

  if (currentScreen === 'profiling') {
    return screenWithToasts(
      <Suspense fallback={<ScreenFallback />}>
        <SkillProfiling
          language={userProfile.language}
          onComplete={handleSkillsComplete}
          onBack={() => navigateTo('refugee-signup', '/dashboard/signup')}
        />
      </Suspense>,
    );
  }

  return (
    <div className="flex flex-col h-screen bg-white">
      {/* Header with Language Switcher - Clean Design */}
      <div className="bg-white border-b border-gray-200 px-4 py-2 shadow-sm">
        <div className="flex justify-between items-center max-w-7xl mx-auto">
          <div className="flex items-center gap-2.5 rounded-[22px]">
            <Handshake className="w-6 h-6 text-blue-600" />
            <div className="flex flex-col">
              <span className="text-[1.05rem] font-medium leading-tight text-slate-700">ProMatchAI</span>
              <span className="text-[11px] text-slate-500">Powered by AI</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {userProfile.userType === 'refugee' && currentScreen === 'main' && (
              <div className="rounded-full border border-slate-200 bg-white shadow-sm">
                <NotificationBell
                  onClick={() => setShowNotifications(true)}
                  userProfile={userProfile}
                />
              </div>
            )}
            <LanguageSwitcher 
              currentLanguage={userProfile.language} 
              onLanguageChange={handleLanguageChange}
            />
            {userProfile.userType === 'refugee' && (
              userProfile.profilePicture ? (
                <img
                  src={userProfile.profilePicture}
                  alt={userProfile.name}
                  className="h-8 w-8 rounded-full object-cover ring-2 ring-blue-200 ring-offset-2"
                />
              ) : (
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[linear-gradient(135deg,#60a5fa_0%,#8b5cf6_100%)] text-xs text-white ring-2 ring-blue-200 ring-offset-2 shadow-sm">
                  {userProfile.name?.charAt(0).toUpperCase() || 'U'}
                </div>
              )
            )}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-auto bg-gray-50">
        <Suspense fallback={<ScreenFallback />}>
          {showNotifications ? (
            <NotificationsView
              userProfile={userProfile}
              onBack={() => setShowNotifications(false)}
            />
          ) : (
            <>
              {activeTab === 'home' && (
                <Dashboard
                  userProfile={userProfile}
                  onUpdateProfile={setUserProfile}
                  onOpenJobs={() => setActiveTab('jobs')}
                />
              )}
              {activeTab === 'jobs' && <JobsTab userProfile={userProfile} onUpdateProfile={setUserProfile} />}
              {activeTab === 'learn' && <LearnTab userProfile={userProfile} onCourseComplete={handleCourseComplete} onUpdateProfile={setUserProfile} />}
              {activeTab === 'profile' && <ProfileTab userProfile={userProfile} onLogout={handleRefugeeLogout} onUpdateProfile={setUserProfile} />}
            </>
          )}
        </Suspense>
      </div>

      {/* AI Career Assistant - Floating Button */}
      {!showNotifications && (
        <Suspense fallback={null}>
          <AICareerAssistant userProfile={userProfile} language={userProfile.language} />
        </Suspense>
      )}

      {/* Bottom Navigation - Clean Design */}
      <nav className="bg-white border-t border-gray-200 px-4 py-3 safe-area-bottom shadow-sm">
        <div className="flex justify-around items-center max-w-2xl mx-auto">
          <button
            onClick={() => setActiveTab('home')}
            className={`relative flex flex-col items-center px-3 pb-1 pt-3 transition-all ${
              activeTab === 'home' 
                ? 'text-[#2E63C3]' 
                : 'text-gray-500 hover:text-[#5B7BD5]'
            }`}
          >
            <span
              className={`absolute left-1/2 top-0 h-1 -translate-x-1/2 rounded-full transition-all ${
                activeTab === 'home' ? 'w-10 bg-[#5B7BD5]' : 'w-0 bg-transparent'
              }`}
            />
            <Home className="w-6 h-6" />
            <span className="text-xs mt-1">{t.navHome}</span>
          </button>
          <button
            onClick={() => setActiveTab('jobs')}
            className={`relative flex flex-col items-center px-3 pb-1 pt-3 transition-all ${
              activeTab === 'jobs' 
                ? 'text-[#2E63C3]' 
                : 'text-gray-500 hover:text-[#5B7BD5]'
            }`}
          >
            <span
              className={`absolute left-1/2 top-0 h-1 -translate-x-1/2 rounded-full transition-all ${
                activeTab === 'jobs' ? 'w-10 bg-[#5B7BD5]' : 'w-0 bg-transparent'
              }`}
            />
            <Briefcase className="w-6 h-6" />
            <span className="text-xs mt-1">{t.navJobs}</span>
          </button>
          <button
            onClick={() => setActiveTab('learn')}
            className={`relative flex flex-col items-center px-3 pb-1 pt-3 transition-all ${
              activeTab === 'learn' 
                ? 'text-[#2E63C3]' 
                : 'text-gray-500 hover:text-[#5B7BD5]'
            }`}
          >
            <span
              className={`absolute left-1/2 top-0 h-1 -translate-x-1/2 rounded-full transition-all ${
                activeTab === 'learn' ? 'w-10 bg-[#5B7BD5]' : 'w-0 bg-transparent'
              }`}
            />
            <BookOpen className="w-6 h-6" />
            <span className="text-xs mt-1">{t.navLearn}</span>
          </button>
          <button
            onClick={() => setActiveTab('profile')}
            className={`relative flex flex-col items-center px-3 pb-1 pt-3 transition-all ${
              activeTab === 'profile' 
                ? 'text-[#2E63C3]' 
                : 'text-gray-500 hover:text-[#5B7BD5]'
            }`}
          >
            <span
              className={`absolute left-1/2 top-0 h-1 -translate-x-1/2 rounded-full transition-all ${
                activeTab === 'profile' ? 'w-10 bg-[#5B7BD5]' : 'w-0 bg-transparent'
              }`}
            />
            <User className="w-6 h-6" />
            <span className="text-xs mt-1">{t.navProfile}</span>
          </button>
        </div>
      </nav>
      <ToastContainer toasts={toasts} onClose={removeToast} />
    </div>
  );
}
