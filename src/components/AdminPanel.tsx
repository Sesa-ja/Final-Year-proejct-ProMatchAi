import { useState, useEffect, useRef, type FormEvent } from 'react';
import { 
  Users, Briefcase, BookOpen, TrendingUp, Search, Plus, Edit, Trash2, 
  BarChart3, Download, X, Check, Clock, FileText, Upload, Video, File, Eye, UserCog, Camera, Building2, ArrowLeft, LogOut, Mail, Sparkles, BookmarkPlus, BookmarkCheck, Bookmark, ShieldCheck, AlertCircle, MessageSquare, GraduationCap, ExternalLink, Handshake
} from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';
import { Badge } from './ui/badge';
import { apiFetch } from '../utils/supabase/api';
import { supabase } from '../utils/supabase/client';
import { toast, ToastContainer, useToast } from './ui/toast';
import AdminApplicantManagement from './AdminApplicantManagement';
import EmailAutomationSettings from './EmailAutomationSettings';
import ShortlistManagement from './ShortlistManagement';
import RecommendedCandidatesPanel from './RecommendedCandidatesPanel';
import InterviewInvitationDialog from './InterviewInvitationDialog';
import ConfirmationDialog from './ConfirmationDialog';
import ApplicationManagementPanel from './ApplicationManagementPanel';
import JobManagementPanel from './JobManagementPanel';
import CourseManagementPanel from './CourseManagementPanel';
import NotificationBell from './NotificationBell';
import NotificationsView from './NotificationsView';
import SupportDashboard from './SupportDashboard';
import type { ApplicationStatus, UserProfile } from '../App';
import { computeReciprocalMatchScore, recommendCandidatesForOpportunity } from '../utils/recommendations';
import { filterDeletedJobs, markJobDeleted, unmarkJobDeleted } from '../utils/jobVisibility';
import { isCourseStorageUrl, resolveCourseMediaUrl, uploadCourseMediaFile, verifyCourseMediaExists } from '../utils/courseMediaStorage';
import {
  addNotification,
  addApplicationStatusNotification,
  addInterviewInvitationNotification,
  addShortlistNotification,
  addAdminVerificationSubmittedNotification,
  addVerificationStatusNotification,
  queueEmailNotification,
} from '../utils/notifications';
import { defaultPartnerOrganizations, type PartnerOrganization, type PartnerAccent, type PartnerIcon } from '../utils/partners';
import type {
  AdminAnalytics,
  AdminApplication,
  AdminCourse,
  AdminJob,
  AdminModalType,
  AdminTab,
  AdminUser,
  CandidateRecommendation,
  CourseFormData,
  CourseModule,
  EditableAdminItem,
  ItemFormData,
  ShortlistRecord,
} from '../types/admin';

// Helper function to remove duplicates from arrays based on id
const deduplicateById = <T extends { id: string | number }>(items: T[]): T[] => {
  if (!items || items.length === 0) return [];
  
  const seen = new Set<string | number>();
  const unique: T[] = [];
  
  for (const item of items) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      unique.push(item);
    }
  }
  
  return unique;
};

type EmployerOrganizationRow = {
  id: string;
  owner_id: string;
  organization_name: string;
  description?: string | null;
  logo_url?: string | null;
  data?: Record<string, any> | null;
  created_at?: string;
  updated_at?: string;
};

const emptyPartnerForm: Omit<PartnerOrganization, 'id' | 'createdAt' | 'updatedAt'> = {
  name: '',
  subtitle: '',
  description: '',
  website: '',
  icon: 'building',
  accent: 'blue',
};

const partnerIconMap: Record<PartnerIcon, typeof Building2> = {
  building: Building2,
  graduation: GraduationCap,
  users: Users,
};

const partnerAccentClasses: Record<PartnerAccent, { card: string; icon: string }> = {
  blue: { card: 'bg-blue-50 border-blue-100', icon: 'bg-blue-600' },
  green: { card: 'bg-emerald-50 border-emerald-100', icon: 'bg-emerald-600' },
  purple: { card: 'bg-violet-50 border-violet-100', icon: 'bg-violet-600' },
};

const hasEmployerOrganizationSignal = (user: Pick<AdminUser, 'organizationName'> & {
  employerOrganizationId?: string;
  organizationDescription?: string;
  industry?: string;
  website?: string;
  hiringAreas?: string;
}) =>
  Boolean(
    user.employerOrganizationId ||
    user.organizationName ||
    user.organizationDescription ||
    user.industry ||
    user.website ||
    user.hiringAreas,
  );

const getUserRole = (user: Pick<AdminUser, 'userType' | 'organizationName'> & {
  role?: string;
  employerOrganizationId?: string;
  organizationDescription?: string;
  industry?: string;
  website?: string;
  hiringAreas?: string;
}) => {
  if (user.role === 'admin' || user.userType === 'admin') return 'admin';
  if (user.role === 'employer' || user.userType === 'employer' || hasEmployerOrganizationSignal(user)) return 'employer';
  return user.role || user.userType || 'refugee';
};

const isRefugeeUser = (user: Pick<AdminUser, 'userType'> & { role?: string }) =>
  getUserRole(user) === 'refugee';

const isEmployerUser = (user: Pick<AdminUser, 'userType'> & { role?: string }) =>
  getUserRole(user) === 'employer';

const normalizeAdminUser = (user: AdminUser & { role?: string }): AdminUser & { role?: string } => {
  const role = getUserRole(user);
  return {
    ...user,
    role,
    userType: role as AdminUser['userType'],
    skills: user.skills || [],
    learning: user.learning || [],
    education: user.education || [],
    experience: user.experience || [],
    badges: user.badges || [],
    createdAt: user.createdAt || new Date().toISOString(),
  };
};

const mergeEmployerOrganization = (
  user: AdminUser & { role?: string },
  organization?: EmployerOrganizationRow,
): AdminUser & { role?: string; employerOrganizationId?: string } => {
  if (!organization) return normalizeAdminUser(user);

  const organizationData = organization.data || {};
  return normalizeAdminUser({
    ...user,
    ...organizationData,
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role === 'admin' ? 'admin' : 'employer',
    userType: user.userType === 'admin' ? 'admin' : 'employer',
    employerOrganizationId: organization.id,
    organizationName: organization.organization_name || organizationData.organizationName || user.organizationName,
    organizationDescription: organization.description || organizationData.organizationDescription || user.organizationDescription,
    organizationLogo: organization.logo_url || organizationData.organizationLogo || user.organizationLogo,
    createdAt: user.createdAt || organization.created_at,
    updatedAt: user.updatedAt || organization.updated_at,
  } as AdminUser & { role?: string; employerOrganizationId?: string });
};

const mergeEmployerOrganizations = (
  users: Array<AdminUser & { role?: string }>,
  organizations: EmployerOrganizationRow[] = [],
) => {
  const organizationsByOwner = new Map(organizations.map((organization) => [String(organization.owner_id), organization]));
  return users.map((user) => mergeEmployerOrganization(user, organizationsByOwner.get(String(user.id))));
};

const reconcileCurrentAdminUser = (
  users: Array<AdminUser & { role?: string }>,
  currentUser?: (UserProfile & { role?: string }) | null,
) => {
  if (!currentUser?.id || (currentUser.role || currentUser.userType) !== 'admin') {
    return users.map(normalizeAdminUser);
  }

  return users.map((user) => {
    const isCurrentAdmin =
      String(user.id) === String(currentUser.id) ||
      (user.email && currentUser.email && user.email.toLowerCase() === currentUser.email.toLowerCase());

    if (!isCurrentAdmin) return normalizeAdminUser(user);

    return normalizeAdminUser({
      ...user,
      ...currentUser,
      id: user.id || currentUser.id,
      email: user.email || currentUser.email,
      name: user.name || currentUser.name,
      role: 'admin',
      userType: 'admin',
    } as AdminUser & { role?: string });
  });
};

const adminUserFromProfileRow = (row: any): AdminUser & { role?: string } =>
  normalizeAdminUser({
    ...(row.data || {}),
    id: row.id,
    email: row.email || '',
    name: row.name || 'User',
    role: row.role || 'refugee',
    userType: row.role || 'refugee',
    phone: row.phone || undefined,
    location: row.location || undefined,
    language: row.language || 'en',
    languages: row.languages || ['English'],
    skills: row.skills || [],
    learning: row.learning || [],
    education: row.education || [],
    experience: row.experience || [],
    badges: row.badges || [],
    interests: row.interests || [],
    preferredSectors: row.preferred_sectors || [],
    preferredOpportunityTypes: row.preferred_opportunity_types || [],
    bio: row.bio || '',
    summary: row.summary || '',
    workModePreference: row.work_mode_preference || 'flexible',
    createdAt: row.created_at || new Date().toISOString(),
    organizationName: row.organization_name || undefined,
    organizationDescription: row.organization_description || undefined,
    organizationLogo: row.organization_logo || undefined,
  } as AdminUser & { role?: string });

const normalizeDeleteSignature = (value?: string) => (value || '').trim().toLowerCase();

const sameJobSignature = (
  left?: Pick<AdminJob, 'title' | 'company' | 'location'>,
  right?: Pick<AdminJob, 'title' | 'company' | 'location'>,
) =>
  normalizeDeleteSignature(left?.title) === normalizeDeleteSignature(right?.title) &&
  normalizeDeleteSignature(left?.company) === normalizeDeleteSignature(right?.company) &&
  normalizeDeleteSignature(left?.location) === normalizeDeleteSignature(right?.location);

const sameCourseSignature = (
  left?: Pick<AdminCourse, 'title' | 'duration' | 'description'>,
  right?: Pick<AdminCourse, 'title' | 'duration' | 'description'>,
) =>
  normalizeDeleteSignature(left?.title) === normalizeDeleteSignature(right?.title) &&
  normalizeDeleteSignature(left?.duration) === normalizeDeleteSignature(right?.duration) &&
  normalizeDeleteSignature(left?.description) === normalizeDeleteSignature(right?.description);

const sameApplicationSignature = (
  left?: Pick<AdminApplication, 'userId' | 'jobId' | 'jobTitle' | 'company' | 'userEmail'>,
  right?: Pick<AdminApplication, 'userId' | 'jobId' | 'jobTitle' | 'company' | 'userEmail'>,
) =>
  normalizeDeleteSignature(left?.userId) === normalizeDeleteSignature(right?.userId) &&
  normalizeDeleteSignature(left?.jobId) === normalizeDeleteSignature(right?.jobId) &&
  normalizeDeleteSignature(left?.jobTitle) === normalizeDeleteSignature(right?.jobTitle) &&
  normalizeDeleteSignature(left?.company) === normalizeDeleteSignature(right?.company) &&
  normalizeDeleteSignature(left?.userEmail) === normalizeDeleteSignature(right?.userEmail);

type EmployerProfileDraft = UserProfile & Record<string, any>;

type VerificationStatus = 'submitted' | 'under_review' | 'additional_info_required' | 'approved' | 'rejected';

type RefugeeVerificationRequest = {
  id: string;
  user_id: string;
  refugee_id_number: string;
  document_url?: string | null;
  document_name?: string | null;
  status: VerificationStatus;
  admin_note?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  data?: {
    country?: string | null;
    organization?: string | null;
    description?: string | null;
    comments?: string | null;
    documents?: Array<{
      name: string;
      url?: string;
      type?: string;
      size?: number;
    }>;
    requestedDocuments?: string | null;
    history?: Array<{
      status: VerificationStatus;
      note?: string;
      requestedDocuments?: string;
      at: string;
      actorId?: string;
    }>;
  };
  created_at: string;
  updated_at?: string;
};

const verificationStatusLabels: Record<VerificationStatus, string> = {
  submitted: 'Submitted',
  under_review: 'Under Review',
  additional_info_required: 'Additional Info Required',
  approved: 'Approved',
  rejected: 'Rejected',
};

const isMissingVerificationTableError = (error: unknown) => {
  const message = String((error as { message?: string })?.message || error || '').toLowerCase();
  return (
    message.includes('refugee_verifications') &&
    (message.includes('could not find the table') ||
      message.includes('does not exist') ||
      message.includes('schema cache'))
  );
};

const employerChecklist = [
  {
    label: 'Company name and legal identity',
    reason: 'Applicants need to know who owns the opportunity.',
    fields: ['organizationName', 'name'],
  },
  {
    label: 'Industry, size, and hiring categories',
    reason: 'Improves matching and makes the company easier to evaluate.',
    fields: ['industry', 'companySize', 'hiringAreas'],
  },
  {
    label: 'Website, location, and public contact',
    reason: 'Public contact details increase trust before students apply.',
    fields: ['website', 'location', 'email', 'phone'],
  },
  {
    label: 'Logo and organization description',
    reason: 'Branding and context make the profile feel authentic.',
    fields: ['organizationLogo', 'organizationDescription'],
  },
  {
    label: 'Hiring requirements and applicant workflow',
    reason: 'Clear expectations reduce low-quality applications.',
    fields: ['opportunityTypes', 'workModes', 'preferredSkills'],
  },
  {
    label: 'Verified owner account with employer role',
    reason: 'Shows applicants that the account is connected to an employer role.',
    fields: ['role'],
    isComplete: (profile: EmployerProfileDraft) => (profile.role || profile.userType) === 'employer',
  },
];

const hasProfileValue = (profile: EmployerProfileDraft, field: string) => {
  const value = profile[field];
  if (Array.isArray(value)) return value.length > 0;
  return Boolean(String(value || '').trim());
};

const getEmployerChecklistStatus = (profile: EmployerProfileDraft) =>
  employerChecklist.map((item) => {
    const completed = item.isComplete
      ? item.isComplete(profile)
      : item.fields.every((field) => hasProfileValue(profile, field));
    const missing = item.fields.filter((field) => !hasProfileValue(profile, field));
    return { ...item, completed, missing };
  });

const getCompletionPercentage = (profile: EmployerProfileDraft) => {
  const status = getEmployerChecklistStatus(profile);
  return Math.round((status.filter((item) => item.completed).length / status.length) * 100);
};

const toSupabaseProfileUpdate = (profile: EmployerProfileDraft) => ({
  name: profile.name || 'Organization Owner',
  email: profile.email || '',
  role: profile.role || profile.userType || 'employer',
  phone: profile.phone || null,
  location: profile.location || null,
  organization_name: profile.organizationName || profile.name || null,
  organization_description: profile.organizationDescription || null,
  organization_logo: profile.organizationLogo || null,
  data: {
    ...profile,
    profileCompletion: profile.profileCompletion,
    trustStatus: profile.trustStatus,
  },
});

const toSupabaseEmployerUpdate = (profile: EmployerProfileDraft) => ({
  id: `org-${profile.id}`,
  owner_id: profile.id,
  organization_name: profile.organizationName || profile.name || 'Organization',
  description: profile.organizationDescription || null,
  logo_url: profile.organizationLogo || null,
  data: {
    ...profile,
    role: 'employer',
    userType: 'employer',
    organizationRole: profile.organizationRole || 'owner',
    profileCompletion: profile.profileCompletion,
    trustStatus: profile.trustStatus,
  },
});

const mergeByMatcher = <T extends { id: string }>(
  localItems: T[],
  backendItems: T[],
  isSameItem: (left: T, right: T) => boolean,
) => {
  const merged = [...backendItems];

  for (const localItem of localItems) {
    const existingIndex = merged.findIndex((item) => item.id === localItem.id || isSameItem(item, localItem));
    if (existingIndex === -1) {
      merged.push(localItem);
    } else {
      merged[existingIndex] = { ...localItem, ...merged[existingIndex] };
    }
  }

  return deduplicateById(merged);
};

const resourcePathByType: Record<'job' | 'course' | 'application', string> = {
  job: 'jobs',
  course: 'courses',
  application: 'applications',
};

const makeId = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

const toArray = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.map((item) => String(item)).filter(Boolean);
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
};

const VideoPreview = ({ src, className }: { src?: string; className?: string }) => {
  const [resolvedSrc, setResolvedSrc] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    setErrorMessage('');
    setResolvedSrc('');
    if (!src) return;

    resolveCourseMediaUrl(src)
      .then((url) => setResolvedSrc(url))
      .catch((error) => setErrorMessage(error instanceof Error ? error.message : 'Video preview is unavailable.'));
  }, [src]);

  if (!src) return null;
  if (errorMessage || !resolvedSrc) {
    return (
      <div className="rounded-xl border border-dashed border-[#F2C9B8] bg-[#FFF7F1] px-4 py-6 text-center text-sm text-[#B85D12]">
        {errorMessage || 'Video preview will appear after the file is available.'}
      </div>
    );
  }

  return <video src={resolvedSrc} controls preload="metadata" className={className || 'max-h-56 w-full rounded-xl bg-slate-950'} />;
};

const createDefaultCourseModule = (title = 'Getting Started'): CourseModule => ({
  id: makeId('module'),
  title,
  description: 'Introduce the topic, key concepts, and expected learner outcomes.',
  lessons: [
    {
      id: makeId('lesson'),
      title: 'Overview lesson',
      type: 'article',
      duration: '10 min',
      content: 'Add notes, links, images, or video references for this lesson.',
      resources: [],
    },
  ],
});

const normalizeCourseDraft = (course: Partial<AdminCourse | CourseFormData>): CourseFormData => ({
  ...(course as Record<string, any>),
  title: course.title || '',
  description: course.description || '',
  category: course.category || 'Digital Skills',
  level: course.level || 'beginner',
  duration: course.duration || '',
  issuer: course.issuer || 'ProMatchAI Learning Center',
  certificateName: course.certificateName || '',
  thumbnailUrl: course.thumbnailUrl || '',
  instructor: {
    name: course.instructor?.name || 'ProMatchAI Instructor',
    title: course.instructor?.title || 'Learning Facilitator',
    bio: course.instructor?.bio || '',
    avatarUrl: course.instructor?.avatarUrl || '',
  },
  prerequisites: toArray(course.prerequisites),
  learningObjectives: toArray(course.learningObjectives),
  modules: course.modules?.length ? course.modules : [createDefaultCourseModule()],
  pricing: {
    isFreeForRefugees: course.pricing?.isFreeForRefugees ?? true,
    price: Number(course.pricing?.price ?? 0),
    currency: course.pricing?.currency || 'USD',
    discountPercent: Number(course.pricing?.discountPercent ?? 0),
    promotionCode: course.pricing?.promotionCode || '',
  },
  discussionEnabled: course.discussionEnabled ?? true,
  certificateEnabled: course.certificateEnabled ?? true,
  status: course.status || 'active',
  offlineAvailable: Boolean(course.offlineAvailable),
  videoUrl: course.videoUrl || '',
  materials: course.materials || [],
});

const isVolatileInlineMediaUrl = (url?: string | null) =>
  Boolean(
    url?.startsWith('blob:') ||
      url?.startsWith('data:video') ||
      url?.startsWith('data:application') ||
      url?.startsWith('local-media://'),
  );

const stripVolatileCourseMedia = (course: CourseFormData): CourseFormData => ({
  ...course,
  videoUrl: isVolatileInlineMediaUrl(course.videoUrl) ? '' : course.videoUrl,
  materials: (course.materials || []).map((material) => ({
    ...material,
    url: isVolatileInlineMediaUrl(material.url) ? '' : material.url,
  })),
  modules: course.modules.map((module) => ({
    ...module,
    lessons: module.lessons.map((lesson) => ({
      ...lesson,
      videoUrl: isVolatileInlineMediaUrl(lesson.videoUrl) ? '' : lesson.videoUrl,
      resources: (lesson.resources || []).map((resource) => ({
        ...resource,
        url: isVolatileInlineMediaUrl(resource.url) ? '' : resource.url,
      })),
    })),
  })),
});

const isMissingCourseColumnError = (error: unknown) => {
  const message = String((error as { message?: string })?.message || error || '').toLowerCase();
  return message.includes('column') && (message.includes('does not exist') || message.includes('schema cache'));
};

const toSupabaseCourseRow = (course: CourseFormData & { id?: string; creatorId?: string; createdAt?: string }) => ({
  id: course.id,
  creator_id: course.creatorId || null,
  title: course.title,
  description: course.description,
  category: course.category || 'General',
  level: course.level || 'beginner',
  duration: course.duration || null,
  issuer: course.issuer || 'ProMatchAI Learning Center',
  certificate_name: course.certificateName || null,
  thumbnail_url: course.thumbnailUrl || null,
  instructor: course.instructor || {},
  prerequisites: course.prerequisites || [],
  learning_objectives: course.learningObjectives || [],
  modules: course.modules || [],
  pricing: course.pricing || { isFreeForRefugees: true, price: 0, currency: 'USD' },
  discussion_enabled: course.discussionEnabled ?? true,
  certificate_enabled: course.certificateEnabled ?? true,
  status: course.status || 'active',
  offline_available: Boolean(course.offlineAvailable),
  video_url: course.videoUrl || null,
  materials: course.materials || [],
  data: course,
});

const toLegacySupabaseCourseRow = (course: CourseFormData & { id?: string }) => ({
  id: course.id,
  title: course.title,
  description: course.description,
  duration: course.duration || null,
  issuer: course.issuer || 'ProMatchAI Learning Center',
  certificate_name: course.certificateName || null,
  status: course.status || 'active',
  offline_available: Boolean(course.offlineAvailable),
  video_url: course.videoUrl || null,
  materials: course.materials || [],
  data: course,
});

interface AdminPanelProps {
  onLogout: () => void;
  currentUser?: (UserProfile & { role?: string; organizationRole?: string }) | null;
  portal?: 'admin' | 'employer';
}

export default function AdminPanel({ onLogout, currentUser, portal = 'employer' }: AdminPanelProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [jobs, setJobs] = useState<AdminJob[]>([]);
  const [courses, setCourses] = useState<AdminCourse[]>([]);
  const [applications, setApplications] = useState<AdminApplication[]>([]);
  const [partners, setPartners] = useState<PartnerOrganization[]>(defaultPartnerOrganizations);
  const [partnerSearchTerm, setPartnerSearchTerm] = useState('');
  const [partnerForm, setPartnerForm] = useState(emptyPartnerForm);
  const [savingPartner, setSavingPartner] = useState(false);
  const [verificationRequests, setVerificationRequests] = useState<RefugeeVerificationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [modalType, setModalType] = useState<AdminModalType | null>(null);
  const [editingItem, setEditingItem] = useState<EditableAdminItem | null>(null);
  const [viewingUserCV, setViewingUserCV] = useState<AdminUser | null>(null);
  const [selectedRecommendationJobId, setSelectedRecommendationJobId] = useState<string>('');
  const [recommendedCandidates, setRecommendedCandidates] = useState<CandidateRecommendation[]>([]);
  const [shortlistedCandidateIds, setShortlistedCandidateIds] = useState<string[]>([]);
  const [shortlistRecords, setShortlistRecords] = useState<ShortlistRecord[]>([]);
  const [shortlistSearchTerm, setShortlistSearchTerm] = useState('');
  const [shortlistOpportunityFilter, setShortlistOpportunityFilter] = useState('all');
  const [shortlistSortOrder, setShortlistSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [inviteDialogOpen, setInviteDialogOpen] = useState(false);
  const [inviteDialogRecord, setInviteDialogRecord] = useState<ShortlistRecord | null>(null);
  const [inviteDialogCandidate, setInviteDialogCandidate] = useState<AdminUser | null>(null);
  const [inviteDialogOpportunity, setInviteDialogOpportunity] = useState<AdminJob | null>(null);
  const [inviteDialogNote, setInviteDialogNote] = useState('');
  const [inviteDialogReason, setInviteDialogReason] = useState('');
  const [inviteDialogProposedAt, setInviteDialogProposedAt] = useState('');
  const [inviteDialogMode, setInviteDialogMode] = useState<'video' | 'phone' | 'in_person'>('video');
  const [inviteDialogLocation, setInviteDialogLocation] = useState('');
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [confirmDialogTitle, setConfirmDialogTitle] = useState('');
  const [confirmDialogDescription, setConfirmDialogDescription] = useState('');
  const [confirmDialogAction, setConfirmDialogAction] = useState<(() => Promise<void> | void) | null>(null);
  const [showNotifications, setShowNotifications] = useState(false);
  const [selectedVerification, setSelectedVerification] = useState<RefugeeVerificationRequest | null>(null);
  const [verificationAdminNote, setVerificationAdminNote] = useState('');
  const [verificationRequestedDocuments, setVerificationRequestedDocuments] = useState('');
  const [employerProfile, setEmployerProfile] = useState<EmployerProfileDraft>(
    (currentUser || {}) as EmployerProfileDraft,
  );
  const [organizationSection, setOrganizationSection] = useState<'overview' | 'details' | 'branding' | 'hiring' | 'verification'>('overview');
  const { toasts, removeToast } = useToast();
  const tabsListRef = useRef<HTMLDivElement>(null);
  const currentRole = currentUser?.role || currentUser?.userType;
  const isPlatformAdmin = portal === 'admin' && currentRole === 'admin';
  const portalLabel = isPlatformAdmin ? 'Admin Dashboard' : 'Employer Dashboard';
  const portalDescription = isPlatformAdmin
    ? 'Manage platform users, learning content, opportunities, and access controls'
    : 'Manage your organization profile, opportunities, applicants, and shortlists';
  const visibleTabs: Array<{
    value: AdminTab;
    label: string;
    icon: typeof BarChart3;
    activeClassName: string;
  }> = [
    {
      value: 'dashboard',
      label: 'Dashboard',
      icon: BarChart3,
      activeClassName: 'data-[state=active]:bg-[#F1F6FF] data-[state=active]:text-[#2E63C3]',
    },
    ...(isPlatformAdmin
      ? [{
          value: 'users' as AdminTab,
          label: 'Users',
          icon: Users,
          activeClassName: 'data-[state=active]:bg-[#F1F6FF] data-[state=active]:text-[#2E63C3]',
        }]
      : []),
    {
      value: 'organization',
      label: isPlatformAdmin ? 'Organizations' : 'Company Profile',
      icon: Building2,
      activeClassName: 'data-[state=active]:bg-[#F7ECFF] data-[state=active]:text-[#6D50D8]',
    },
    ...(isPlatformAdmin
      ? [{
          value: 'partners' as AdminTab,
          label: 'Partners',
          icon: Handshake,
          activeClassName: 'data-[state=active]:bg-[#EEF9F2] data-[state=active]:text-[#18A96B]',
        }]
      : []),
    {
      value: 'jobs',
      label: 'Opportunities',
      icon: Briefcase,
      activeClassName: 'data-[state=active]:bg-[#FFF4EC] data-[state=active]:text-[#F17B2D]',
    },
    {
      value: 'courses',
      label: 'Courses',
      icon: BookOpen,
      activeClassName: 'data-[state=active]:bg-[#EEF9F2] data-[state=active]:text-[#18A96B]',
    },
    ...(isPlatformAdmin
      ? [{
          value: 'verifications' as AdminTab,
          label: 'Verifications',
          icon: ShieldCheck,
          activeClassName: 'data-[state=active]:bg-[#EFF6FF] data-[state=active]:text-[#2563EB]',
        }, {
          value: 'applications' as AdminTab,
          label: 'Applications',
          icon: FileText,
          activeClassName: 'data-[state=active]:bg-[#FBF3FF] data-[state=active]:text-[#7A57D0]',
        }, {
          value: 'support' as AdminTab,
          label: 'Support',
          icon: MessageSquare,
          activeClassName: 'data-[state=active]:bg-[#F1F6FF] data-[state=active]:text-[#2E63C3]',
        }]
      : []),
    {
      value: 'applicants',
      label: 'Applicants',
      icon: Users,
      activeClassName: 'data-[state=active]:bg-[#F1F6FF] data-[state=active]:text-[#2E63C3]',
    },
    {
      value: 'shortlists',
      label: 'Shortlists',
      icon: Bookmark,
      activeClassName: 'data-[state=active]:bg-[#FFF8EC] data-[state=active]:text-[#D48A1F]',
    },
    ...(isPlatformAdmin
      ? [{
          value: 'emails' as AdminTab,
          label: 'Platform Emails',
          icon: Mail,
          activeClassName: 'data-[state=active]:bg-[#FFF1F4] data-[state=active]:text-[#E05A73]',
        }]
      : []),
  ];
  const employerCompletion = getCompletionPercentage(employerProfile);
  const employerChecklistStatus = getEmployerChecklistStatus(employerProfile);
  const employerUsers = users.filter(isEmployerUser);
  const filteredPartners = partners.filter((partner) =>
    [partner.name, partner.subtitle, partner.description, partner.website]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(partnerSearchTerm.toLowerCase())),
  );

  const getApplicationMatchScore = (application: AdminApplication, user?: AdminUser, job?: AdminJob) => {
    if (!user || !job) {
      const storedScore = Number(application.matchScore);
      if (Number.isFinite(storedScore)) {
        return Math.max(0, Math.min(100, Math.round(storedScore)));
      }
    }

    const result = computeReciprocalMatchScore(
      user || {
        id: application.userId,
        name: application.userName || 'Candidate',
        skills: application.userSkills || [],
      },
      job || {
        id: application.jobId,
        title: application.jobTitle || 'Opportunity',
        company: application.company || '',
        requiredSkills: application.requiredSkills || [],
        location: application.location || '',
      },
    );

    return Math.max(0, Math.min(100, Math.round((result.score || 0) * 100)));
  };

  const syncCandidateApplicationRecords = (updatedApplications: AdminApplication[]) => {
    try {
      const storedUsers = localStorage.getItem('promatchai_users');
      if (!storedUsers) return;

      const allUsers: AdminUser[] = JSON.parse(storedUsers);
      const updatedUsers = allUsers.map((user) => {
        const userApplicationUpdates = updatedApplications.filter((application) => String(application.userId) === String(user.id));
        if (userApplicationUpdates.length === 0) return user;

        const currentApplications = ((user as AdminUser & { applications?: AdminApplication[] }).applications || []) as AdminApplication[];
        const applicationsById = new Map(currentApplications.map((application) => [String(application.id), application]));
        userApplicationUpdates.forEach((application) => {
          applicationsById.set(String(application.id), {
            ...(applicationsById.get(String(application.id)) || {}),
            ...application,
            appliedDate: application.appliedDate || application.createdAt,
            status: application.status,
          });
        });

        return {
          ...user,
          applications: Array.from(applicationsById.values()),
        };
      });

      localStorage.setItem('promatchai_users', JSON.stringify(updatedUsers));
      window.dispatchEvent(new CustomEvent('promatchai-applications-updated'));
    } catch (error) {
      console.error('Error syncing candidate application records:', error);
    }
  };

  // Handlers for applicant management
  const handleStatusChange = async (applicationId: string, newStatus: ApplicationStatus, updates: Partial<AdminApplication> = {}) => {
    const changedApplication = applications.find((app) => app.id === applicationId);
    const updatedAt = new Date().toISOString();
    const updatedApplications = applications.map(app =>
      app.id === applicationId ? { ...app, ...updates, status: newStatus, updatedAt } : app
    );
    setApplications(updatedApplications);
    localStorage.setItem('promatchai_applications', JSON.stringify(updatedApplications));
    syncCandidateApplicationRecords(updatedApplications.filter((app) => app.id === applicationId));
    if (changedApplication && (changedApplication.status !== newStatus || updates.interviewProposedAt || updates.interviewNote)) {
      addApplicationStatusNotification(
        changedApplication.userId,
        newStatus,
        changedApplication.jobTitle || 'your opportunity',
        changedApplication.company || 'the employer',
      );
      if (newStatus === 'interview_scheduled' && (updates.interviewProposedAt || updates.interviewNote)) {
        addInterviewInvitationNotification(
          changedApplication.userId,
          changedApplication.jobTitle || 'the interview',
          changedApplication.company || 'the employer',
          {
            proposedAt: updates.interviewProposedAt,
            mode: updates.interviewMode,
            location: updates.interviewLocation,
            reason: updates.interviewReason,
          },
        );
        queueEmailNotification(
          changedApplication.userEmail,
          `Interview proposal for ${changedApplication.jobTitle || 'your application'}`,
          `${changedApplication.company || 'The employer'} sent an interview scheduling update.\n\n${updates.interviewNote || ''}\n\nProposed time: ${updates.interviewProposedAt ? new Date(updates.interviewProposedAt).toLocaleString() : 'To be confirmed'}\nFormat: ${(updates.interviewMode || 'video').replace(/_/g, ' ')}\nLocation/link: ${updates.interviewLocation || 'To be shared by the employer'}`,
        );
      }
    }
    try {
      const response = await apiFetch(`/applications/${applicationId}`, {
        method: 'PUT',
        body: JSON.stringify({ ...updates, status: newStatus, updatedAt }),
      });
      if (!response.ok) throw new Error(`Status update failed with ${response.status}`);
    } catch (error) {
      toast.warning('The status changed locally but could not be synced to the server.', 'Status Not Synced');
    }
  };

  const handleBulkStatusChange = async (applicationIds: string[], newStatus: ApplicationStatus) => {
    const changedApplications = applications.filter((app) => applicationIds.includes(app.id) && app.status !== newStatus);
    const updatedApplications = applications.map(app =>
      applicationIds.includes(app.id) ? { ...app, status: newStatus, updatedAt: new Date().toISOString() } : app
    );
    setApplications(updatedApplications);
    localStorage.setItem('promatchai_applications', JSON.stringify(updatedApplications));
    syncCandidateApplicationRecords(updatedApplications.filter((app) => applicationIds.includes(app.id)));
    changedApplications.forEach((application) => {
      addApplicationStatusNotification(
        application.userId,
        newStatus,
        application.jobTitle || 'your opportunity',
        application.company || 'the employer',
      );
    });
    try {
      await Promise.all(
        applicationIds.map((applicationId) =>
          apiFetch(`/applications/${applicationId}`, {
            method: 'PUT',
            body: JSON.stringify({ status: newStatus }),
          }),
        ),
      );
    } catch (error) {
      toast.warning('Some status changes could not be synced to the server.', 'Bulk Update Not Synced');
    }
  };

  const handleSendNotification = (applicationIds: string[]) => {
    toast.info(`Sending notifications to ${applicationIds.length} applicant(s).`, 'Notifications');
  };

  const updateEmployerProfileField = (field: string, value: any) => {
    setEmployerProfile((profile) => ({ ...profile, [field]: value }));
  };

  const handleEmployerImageUpload = (
    event: React.ChangeEvent<HTMLInputElement>,
    field: 'organizationLogo' | 'organizationBanner',
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => updateEmployerProfileField(field, reader.result as string);
    reader.readAsDataURL(file);
  };

  const saveEmployerProfileDraft = async () => {
    if (!employerProfile.id) {
      toast.error('No employer profile is loaded yet.', 'Profile Not Saved');
      return;
    }

    const updatedProfile = {
      ...employerProfile,
      role: 'employer',
      userType: 'employer',
      profileCompletion: employerCompletion,
      trustStatus: employerCompletion >= 90 ? 'verified_ready' : 'incomplete',
    };
    setEmployerProfile(updatedProfile);

    const storedUsers = localStorage.getItem('promatchai_users');
    const usersData = storedUsers ? JSON.parse(storedUsers) : [];
    const nextUsers = usersData.map((user: AdminUser) =>
      String(user.id) === String(updatedProfile.id) ? { ...user, ...updatedProfile } : user,
    );
    if (!nextUsers.some((user: AdminUser) => String(user.id) === String(updatedProfile.id))) {
      nextUsers.push(updatedProfile);
    }
    localStorage.setItem('promatchai_users', JSON.stringify(nextUsers));
    localStorage.setItem('promatchai_current_user', JSON.stringify(updatedProfile));

    try {
      const response = await apiFetch(`/users/${updatedProfile.id}`, {
        method: 'PUT',
        body: JSON.stringify(updatedProfile),
      });
      if (!response.ok) {
        const errorBody = await response.json().catch(() => null);
        throw new Error(errorBody?.error || `Profile sync failed with ${response.status}`);
      }
      toast.success('Organization profile saved. Your trust score has been updated.', 'Profile Saved');
      return;
    } catch (edgeError) {
      console.warn('Edge Function profile sync failed, falling back to direct Supabase profile update:', edgeError);
    }

    const { error } = await supabase
      .from('profiles')
      .update(toSupabaseProfileUpdate(updatedProfile))
      .eq('id', updatedProfile.id);

    if (error) {
      toast.warning(
        `Saved locally, but Supabase rejected the profile update: ${error.message}`,
        'Draft Saved Locally',
      );
      return;
    }

    const { error: employerError } = await supabase
      .from('employers')
      .upsert(toSupabaseEmployerUpdate(updatedProfile));

    if (employerError) {
      toast.warning(
        `Profile saved, but the employer organization record was not updated: ${employerError.message}`,
        'Organization Partially Saved',
      );
      return;
    }

    toast.success('Organization profile saved directly to Supabase. Your trust score has been updated.', 'Profile Saved');
  };

  // Handle horizontal scroll with mouse wheel
  useEffect(() => {
    const wrapper = tabsListRef.current;
    if (!wrapper) return;

    // Find the TabsList element inside the wrapper
    const tabsList = wrapper.querySelector('[data-slot="tabs-list"]') as HTMLElement;
    if (!tabsList) return;

    const handleWheel = (e: WheelEvent) => {
      // Prevent default vertical scroll
      e.preventDefault();
      e.stopPropagation();
      
      // Scroll horizontally instead
      tabsList.scrollLeft += e.deltaY;
    };

    // Add event listener with passive: false to allow preventDefault
    wrapper.addEventListener('wheel', handleWheel, { passive: false });

    return () => {
      wrapper.removeEventListener('wheel', handleWheel);
    };
  }, []);

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    const handleInterviewUpdates = () => {
      fetchData();
      const activeJobId = selectedRecommendationJobId || jobs[0]?.id;
      if (activeJobId) {
        loadShortlist(activeJobId);
      }
    };

    window.addEventListener('promatchai-interviews-updated', handleInterviewUpdates);
    window.addEventListener('promatchai-verifications-updated', handleInterviewUpdates);
    window.addEventListener('storage', handleInterviewUpdates);
    window.addEventListener('focus', handleInterviewUpdates);

    return () => {
      window.removeEventListener('promatchai-interviews-updated', handleInterviewUpdates);
      window.removeEventListener('promatchai-verifications-updated', handleInterviewUpdates);
      window.removeEventListener('storage', handleInterviewUpdates);
      window.removeEventListener('focus', handleInterviewUpdates);
    };
  }, [selectedRecommendationJobId, jobs]);

  useEffect(() => {
    setEmployerProfile((currentUser || {}) as EmployerProfileDraft);
  }, [currentUser]);

  useEffect(() => {
    if (!visibleTabs.some((tab) => tab.value === activeTab)) {
      setActiveTab('dashboard');
    }
  }, [activeTab, visibleTabs]);

  useEffect(() => {
    const activeJobId = selectedRecommendationJobId || jobs[0]?.id;
    if (activeJobId) {
      fetchRecommendedCandidates(activeJobId);
      loadShortlist(activeJobId);
    }
  }, [jobs, users, selectedRecommendationJobId]);

  const fetchData = async () => {
    try {
      setLoading(true);
      
      // Try to load from localStorage first (offline-first approach)
      const storedUsers = localStorage.getItem('promatchai_users');
      const storedJobs = localStorage.getItem('promatchai_jobs');
      const storedCourses = localStorage.getItem('promatchai_courses');
      const storedApplications = localStorage.getItem('promatchai_applications');
      const storedVerifications = localStorage.getItem('promatchai_refugee_verifications');
      const storedPartners = localStorage.getItem('promatchai_partner_organizations');
      
      // Set data from localStorage
      const usersData: AdminUser[] = reconcileCurrentAdminUser(
        storedUsers ? JSON.parse(storedUsers).map(normalizeAdminUser) : [],
        currentUser,
      );
      const jobsData: AdminJob[] = storedJobs ? filterDeletedJobs(deduplicateById(JSON.parse(storedJobs))) : [];
      const coursesData: AdminCourse[] = storedCourses
        ? deduplicateById(JSON.parse(storedCourses)).map((course) =>
            stripVolatileCourseMedia(normalizeCourseDraft(course as AdminCourse)) as AdminCourse,
          )
        : [];
      const rawApplications: AdminApplication[] = storedApplications ? JSON.parse(storedApplications) : [];
      const localVerificationRequests: RefugeeVerificationRequest[] = storedVerifications ? JSON.parse(storedVerifications) : [];
      const localPartners: PartnerOrganization[] = storedPartners ? JSON.parse(storedPartners) : defaultPartnerOrganizations;
      
      // Enrich applications with user and job data
      const enrichedApplications: AdminApplication[] = rawApplications.map((app) => {
        const user = usersData.find((u) => u.id === app.userId);
        const job = jobsData.find((j) => j.id === app.jobId);
        
        return {
          ...app,
          status: app.status === ('pending' as ApplicationStatus) ? 'submitted' : app.status,
          appliedDate: app.appliedDate || app.createdAt || app.updatedAt || new Date().toISOString(),
          userName: user?.name || app.userName || 'Unknown User',
          userEmail: user?.email || app.userEmail || '',
          userSkills: user?.skills || [],
          requiredSkills: job?.requiredSkills || job?.skills || [],
          matchScore: getApplicationMatchScore(app, user, job),
        };
      });
      
      setUsers(isPlatformAdmin ? [] : usersData);
      setJobs(jobsData);
      setCourses(coursesData);
      setApplications(enrichedApplications);
      setPartners(localPartners);
      setVerificationRequests(isPlatformAdmin ? localVerificationRequests : []);
      if (isPlatformAdmin && currentUser?.id) {
        const queuedAdminVerificationNotifications = JSON.parse(
          localStorage.getItem('promatchai_admin_verification_notifications') || '[]',
        );
        queuedAdminVerificationNotifications.forEach((details: any) => {
          addAdminVerificationSubmittedNotification(currentUser.id, {
            requestId: details.requestId,
            userName: details.userName,
            refugeeIdNumber: details.refugeeIdNumber,
          });
        });
      }
      
      // Calculate analytics from localStorage data
      setAnalytics({
        totalRefugees: usersData.filter(isRefugeeUser).length,
        totalEmployers: usersData.filter(isEmployerUser).length,
        totalJobs: jobsData.length,
        activeJobs: jobsData.filter((j) => j.status === 'active').length,
        totalCourses: coursesData.length,
        totalApplications: rawApplications.length,
        successfulMatches: rawApplications.filter((a) => a.status === 'accepted').length,
      });
      
      setLoading(false);
      
      // Try to fetch from backend in the background (optional)
      try {
        const [analyticsRes, usersRes, jobsRes, coursesRes, applicationsRes, verificationsRes, partnersRes] = await Promise.all([
          apiFetch(`/analytics`),
          apiFetch(`/users`),
          apiFetch(`/jobs`),
          apiFetch(`/courses`),
          apiFetch(`/applications`),
          isPlatformAdmin ? apiFetch(`/refugee-verifications`) : Promise.resolve(null),
          apiFetch(`/partners`),
        ]);

        const analyticsData = await analyticsRes.json();
        const backendUsersData = await usersRes.json();
        const backendJobsData = await jobsRes.json();
        const backendCoursesData = await coursesRes.json();
        const backendApplicationsData = await applicationsRes.json();
        const backendVerificationsData = verificationsRes && verificationsRes.ok
          ? await verificationsRes.json()
          : { success: false, data: localVerificationRequests };
        const backendPartnersData = partnersRes.ok
          ? await partnersRes.json()
          : { success: false, data: localPartners };

        let backendUsers: AdminUser[] = (backendUsersData.data || []).map(normalizeAdminUser);
        if (isPlatformAdmin) {
          const { data: employerRows, error: employerRowsError } = await supabase
            .from('employers')
            .select('*');
          if (!employerRowsError && Array.isArray(employerRows)) {
            backendUsers = mergeEmployerOrganizations(backendUsers, employerRows as EmployerOrganizationRow[]);
          }
        }
        backendUsers = reconcileCurrentAdminUser(backendUsers, currentUser);
        const backendJobsRaw: AdminJob[] = filterDeletedJobs(deduplicateById((backendJobsData.data || []) as AdminJob[]));
        const backendCoursesRaw: AdminCourse[] = deduplicateById((backendCoursesData.data || []) as AdminCourse[])
          .map((course) => stripVolatileCourseMedia(normalizeCourseDraft(course)) as AdminCourse);
        const backendRawApplications: AdminApplication[] = backendApplicationsData.data || [];
        const mergedJobs = backendJobsRaw;
        const mergedCourses = backendCoursesRaw;
        const mergedApplicationsRaw = deduplicateById(backendRawApplications);
        
        // Enrich backend applications too
        const backendEnrichedApplications: AdminApplication[] = mergedApplicationsRaw.map((app) => {
          const user = backendUsers.find((u) => u.id === app.userId);
          const job = mergedJobs.find((j) => j.id === app.jobId);
          
          return {
            ...app,
            status: app.status === ('pending' as ApplicationStatus) ? 'submitted' : app.status,
            appliedDate: app.appliedDate || app.createdAt || app.updatedAt || new Date().toISOString(),
            userName: user?.name || app.userName || 'Unknown User',
            userEmail: user?.email || app.userEmail || '',
            userSkills: user?.skills || [],
            requiredSkills: job?.requiredSkills || job?.skills || [],
            matchScore: getApplicationMatchScore(app, user, job),
          };
        });

        const nextAnalytics = {
          ...(analyticsData.data as AdminAnalytics),
          totalRefugees: backendUsers.filter(isRefugeeUser).length,
          totalEmployers: backendUsers.filter(isEmployerUser).length,
        };
        setAnalytics(nextAnalytics);
        setUsers(backendUsers);
        setJobs(mergedJobs);
        setCourses(mergedCourses);
        setApplications(backendEnrichedApplications);
        if (backendPartnersData.success && Array.isArray(backendPartnersData.data)) {
          setPartners(backendPartnersData.data);
          localStorage.setItem('promatchai_partner_organizations', JSON.stringify(backendPartnersData.data));
        }
        if (isPlatformAdmin) {
          let nextVerifications = (
            backendVerificationsData.success ? backendVerificationsData.data || [] : localVerificationRequests
          ) as RefugeeVerificationRequest[];

          if (!backendVerificationsData.success || nextVerifications.length === 0) {
            const { data: directVerificationRows, error: directVerificationError } = await supabase
              .from('refugee_verifications')
              .select('*')
              .order('created_at', { ascending: false });

            if (!directVerificationError && Array.isArray(directVerificationRows)) {
              nextVerifications = mergeByMatcher(
                localVerificationRequests,
                directVerificationRows as RefugeeVerificationRequest[],
                (left, right) =>
                  String(left.user_id) === String(right.user_id) &&
                  String(left.refugee_id_number) === String(right.refugee_id_number),
              );
            }
          }

          setVerificationRequests(nextVerifications);
          localStorage.setItem('promatchai_refugee_verifications', JSON.stringify(nextVerifications));
          nextVerifications
            .filter((request) => request.status === 'submitted')
            .forEach((request) => {
              const requester = backendUsers.find((user) => String(user.id) === String(request.user_id));
              addAdminVerificationSubmittedNotification(currentUser?.id, {
                requestId: request.id,
                userName: requester?.name,
                refugeeIdNumber: request.refugee_id_number,
              });
            });
        }
        
        // Update localStorage with backend data
        localStorage.setItem('promatchai_users', JSON.stringify(backendUsers));
        localStorage.setItem('promatchai_jobs', JSON.stringify(mergedJobs));
        localStorage.setItem('promatchai_courses', JSON.stringify(mergedCourses));
        localStorage.setItem('promatchai_applications', JSON.stringify(mergedApplicationsRaw));
      } catch (backendError) {
        if (isPlatformAdmin) {
          const [
            { data: profileRows, error: profilesError },
            { data: employerRows, error: employersError },
            { data: verificationRows, error: verificationsError },
          ] = await Promise.all([
            supabase
              .from('profiles')
              .select('*')
              .order('created_at', { ascending: false }),
            supabase
              .from('employers')
              .select('*'),
            supabase
              .from('refugee_verifications')
              .select('*')
              .order('created_at', { ascending: false }),
          ]);

          if (profilesError) throw profilesError;

          const directUsers = reconcileCurrentAdminUser(
            mergeEmployerOrganizations(
              (profileRows || []).map(adminUserFromProfileRow),
              employersError || !Array.isArray(employerRows) ? [] : employerRows as EmployerOrganizationRow[],
            ),
            currentUser,
          );
          setUsers(directUsers);
          if (!verificationsError && Array.isArray(verificationRows)) {
            const directVerifications = verificationRows as RefugeeVerificationRequest[];
            setVerificationRequests(directVerifications);
            localStorage.setItem('promatchai_refugee_verifications', JSON.stringify(directVerifications));
          }
          setAnalytics((current) => ({
            totalRefugees: directUsers.filter(isRefugeeUser).length,
            totalEmployers: directUsers.filter(isEmployerUser).length,
            totalJobs: current?.totalJobs ?? jobsData.length,
            activeJobs: current?.activeJobs ?? jobsData.filter((j) => j.status === 'active').length,
            totalCourses: current?.totalCourses ?? coursesData.length,
            totalApplications: current?.totalApplications ?? rawApplications.length,
            successfulMatches: current?.successfulMatches ?? rawApplications.filter((a) => a.status === 'accepted').length,
          }));
          localStorage.setItem('promatchai_users', JSON.stringify(directUsers));
        } else {
          console.log('Backend unavailable, using localStorage only');
        }
      }
    } catch (error) {
      console.error('Error fetching data:', error);
      setLoading(false);
    }
  };

  const handleAddPartner = async (event: FormEvent) => {
    event.preventDefault();
    if (!partnerForm.name.trim() || !partnerForm.subtitle.trim()) {
      toast.error('Partner name and subtitle are required.', 'Missing Partner Details');
      return;
    }

    setSavingPartner(true);
    const optimisticPartner: PartnerOrganization = {
      ...partnerForm,
      id: `partner-${Date.now()}`,
      name: partnerForm.name.trim(),
      subtitle: partnerForm.subtitle.trim(),
      description: partnerForm.description.trim(),
      website: partnerForm.website.trim() || '#',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    try {
      const response = await apiFetch('/partners', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(optimisticPartner),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || 'Could not create partner organization.');

      const nextPartners = [...partners, result.data as PartnerOrganization];
      setPartners(nextPartners);
      localStorage.setItem('promatchai_partner_organizations', JSON.stringify(nextPartners));
      setPartnerForm(emptyPartnerForm);
      toast.success('Partner organization added to onboarding.', 'Partner Added');
    } catch (error) {
      const nextPartners = [...partners, optimisticPartner];
      setPartners(nextPartners);
      localStorage.setItem('promatchai_partner_organizations', JSON.stringify(nextPartners));
      setPartnerForm(emptyPartnerForm);
      toast.warning(
        'Backend is unavailable, so the partner was saved locally for this browser.',
        'Saved Locally',
      );
    } finally {
      setSavingPartner(false);
    }
  };

  const handleDeletePartner = async (partner: PartnerOrganization) => {
    const previousPartners = partners;
    const nextPartners = partners.filter((item) => String(item.id) !== String(partner.id));
    setPartners(nextPartners);
    localStorage.setItem('promatchai_partner_organizations', JSON.stringify(nextPartners));

    try {
      const response = await apiFetch(`/partners/${partner.id}`, { method: 'DELETE' });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || 'Could not delete partner organization.');
      toast.success('Partner organization removed from onboarding.', 'Partner Removed');
    } catch (error) {
      setPartners(previousPartners);
      localStorage.setItem('promatchai_partner_organizations', JSON.stringify(previousPartners));
      toast.error(error instanceof Error ? error.message : 'Could not delete partner organization.', 'Delete Failed');
    }
  };

  const shortlistStorageKey = 'promatchai_shortlists';

  const loadShortlist = async (opportunityId: string) => {
    try {
      const storedShortlists = localStorage.getItem(shortlistStorageKey);
      const localShortlists: ShortlistRecord[] = storedShortlists ? JSON.parse(storedShortlists) : [];
      setShortlistRecords(localShortlists);
      const localMatches = localShortlists.filter((record) => record.opportunityId === opportunityId);
      setShortlistedCandidateIds(localMatches.map((record) => record.candidateId));

      try {
        const response = await apiFetch(`/shortlists/opportunity/${opportunityId}`);
        if (!response.ok) return;
        const result = await response.json();
        if (result.success && Array.isArray(result.data)) {
          const backendShortlists = result.data as ShortlistRecord[];
          const mergedForOpportunity = backendShortlists.map((backendRecord) => {
            const localRecord = localMatches.find((record) => String(record.id) === String(backendRecord.id));
            if (!localRecord) return backendRecord;

            const localTime = new Date(localRecord.updatedAt || localRecord.invitedAt || localRecord.createdAt || 0).getTime();
            const backendTime = new Date(backendRecord.updatedAt || backendRecord.invitedAt || backendRecord.createdAt || 0).getTime();
            return localTime > backendTime ? { ...backendRecord, ...localRecord } : { ...localRecord, ...backendRecord };
          });
          const localOnlyRecords = localMatches.filter((localRecord) =>
            !backendShortlists.some((backendRecord) => String(backendRecord.id) === String(localRecord.id)),
          );
          const mergedOpportunityRecords = [...mergedForOpportunity, ...localOnlyRecords];
          setShortlistedCandidateIds(mergedOpportunityRecords.map((record) => record.candidateId));
          const merged = [
            ...localShortlists.filter((record) => record.opportunityId !== opportunityId),
            ...mergedOpportunityRecords,
          ];
          localStorage.setItem(shortlistStorageKey, JSON.stringify(merged));
          setShortlistRecords(merged);
        }
      } catch (error) {
        console.log('Shortlist service unavailable, using local shortlist data');
      }
    } catch (error) {
      console.error('Error loading shortlist:', error);
    }
  };

  const fetchRecommendedCandidates = async (opportunityId: string) => {
    const selectedJob = jobs.find((job) => String(job.id) === String(opportunityId));
    if (!selectedJob) return;

    setSelectedRecommendationJobId(String(opportunityId));

    try {
      const response = await apiFetch(`/recommendations/candidates/${opportunityId}?topK=5`);

      if (!response.ok) throw new Error('Recommendation endpoint unavailable');
      const result = await response.json();
      if (result.success && Array.isArray(result.data)) {
        const filteredRecommendations = (result.data as CandidateRecommendation[])
          .map((recommendation) => {
            const canonicalCandidate = users.find((user) =>
              String(user.id) === String(recommendation.candidate.id) ||
              (
                user.email &&
                recommendation.candidate.email &&
                user.email.toLowerCase() === recommendation.candidate.email.toLowerCase()
              )
            );

            return {
              ...recommendation,
              candidate: canonicalCandidate || normalizeAdminUser(recommendation.candidate),
            };
          })
          .filter((recommendation) => isRefugeeUser(recommendation.candidate));
        setRecommendedCandidates(filteredRecommendations);
        return;
      }
    } catch (error) {
      console.log('Recommendation endpoint unavailable, using local scoring fallback');
    }

    const localRecommendations = recommendCandidatesForOpportunity(selectedJob, users.filter(isRefugeeUser), undefined, 5);
    setRecommendedCandidates(
      localRecommendations.map((recommendation) => ({
        candidate: recommendation.item,
        score: recommendation.score,
        breakdown: recommendation.breakdown,
      })),
    );
  };

  const toggleShortlistCandidate = async (candidateRecommendation: CandidateRecommendation) => {
    const candidate = candidateRecommendation.candidate;
    const opportunityId = selectedRecommendationJobId;
    const selectedJob = jobs.find((job) => String(job.id) === String(opportunityId));
    if (!candidate || !selectedJob) return;

    try {
      const storedShortlists = localStorage.getItem(shortlistStorageKey);
      const shortlists: ShortlistRecord[] = storedShortlists ? JSON.parse(storedShortlists) : [];
      const existingRecord = shortlists.find((record) =>
        record.opportunityId === opportunityId && record.candidateId === candidate.id,
      );

      if (existingRecord) {
        const updatedShortlists = shortlists.filter((record) => record.id !== existingRecord.id);
        localStorage.setItem(shortlistStorageKey, JSON.stringify(updatedShortlists));
        setShortlistRecords(updatedShortlists);
        setShortlistedCandidateIds(updatedShortlists.filter((record) => record.opportunityId === opportunityId).map((record) => record.candidateId));

        try {
          await apiFetch(`/shortlists/${existingRecord.id}`, {
            method: 'DELETE',
          });
        } catch (error) {
          console.log('Shortlist delete sync unavailable, removed locally only');
        }
      } else {
        const shortlistRecord: ShortlistRecord = {
          id: `shortlist-${Date.now()}-${candidate.id}`,
          opportunityId,
          opportunityTitle: selectedJob.title,
          companyName: selectedJob.company,
          employerId: selectedJob.employerId || currentUser?.id,
          candidateId: candidate.id,
          candidateName: candidate.name,
          candidateEmail: candidate.email,
          createdAt: new Date().toISOString(),
        };
        const updatedShortlists = [...shortlists, shortlistRecord];
        localStorage.setItem(shortlistStorageKey, JSON.stringify(updatedShortlists));
        setShortlistRecords(updatedShortlists);
        setShortlistedCandidateIds(updatedShortlists.filter((record) => record.opportunityId === opportunityId).map((record) => record.candidateId));
        addShortlistNotification(candidate.id, selectedJob.title, selectedJob.company);

        const storedApplications = localStorage.getItem('promatchai_applications');
        const localApplications: AdminApplication[] = storedApplications ? JSON.parse(storedApplications) : [];
        const matchingApplication = localApplications.find((application) =>
          String(application.userId) === String(candidate.id) &&
          String(application.jobId) === String(opportunityId),
        );
        if (matchingApplication && matchingApplication.status === 'submitted') {
          const updatedApplications = localApplications.map((application) =>
            application.id === matchingApplication.id
              ? { ...application, status: 'shortlisted' as const, updatedAt: new Date().toISOString() }
              : application,
          );
          localStorage.setItem('promatchai_applications', JSON.stringify(updatedApplications));
          setApplications(updatedApplications);
          syncCandidateApplicationRecords(updatedApplications.filter((application) => application.id === matchingApplication.id));
          addApplicationStatusNotification(
            candidate.id,
            'shortlisted',
            selectedJob.title,
            selectedJob.company,
          );
        }

        try {
          await apiFetch(`/shortlists`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(shortlistRecord),
          });
        } catch (error) {
          console.log('Shortlist save sync unavailable, saved locally only');
        }
      }
    } catch (error) {
      console.error('Error updating shortlist:', error);
    }
  };

  const removeShortlistRecord = async (record: ShortlistRecord) => {
    try {
      const storedShortlists = localStorage.getItem(shortlistStorageKey);
      const shortlists: ShortlistRecord[] = storedShortlists ? JSON.parse(storedShortlists) : [];
      const updatedShortlists = shortlists.filter((entry) => entry.id !== record.id);
      localStorage.setItem(shortlistStorageKey, JSON.stringify(updatedShortlists));
      setShortlistRecords(updatedShortlists);

      if (String(record.opportunityId) === String(selectedRecommendationJobId)) {
        setShortlistedCandidateIds(
          updatedShortlists
            .filter((entry) => entry.opportunityId === record.opportunityId)
            .map((entry) => entry.candidateId),
        );
      }

      try {
        await apiFetch(`/shortlists/${record.id}`, {
          method: 'DELETE',
        });
      } catch (error) {
        console.log('Shortlist removal sync unavailable, removed locally only');
      }
    } catch (error) {
      console.error('Error removing shortlist record:', error);
    }
  };

  const filteredShortlistRecords = shortlistRecords
    .filter((record) => {
      const candidate = users.find((user) => String(user.id) === String(record.candidateId));
      const opportunity = jobs.find((job) => String(job.id) === String(record.opportunityId));
      const searchTarget = [
        record.candidateName,
        candidate?.name,
        record.opportunityTitle,
        opportunity?.title,
        record.companyName,
        opportunity?.company,
        candidate?.location,
        ...(candidate?.skills || []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      const matchesSearch =
        shortlistSearchTerm.trim().length === 0 ||
        searchTarget.includes(shortlistSearchTerm.trim().toLowerCase());

      const matchesOpportunity =
        shortlistOpportunityFilter === 'all' ||
        String(record.opportunityId) === String(shortlistOpportunityFilter);

      return matchesSearch && matchesOpportunity;
    })
    .slice()
    .sort((left, right) => {
      const leftTime = new Date(left.createdAt || 0).getTime();
      const rightTime = new Date(right.createdAt || 0).getTime();
      return shortlistSortOrder === 'newest' ? rightTime - leftTime : leftTime - rightTime;
    });

  const exportShortlistsCsv = () => {
    const rows = [
      ['Candidate', 'Opportunity', 'Company', 'Location', 'Skills', 'Saved On'],
      ...filteredShortlistRecords.map((record) => {
        const candidate = users.find((user) => String(user.id) === String(record.candidateId));
        const opportunity = jobs.find((job) => String(job.id) === String(record.opportunityId));

        return [
          record.candidateName || candidate?.name || 'Candidate',
          record.opportunityTitle || opportunity?.title || 'Opportunity',
          record.companyName || opportunity?.company || 'Company',
          candidate?.location || 'Location not specified',
          (candidate?.skills || []).join(' | '),
          record.createdAt ? new Date(record.createdAt).toLocaleDateString() : '',
        ];
      }),
    ];

    const csvContent = rows
      .map((row) =>
        row
          .map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`)
          .join(','),
      )
      .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `shortlisted-candidates-${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  };

  const contactCandidate = (record: ShortlistRecord, candidate?: AdminUser, opportunity?: AdminJob) => {
    const recipientEmail = candidate?.email || record.candidateEmail;
    const candidateName = record.candidateName || candidate?.name || 'candidate';
    const opportunityTitle = record.opportunityTitle || opportunity?.title || 'your application';
    const companyName = record.companyName || opportunity?.company || 'our team';

    if (!recipientEmail) {
      toast.warning(`No email is available for ${candidateName}. Add an email to the refugee profile to contact this candidate from the shortlist.`, 'Missing Email');
      return;
    }

    const subject = encodeURIComponent(`Regarding ${opportunityTitle} at ${companyName}`);
    const body = encodeURIComponent(
      `Hello ${candidateName},\n\nWe shortlisted your profile for ${opportunityTitle} at ${companyName} and would like to connect with you.\n\nBest regards,\n${companyName}`,
    );

    window.location.href = `mailto:${recipientEmail}?subject=${subject}&body=${body}`;
  };

  const openInviteDialog = (record: ShortlistRecord, candidate?: AdminUser, opportunity?: AdminJob) => {
    setInviteDialogRecord(record);
    setInviteDialogCandidate(candidate);
    setInviteDialogOpportunity(opportunity);
    setInviteDialogNote(
      record.invitationNote ||
        `We would like to invite you to an interview for ${record.opportunityTitle || opportunity?.title || 'this opportunity'}.`,
    );
    setInviteDialogReason(
      record.interviewReason ||
        `Your profile and application show strong alignment with ${record.opportunityTitle || opportunity?.title || 'this opportunity'}, especially your relevant skills and motivation.`,
    );
    setInviteDialogProposedAt(record.interviewProposedAt || '');
    setInviteDialogMode(record.interviewMode || 'video');
    setInviteDialogLocation(record.interviewLocation || '');
    setInviteDialogOpen(true);
  };

  const inviteShortlistedCandidate = async () => {
    const record = inviteDialogRecord;
    const candidate = inviteDialogCandidate;
    const opportunity = inviteDialogOpportunity;
    const invitationNote = inviteDialogNote.trim();
    const interviewReason = inviteDialogReason.trim();
    const interviewProposedAt = inviteDialogProposedAt;
    const interviewMode = inviteDialogMode;
    const interviewLocation = inviteDialogLocation.trim();

    if (!record || !invitationNote || !interviewReason || !interviewProposedAt || !interviewLocation) {
      return;
    }

    try {
      const storedShortlists = localStorage.getItem(shortlistStorageKey);
      const shortlists: ShortlistRecord[] = storedShortlists ? JSON.parse(storedShortlists) : [];
      const updatedShortlists = shortlists.map((entry) =>
        entry.id === record.id
          ? {
              ...entry,
              invitationNote,
              invitationStatus: 'interview_scheduled',
              interviewReason,
              interviewProposedAt,
              interviewMode,
              interviewLocation,
              interviewAgreementStatus: 'pending',
              invitedAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            }
          : entry,
      );

      localStorage.setItem(shortlistStorageKey, JSON.stringify(updatedShortlists));
      setShortlistRecords(updatedShortlists);

      const storedApplications = localStorage.getItem('promatchai_applications');
      const localApplications: AdminApplication[] = storedApplications ? JSON.parse(storedApplications) : [];
      const matchingApplication = localApplications.find((application) =>
        String(application.userId) === String(record.candidateId) &&
        String(application.jobId) === String(record.opportunityId),
      );

      if (matchingApplication) {
        const updatedApplications: AdminApplication[] = localApplications.map((application) =>
          application.id === matchingApplication.id
            ? {
                ...application,
                status: 'interview_scheduled',
                interviewNote: invitationNote,
                interviewReason,
                interviewProposedAt,
                interviewMode,
                interviewLocation,
                interviewAgreementStatus: 'pending',
                updatedAt: new Date().toISOString(),
              }
            : application,
        );
        localStorage.setItem('promatchai_applications', JSON.stringify(updatedApplications));
        setApplications(updatedApplications);
        syncCandidateApplicationRecords(updatedApplications.filter((application) => application.id === matchingApplication.id));

        try {
          await apiFetch(`/applications/${matchingApplication.id}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',            },
            body: JSON.stringify({
              status: 'interview_scheduled',
              interviewNote: invitationNote,
              interviewReason,
              interviewProposedAt,
              interviewMode,
              interviewLocation,
              interviewAgreementStatus: 'pending',
            }),
          });
        } catch (error) {
          console.log('Application interview status sync unavailable, updated locally only');
        }

        addApplicationStatusNotification(
          matchingApplication.userId,
          'interview_scheduled',
          matchingApplication.jobTitle,
          matchingApplication.company,
        );
      }

      try {
        await apiFetch(`/shortlists/${record.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',          },
          body: JSON.stringify({
            invitationNote,
            invitationStatus: 'interview_scheduled',
            interviewReason,
            interviewProposedAt,
            interviewMode,
            interviewLocation,
            interviewAgreementStatus: 'pending',
            invitedAt: new Date().toISOString(),
          }),
        });
      } catch (error) {
        console.log('Shortlist invitation sync unavailable, updated locally only');
      }

      setInviteDialogOpen(false);
      setInviteDialogRecord(null);
      setInviteDialogCandidate(null);
      setInviteDialogOpportunity(null);
      setInviteDialogNote('');
      setInviteDialogReason('');
      setInviteDialogProposedAt('');
      setInviteDialogMode('video');
      setInviteDialogLocation('');

      addInterviewInvitationNotification(record.candidateId, record.opportunityTitle, record.companyName, {
        proposedAt: interviewProposedAt,
        mode: interviewMode,
        location: interviewLocation,
        reason: interviewReason,
      });

      toast.success(
        matchingApplication
          ? 'Interview invitation saved and the application was updated to interview scheduled.'
          : 'Interview invitation saved to the shortlist record. No matching application was found to update.',
        'Invitation Saved',
      );
    } catch (error) {
      console.error('Error inviting shortlisted candidate:', error);
      toast.error('Failed to save the interview invitation. Please try again.', 'Invitation Failed');
    }
  };

  const syncInterviewDecision = async (
    record: ShortlistRecord,
    updates: Partial<ShortlistRecord & AdminApplication>,
    candidate?: AdminUser,
    opportunity?: AdminJob,
  ) => {
    const updatedAt = new Date().toISOString();
    const storedShortlists = localStorage.getItem(shortlistStorageKey);
    const shortlists: ShortlistRecord[] = storedShortlists ? JSON.parse(storedShortlists) : [];
    const updatedShortlists = shortlists.map((entry) =>
      entry.id === record.id ? { ...entry, ...updates, updatedAt } : entry,
    );
    localStorage.setItem(shortlistStorageKey, JSON.stringify(updatedShortlists));
    setShortlistRecords(updatedShortlists);

    const storedApplications = localStorage.getItem('promatchai_applications');
    const localApplications: AdminApplication[] = storedApplications ? JSON.parse(storedApplications) : [];
    const matchingApplication = localApplications.find((application) =>
      String(application.userId) === String(record.candidateId) &&
      String(application.jobId) === String(record.opportunityId),
    );

    if (matchingApplication) {
      const updatedApplications = localApplications.map((application) =>
        application.id === matchingApplication.id
          ? { ...application, ...updates, updatedAt }
          : application,
      );
      localStorage.setItem('promatchai_applications', JSON.stringify(updatedApplications));
      setApplications(updatedApplications);
      syncCandidateApplicationRecords(updatedApplications.filter((application) => application.id === matchingApplication.id));
    }

    const candidateId = record.candidateId;
    const candidateEmail = candidate?.email || record.candidateEmail;
    const title = record.opportunityTitle || opportunity?.title || 'the interview';
    const company = record.companyName || opportunity?.company || 'the employer';

    if (updates.interviewAgreementStatus === 'accepted') {
      addNotification(candidateId, {
        type: 'interview',
        title: 'Interview confirmed',
        description: `${company} confirmed the interview schedule for ${title}.`,
        dedupeKey: `interview-confirmed-${candidateId}-${record.opportunityId}`,
      });
      queueEmailNotification(
        candidateEmail,
        `Interview confirmed: ${title}`,
        `${company} confirmed your interview schedule for ${title}.`,
      );
    } else if (updates.interviewAgreementStatus === 'pending') {
      addNotification(candidateId, {
        type: 'interview',
        title: 'Interview schedule needs review',
        description: `${company} could not accept your requested time for ${title}. Please review the interview proposal.`,
        dedupeKey: `interview-review-${candidateId}-${record.opportunityId}`,
      });
      queueEmailNotification(
        candidateEmail,
        `Interview schedule update: ${title}`,
        `${company} could not accept your requested time for ${title}. Please review the proposal in your profile.`,
      );
    }

    try {
      await apiFetch(`/shortlists/${record.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...updates, updatedAt }),
      });
      if (matchingApplication) {
        await apiFetch(`/applications/${matchingApplication.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...updates, updatedAt }),
        });
      }
    } catch (error) {
      console.log('Interview decision sync unavailable, updated locally only');
    }

    window.dispatchEvent(new CustomEvent('promatchai-interviews-updated'));
  };

  const acceptCandidateRequestedSchedule = async (record: ShortlistRecord, candidate?: AdminUser, opportunity?: AdminJob) => {
    if (!record.interviewRequestedAt) return;
    await syncInterviewDecision(
      record,
      {
        interviewProposedAt: record.interviewRequestedAt,
        interviewRequestedAt: undefined,
        interviewChangeMessage: undefined,
        interviewAgreementStatus: 'accepted',
      },
      candidate,
      opportunity,
    );
    toast.success('Candidate requested schedule accepted.', 'Interview Confirmed');
  };

  const rejectCandidateRequestedSchedule = async (record: ShortlistRecord, candidate?: AdminUser, opportunity?: AdminJob) => {
    await syncInterviewDecision(
      record,
      {
        interviewRequestedAt: undefined,
        interviewChangeMessage: undefined,
        interviewAgreementStatus: 'pending',
      },
      candidate,
      opportunity,
    );
    toast.info('Change request rejected. The candidate can review the current proposal.', 'Schedule Update');
  };

  const openConfirmationDialog = (
    title: string,
    description: string,
    action: () => Promise<void> | void,
  ) => {
    setConfirmDialogTitle(title);
    setConfirmDialogDescription(description);
    setConfirmDialogAction(() => action);
    setConfirmDialogOpen(true);
  };

  const verifyDeletionInBackend = async (
    type: 'job' | 'course' | 'application',
    id: string,
    existingItem?: AdminJob | AdminCourse | AdminApplication,
  ) => {
    try {
      const response = await apiFetch(`/${resourcePathByType[type]}`);

      if (!response.ok) {
        return false;
      }

      const result = await response.json();
      const items = Array.isArray(result.data) ? result.data : [];

      const stillExists = items.some((item: AdminJob | AdminCourse | AdminApplication) => {
        if (String(item.id) === String(id)) {
          return true;
        }

        if (!existingItem) {
          return false;
        }

        if (type === 'job') {
          return sameJobSignature(item as AdminJob, existingItem as AdminJob);
        }

        if (type === 'course') {
          return sameCourseSignature(item as AdminCourse, existingItem as AdminCourse);
        }

        return sameApplicationSignature(item as AdminApplication, existingItem as AdminApplication);
      });

      return !stillExists;
    } catch (error) {
      return false;
    }
  };

  const cleanupMatchingBackendDuplicates = async (
    type: 'job' | 'course' | 'application',
    id: string,
    existingItem?: AdminJob | AdminCourse | AdminApplication,
  ) => {
    if (!existingItem) {
      return;
    }

    try {
      const response = await apiFetch(`/${resourcePathByType[type]}`);

      if (!response.ok) {
        return;
      }

      const result = await response.json();
      const backendItems = Array.isArray(result.data) ? result.data : [];

      const duplicateItems = backendItems.filter((item: AdminJob | AdminCourse | AdminApplication) => {
        if (String(item.id) === String(id)) {
          return false;
        }

        if (type === 'job') {
          return sameJobSignature(item as AdminJob, existingItem as AdminJob);
        }

        if (type === 'course') {
          return sameCourseSignature(item as AdminCourse, existingItem as AdminCourse);
        }

        return sameApplicationSignature(item as AdminApplication, existingItem as AdminApplication);
      });

      await Promise.all(
        duplicateItems.map((item: AdminJob | AdminCourse | AdminApplication) =>
          apiFetch(`/${resourcePathByType[type]}/${item.id}`, {
            method: 'DELETE',
          }).catch(() => null),
        ),
      );
    } catch (error) {
      console.log(`${type} duplicate cleanup skipped`);
    }
  };

  const handleDelete = async (type: string, id: string) => {
    try {
      const storageKey = `promatchai_${type}s`;
      const storedItems = localStorage.getItem(storageKey);
      const previousItems = storedItems ? JSON.parse(storedItems) : null;
      const existingItem = previousItems?.find((item: { id: string }) => item.id === id);

      if (type === 'job' && existingItem) {
        markJobDeleted(existingItem as AdminJob);
      }

      if (storedItems) {
        const items: Array<{ id: string }> = JSON.parse(storedItems);
        const filteredItems = items.filter((item) => item.id !== id);
        localStorage.setItem(storageKey, JSON.stringify(filteredItems));
      }

      if (type === 'job') {
        setJobs((items) => items.filter((item) => String(item.id) !== String(id)));
      } else if (type === 'course') {
        setCourses((items) => items.filter((item) => String(item.id) !== String(id)));
      } else if (type === 'application') {
        setApplications((items) => items.filter((item) => String(item.id) !== String(id)));
      } else if (type === 'user') {
        setUsers((items) => items.filter((item) => String(item.id) !== String(id)));
      }

      if (type === 'application') {
        const storedUsers = localStorage.getItem('promatchai_users');
        if (storedUsers) {
          const users: AdminUser[] = JSON.parse(storedUsers);
          const updatedUsers = users.map((user) => ({
            ...user,
            applications: ((user as AdminUser & { applications?: AdminApplication[] }).applications || []).filter(
              (application) => application.id !== id,
            ),
          }));
          localStorage.setItem('promatchai_users', JSON.stringify(updatedUsers));
        }
      }
      
      try {
        const response = await apiFetch(`/${type}s/${id}`, {
          method: 'DELETE',
        });

        if (!response.ok && response.status !== 404) {
          throw new Error(`Backend delete failed with status ${response.status}`);
        }

        // Older sample data may exist multiple times with different ids.
        // Clean up matching duplicates without failing the main delete flow.
        if (existingItem && (type === 'job' || type === 'course' || type === 'application')) {
          if (type === 'job') {
            unmarkJobDeleted(existingItem as AdminJob);
          }
          await cleanupMatchingBackendDuplicates(type as 'job' | 'course' | 'application', id, existingItem);
        }
      } catch (backendError) {
        const deletionConfirmed =
          existingItem && (type === 'job' || type === 'course' || type === 'application')
            ? await verifyDeletionInBackend(type as 'job' | 'course' | 'application', id, existingItem)
            : false;

        if (deletionConfirmed) {
          if (type === 'job' && existingItem) {
            unmarkJobDeleted(existingItem as AdminJob);
          }
          await fetchData();
          toast.success(
            type === 'job'
              ? 'Job deleted permanently.'
              : type === 'course'
              ? 'Course deleted permanently.'
              : 'Application deleted permanently.',
            'Delete Complete',
          );
          return;
        }

        if (type !== 'job' && previousItems) {
          localStorage.setItem(storageKey, JSON.stringify(previousItems));
        }
        if (type === 'application') {
          const storedUsers = localStorage.getItem('promatchai_users');
          if (storedUsers && previousItems) {
            const users: AdminUser[] = JSON.parse(storedUsers);
            const restoredApplications = previousItems as AdminApplication[];
            const restoredApplication = restoredApplications.find((application) => application.id === id);
            if (restoredApplication) {
              const updatedUsers = users.map((user) =>
                String(user.id) === String(restoredApplication.userId)
                  ? {
                      ...user,
                      applications: [
                        ...((user as AdminUser & { applications?: AdminApplication[] }).applications || []),
                        restoredApplication,
                      ],
                    }
                  : user,
              );
              localStorage.setItem('promatchai_users', JSON.stringify(updatedUsers));
            }
          }
        }
        console.log('Backend unavailable or delete failed');
        toast.warning(
          type === 'job'
            ? 'The job could not be deleted from the server, so it was only hidden locally.'
            : type === 'course'
            ? 'The course could not be deleted from the backend, so the local change was rolled back.'
            : `The ${type} could not be deleted from the backend, so the local change was rolled back.`,
          'Delete Not Synced',
        );
        await fetchData();
        return;
      }
      
      await fetchData();
      if (type === 'job') {
        toast.success('Job deleted permanently.', 'Delete Complete');
      } else if (type === 'course') {
        toast.success('Course deleted permanently.', 'Delete Complete');
      } else if (type === 'application') {
        toast.success('Application deleted permanently.', 'Delete Complete');
      }
    } catch (error) {
      console.error(`Error deleting ${type}:`, error);
      toast.error(`Failed to delete this ${type}. Please try again.`, 'Delete Failed');
    }
  };

  const handleApplicationDecision = async (application: AdminApplication, status: 'accepted' | 'rejected') => {
    try {
      const updatedApplication = { ...application, status, updatedAt: new Date().toISOString() };
      await handleSave('application', updatedApplication);
      syncCandidateApplicationRecords([updatedApplication]);
      addApplicationStatusNotification(
        application.userId,
        status,
        application.jobTitle || 'your opportunity',
        application.company || 'the employer',
      );
      toast.success(
        status === 'accepted'
          ? 'Application marked as accepted.'
          : 'Application marked as rejected.',
        status === 'accepted' ? 'Application Accepted' : 'Application Rejected',
      );
    } catch (error) {
      console.error(`Error updating application to ${status}:`, error);
      toast.error('Failed to update application status. Please try again.', 'Application Update Failed');
    }
  };

  const getVerificationUser = (request: RefugeeVerificationRequest) =>
    users.find((user) => String(user.id) === String(request.user_id));

  const getVerificationStatusClass = (status: VerificationStatus) => {
    switch (status) {
      case 'approved':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'rejected':
        return 'bg-rose-50 text-rose-700 border-rose-200';
      case 'under_review':
        return 'bg-blue-50 text-blue-700 border-blue-200';
      case 'additional_info_required':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      default:
        return 'bg-slate-50 text-slate-700 border-slate-200';
    }
  };

  const openVerificationDetails = (request: RefugeeVerificationRequest) => {
    setSelectedVerification(request);
    setVerificationAdminNote(request.admin_note || request.data?.history?.[0]?.note || '');
    setVerificationRequestedDocuments(request.data?.requestedDocuments || '');
  };

  const syncLocalVerification = (updatedRequest: RefugeeVerificationRequest) => {
    setVerificationRequests((requests) => {
      const nextRequests = requests.map((request) =>
        request.id === updatedRequest.id ? { ...request, ...updatedRequest } : request,
      );
      localStorage.setItem('promatchai_refugee_verifications', JSON.stringify(nextRequests));
      return nextRequests;
    });
    setSelectedVerification((current) =>
      current?.id === updatedRequest.id ? { ...current, ...updatedRequest } : current,
    );
  };

  const buildUpdatedVerificationRequest = (
    request: RefugeeVerificationRequest,
    status: VerificationStatus,
    note: string,
    requestedDocuments: string,
  ): RefugeeVerificationRequest => {
    const now = new Date().toISOString();
    const history = Array.isArray(request.data?.history) ? request.data.history : [];

    return {
      ...request,
      status,
      admin_note: note || null,
      reviewed_by: currentUser?.id || request.reviewed_by || null,
      reviewed_at: now,
      updated_at: now,
      data: {
        ...(request.data || {}),
        adminNote: note || null,
        requestedDocuments: requestedDocuments || request.data?.requestedDocuments || null,
        history: [
          {
            status,
            note: note || '',
            requestedDocuments: requestedDocuments || '',
            at: now,
            actorId: currentUser?.id,
          },
          ...history,
        ],
      },
    };
  };

  const saveVerificationStatusUpdate = async (
    request: RefugeeVerificationRequest,
    status: VerificationStatus,
    note: string,
    requestedDocuments: string,
  ) => {
    const localUpdate = buildUpdatedVerificationRequest(request, status, note, requestedDocuments);

    const response = await apiFetch(`/refugee-verifications/${request.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status,
        adminNote: note,
        requestedDocuments,
      }),
    }).catch(() => null);

    const result = response ? await response.json().catch(() => null) : null;
    if (response?.ok && result?.success && result?.data) {
      return result.data as RefugeeVerificationRequest;
    }

    if (!request.data?.localOnly) {
      const { data, error } = await supabase
        .from('refugee_verifications')
        .update({
          status,
          admin_note: note || null,
          reviewed_by: currentUser?.id || null,
          reviewed_at: localUpdate.reviewed_at,
          data: localUpdate.data,
        })
        .eq('id', request.id)
        .select('*')
        .single();

      if (!error && data) {
        return data as RefugeeVerificationRequest;
      }

      if (!isMissingVerificationTableError(error) && !isMissingVerificationTableError(result?.error)) {
        throw new Error(result?.error || error?.message || 'Verification update failed');
      }
    }

    return {
      ...localUpdate,
      data: {
        ...(localUpdate.data || {}),
        localOnly: true,
        syncWarning: 'Database migration pending: public.refugee_verifications table is missing.',
      },
    };
  };

  const syncVerificationAccessToSupabase = async (
    request: RefugeeVerificationRequest,
    status: VerificationStatus,
  ) => {
    try {
      const { data: profileRow } = await supabase
        .from('profiles')
        .select('data')
        .eq('id', request.user_id)
        .maybeSingle();

      await supabase
        .from('profiles')
        .update({
          data: {
            ...(profileRow?.data || {}),
            refugeeVerified: status === 'approved',
            refugeeVerificationStatus: status,
            refugeeVerificationId: request.id,
          },
        })
        .eq('id', request.user_id);

      if (status === 'approved') {
        const courseId = request.data?.courseId ? String(request.data.courseId) : '';
        if (courseId) {
          const { data: existingEnrollment } = await supabase
            .from('course_enrollments')
            .select('*')
            .eq('user_id', request.user_id)
            .eq('course_id', courseId)
            .maybeSingle();

          const enrollmentPayload = {
            id: existingEnrollment?.id || `enrollment-${courseId}-${Date.now()}`,
            user_id: request.user_id,
            course_id: courseId,
            status: 'active',
            access_type: 'free_refugee',
            progress: existingEnrollment?.progress || 0,
            enrolled_at: existingEnrollment?.enrolled_at || new Date().toISOString(),
            data: {
              ...(existingEnrollment?.data || {}),
              courseTitle: request.data?.courseTitle || existingEnrollment?.data?.courseTitle || null,
              verificationId: request.id,
              activatedBy: currentUser?.id || null,
              activatedAt: new Date().toISOString(),
            },
          };

          await supabase
            .from('course_enrollments')
            .upsert(enrollmentPayload, { onConflict: 'user_id,course_id' });
        }
      }
    } catch (error) {
      console.warn('Could not sync verification access directly to Supabase:', error);
    }
  };

  const updateVerificationStatus = async (
    request: RefugeeVerificationRequest,
    status: VerificationStatus,
    note = verificationAdminNote,
    requestedDocuments = verificationRequestedDocuments,
  ) => {
    try {
      const updatedRequest = await saveVerificationStatusUpdate(request, status, note, requestedDocuments);
      syncLocalVerification(updatedRequest);
      addVerificationStatusNotification(request.user_id, status, note);
      await syncVerificationAccessToSupabase(updatedRequest, status);

      if (status === 'approved') {
        const storedEnrollmentsKey = `promatchai_course_enrollments_${request.user_id}`;
        const storedEnrollments = localStorage.getItem(storedEnrollmentsKey);
        const requestedCourseId = request.data?.courseId ? String(request.data.courseId) : '';
        if (storedEnrollments) {
          const enrollments = JSON.parse(storedEnrollments).map((enrollment: any) =>
            (!requestedCourseId || String(enrollment.course_id) === requestedCourseId) && enrollment.status === 'pending_verification'
              ? { ...enrollment, status: 'active', access_type: 'free_refugee', verification_id: request.id }
              : enrollment,
          );
          const hasRequestedEnrollment = requestedCourseId
            ? enrollments.some((enrollment: any) => String(enrollment.course_id) === requestedCourseId)
            : true;
          const nextEnrollments = hasRequestedEnrollment || !requestedCourseId
            ? enrollments
            : [
                ...enrollments,
                {
                  id: `enrollment-${requestedCourseId}-${Date.now()}`,
                  course_id: requestedCourseId,
                  status: 'active',
                  access_type: 'free_refugee',
                  verification_id: request.id,
                },
              ];
          localStorage.setItem(storedEnrollmentsKey, JSON.stringify(nextEnrollments));
        } else if (requestedCourseId) {
          localStorage.setItem(storedEnrollmentsKey, JSON.stringify([{
            id: `enrollment-${requestedCourseId}-${Date.now()}`,
            course_id: requestedCourseId,
            status: 'active',
            access_type: 'free_refugee',
            verification_id: request.id,
          }]));
        }
        window.dispatchEvent(new CustomEvent('promatchai-enrollments-updated', {
          detail: { userId: request.user_id, courseId: requestedCourseId, status: 'active' },
        }));

        try {
          const storedUsers = localStorage.getItem('promatchai_users');
          if (storedUsers) {
            const nextUsers = JSON.parse(storedUsers).map((user: AdminUser & Record<string, any>) =>
              String(user.id) === String(request.user_id)
                ? {
                    ...user,
                    refugeeVerified: true,
                    refugeeVerificationStatus: 'approved',
                    refugeeVerificationId: request.id,
                  }
                : user,
            );
            localStorage.setItem('promatchai_users', JSON.stringify(nextUsers));
            setUsers(nextUsers.map(normalizeAdminUser));
          }
        } catch (error) {
          console.error('Could not update local refugee verification profile state:', error);
        }
      }

      toast.success(`Verification marked as ${verificationStatusLabels[status]}.`, 'Verification Updated');
      await fetchData();
    } catch (error) {
      console.error('Error updating verification:', error);
      toast.error(error instanceof Error ? error.message : 'Could not update verification request.', 'Verification Update Failed');
    }
  };

  const deleteVerificationRequest = async (request: RefugeeVerificationRequest) => {
    const previousRequests = verificationRequests;
    const nextRequests = verificationRequests.filter((entry) => entry.id !== request.id);
    setVerificationRequests(nextRequests);
    localStorage.setItem('promatchai_refugee_verifications', JSON.stringify(nextRequests));
    if (selectedVerification?.id === request.id) {
      setSelectedVerification(null);
    }

    try {
      const response = await apiFetch(`/refugee-verifications/${request.id}`, {
        method: 'DELETE',
      }).catch(() => null);

      if (response?.ok) {
        toast.success('Verification request deleted.', 'Deleted');
        return;
      }

      if (!request.data?.localOnly) {
        const { error } = await supabase
          .from('refugee_verifications')
          .delete()
          .eq('id', request.id);
        if (error && !isMissingVerificationTableError(error)) {
          throw error;
        }
      }

      toast.success('Verification request deleted.', 'Deleted');
    } catch (error) {
      setVerificationRequests(previousRequests);
      localStorage.setItem('promatchai_refugee_verifications', JSON.stringify(previousRequests));
      toast.error(error instanceof Error ? error.message : 'Could not delete verification request.', 'Delete Failed');
    }
  };

  const openUserProfileFromStorage = (userId: string) => {
    try {
      const storedUsers = localStorage.getItem('promatchai_users');
      if (storedUsers) {
        const allUsers: AdminUser[] = JSON.parse(storedUsers);
        const userProfile = allUsers.find((u) => u.id === userId);
        if (userProfile) {
          setViewingUserCV(userProfile);
        } else {
          toast.warning('User profile not found.', 'Profile Missing');
        }
      } else {
        toast.warning('No users found in storage.', 'Profile Missing');
      }
    } catch (error) {
      console.error('Error loading user profile:', error);
      toast.error('Failed to load user profile.', 'Profile Error');
    }
  };

  const handleSave = async (type: string, data: ItemFormData | AdminApplication) => {
    try {
      const storageKey = `promatchai_${type}s`;
      const storedItems = localStorage.getItem(storageKey);
      const items: EditableAdminItem[] | AdminApplication[] = storedItems ? JSON.parse(storedItems) : [];
      let payload: ItemFormData | AdminApplication | (EditableAdminItem & { createdAt?: string }) =
        type === 'course' ? stripVolatileCourseMedia(normalizeCourseDraft(data as CourseFormData)) : data;
      let syncedToBackend = false;
      
      if (editingItem) {
        // Update existing item in localStorage
        const itemIndex = items.findIndex((item) => item.id === editingItem.id);
        if (itemIndex !== -1) {
          items[itemIndex] = { ...items[itemIndex], ...payload };
          payload = items[itemIndex] as EditableAdminItem;
          localStorage.setItem(storageKey, JSON.stringify(items));
          if (type === 'job') {
            unmarkJobDeleted(items[itemIndex] as AdminJob);
          }
        }
      } else {
        // Add new item to localStorage
        const newItem = {
          ...payload,
          id: (payload as { id?: string }).id || `${type}-${Date.now()}`,
          ...((type === 'job' || type === 'course') && currentUser?.id
            ? {
                ...(type === 'job'
                  ? {
                      employerId: currentUser.id,
                      company: (currentUser as EmployerProfileDraft).organizationName || (payload as ItemFormData).company,
                    }
                  : {
                      creatorId: currentUser.id,
                      organizationName: (currentUser as EmployerProfileDraft).organizationName,
                    }),
                organizationName: (currentUser as EmployerProfileDraft).organizationName,
                organizationLogo: (currentUser as EmployerProfileDraft).organizationLogo,
                organizationDescription: (currentUser as EmployerProfileDraft).organizationDescription,
              }
            : {}),
          createdAt: new Date().toISOString(),
        };
        items.push(newItem);
        payload = newItem;
        localStorage.setItem(storageKey, JSON.stringify(items));
        if (type === 'job') {
          unmarkJobDeleted(newItem as AdminJob);
        }
      }
      
      // Try to sync with backend (optional)
      try {
        const method = editingItem ? 'PUT' : 'POST';
        const path = editingItem ? `/${type}s/${editingItem.id}` : `/${type}s`;
        
        const response = await apiFetch(path, {
          method,
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });

        if (!response.ok) {
          throw new Error(`Backend save failed with status ${response.status}`);
        }

        const result = await response.json();
        if (result?.success && result?.data) {
          const refreshedItems = items.map((item) =>
            item.id === result.data.id || item.id === (payload as { id?: string }).id
              ? { ...item, ...result.data }
              : item,
          );
          localStorage.setItem(storageKey, JSON.stringify(refreshedItems));
          if (type === 'course') {
            setCourses(refreshedItems as AdminCourse[]);
          }
          syncedToBackend = true;
        }
      } catch (backendError: any) {
        if (type === 'course') {
          try {
            const directCourse = await saveCourseDirectlyToSupabase(payload as CourseFormData & { id?: string; creatorId?: string; createdAt?: string });
            const refreshedItems = items.map((item) =>
              item.id === directCourse.id || item.id === (payload as { id?: string }).id
                ? { ...item, ...(payload as EditableAdminItem), id: directCourse.id }
                : item,
            );
            localStorage.setItem(storageKey, JSON.stringify(refreshedItems));
            setCourses(refreshedItems as AdminCourse[]);
            syncedToBackend = true;
          } catch (directError) {
            console.log('Backend unavailable, saved to localStorage only', backendError, directError);
          }
        } else {
          console.log('Backend unavailable, saved to localStorage only', backendError);
        }
      }
      
      setShowModal(false);
      setEditingItem(null);
      if (type !== 'course') {
        fetchData();
      }
      if (syncedToBackend) {
        toast.success(`${type === 'course' ? 'Course' : 'Item'} saved successfully.`, 'Saved');
      } else {
        toast.warning(
          `${type === 'course' ? 'Course' : 'Item'} was saved locally, but the backend did not confirm it. Check your account role and Supabase function configuration.`,
          'Saved Locally',
        );
      }
    } catch (error) {
      console.error(`Error saving ${type}:`, error);
      toast.error(`Failed to save this ${type}. Please reduce file sizes and try again.`, 'Save Failed');
    }
  };

  const saveCourseDirectlyToSupabase = async (course: CourseFormData & { id?: string; creatorId?: string; createdAt?: string }) => {
    const fullRow = toSupabaseCourseRow(course);
    let { data, error } = await supabase
      .from('courses')
      .upsert(fullRow)
      .select('*')
      .single();

    if (error && isMissingCourseColumnError(error)) {
      const legacyRow = toLegacySupabaseCourseRow(course);
      const fallback = await supabase
        .from('courses')
        .upsert(legacyRow)
        .select('*')
        .single();
      data = fallback.data;
      error = fallback.error;
    }

    if (error) throw error;
    return data;
  };

  const openModal = (type: AdminModalType, item?: EditableAdminItem) => {
    setModalType(type);
    setEditingItem(item || null);
    setShowModal(true);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-gray-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">{portal === 'admin' ? 'Loading admin dashboard...' : 'Loading employer dashboard...'}</p>
        </div>
      </div>
    );
  }

  if (portal === 'admin' && currentRole !== 'admin') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-6">
        <div className="max-w-md rounded-[28px] border border-[#D8E6F2] bg-white p-6 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EEF4FF] text-[#2E63C3]">
            <UserCog className="h-6 w-6" />
          </div>
          <h1 className="text-xl text-[#173B57]">Admin access required</h1>
          <p className="mt-2 text-sm text-[#688096]">
            This route is only available to accounts with the admin role. Please sign in with a platform admin account.
          </p>
          <Button onClick={onLogout} className="mt-5 rounded-2xl bg-[#2563eb] px-5 text-white hover:bg-[#1d4ed8]">
            Back to login
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="border-b border-[#D9E7F3] bg-gradient-to-r from-white via-[#F7FBFE] to-[#FFF8F4]">
        <div className="mx-auto max-w-[92rem] px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#EEF4FF] to-[#F7ECFF] text-[#5B7BD5] shadow-sm">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-[#173B57]">{portalLabel}</h1>
                <p className="mt-1 text-sm text-[#688096]">{portalDescription}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <div className="rounded-full border border-[#CFE0F3] bg-white/90 shadow-sm">
                <NotificationBell
                  onClick={() => setShowNotifications(true)}
                  userProfile={currentUser || { id: 'management' }}
                />
              </div>
              <Button
                variant="outline"
                onClick={() =>
                  openConfirmationDialog(
                    'Log Out',
                    'Are you sure you want to log out of the employer dashboard?',
                    () => onLogout(),
                  )
                }
                className="rounded-2xl border-[#CFE0F3] bg-white/90 text-[#2E63C3] shadow-sm hover:border-[#9DBCE7] hover:bg-[#F1F6FF] hover:text-[#1D4ED8]"
              >
                <LogOut className="mr-2 h-4 w-4" />
                Logout
              </Button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="mx-auto max-w-[92rem] px-3 py-5 sm:px-6 sm:py-8">
        {showNotifications ? (
          <NotificationsView
            userProfile={currentUser || { id: 'management', language: 'en' }}
            onBack={() => setShowNotifications(false)}
          />
        ) : (
        <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as AdminTab)}>
          <div ref={tabsListRef} className="-mx-1 mb-5 overflow-x-auto px-1 pb-2 sm:-mx-2 sm:mb-6 sm:px-2">
            <TabsList className="inline-flex w-max min-w-full rounded-[22px] border border-[#D8E6F2] bg-white/80 p-1 shadow-sm sm:p-1.5">
              {visibleTabs.map((tab) => {
                const Icon = tab.icon;
                return (
                  <TabsTrigger
                    key={tab.value}
                    value={tab.value}
                    className={`shrink-0 rounded-2xl px-2.5 py-2 text-xs sm:px-3 sm:text-sm ${tab.activeClassName}`}
                  >
                    <Icon className="mr-1.5 h-4 w-4 shrink-0 sm:mr-2" />
                    {tab.label}
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </div>

          {/* Dashboard Tab */}
          <TabsContent value="dashboard">
            <div className="mb-4">
              <h2 className="text-lg text-[#173B57]">Recommended Refugees</h2>
              <p className="mt-1 text-sm text-[#688096]">
                Two-sided hybrid recommendations based on skills, languages, experience, location, and text similarity.
              </p>
            </div>
            <RecommendedCandidatesPanel
              jobs={jobs}
              selectedRecommendationJobId={selectedRecommendationJobId}
              onJobChange={fetchRecommendedCandidates}
              recommendedCandidates={recommendedCandidates}
              shortlistedCandidateIds={shortlistedCandidateIds}
              onToggleShortlist={toggleShortlistCandidate}
              onViewProfile={(candidate) => setViewingUserCV(candidate)}
            />

            <div className="mb-4 mt-8">
              <h2 className="text-lg text-[#173B57]">{isPlatformAdmin ? 'Platform Stats' : 'Organization Stats'}</h2>
              <p className="mt-1 text-sm text-[#688096]">
                {isPlatformAdmin
                  ? 'Quick overview of users, jobs, courses, and applications.'
                  : 'Quick overview of your opportunities, applicants, and hiring outcomes.'}
              </p>
            </div>

            <div className="mb-8 mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
              {isPlatformAdmin && <Card className="rounded-[26px] border border-[#D8E6F2] bg-[#F9FCFF] shadow-sm">
                <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-4">
                  <CardTitle className="text-sm text-[#24455F]">Total Users</CardTitle>
                  <div className="rounded-2xl bg-[#EEF4FF] p-2 text-[#5B7BD5]">
                    <Users className="h-4 w-4" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl text-[#173B57]">{analytics?.totalRefugees || 0} + {analytics?.totalEmployers || 0}</div>
                  <p className="mt-2 text-xs leading-5 text-[#688096]">
                    {analytics?.totalRefugees || 0} refugees, {analytics?.totalEmployers || 0} employers
                  </p>
                </CardContent>
              </Card>}

              <Card className="rounded-[26px] border border-[#D8E6F2] bg-[#FFF9F4] shadow-sm">
                <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-4">
                  <CardTitle className="text-sm text-[#24455F]">Active Jobs</CardTitle>
                  <div className="rounded-2xl bg-[#FFE7D8] p-2 text-[#F17B2D]">
                    <Briefcase className="h-4 w-4" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl text-[#173B57]">{analytics?.activeJobs || 0}</div>
                  <p className="mt-2 text-xs leading-5 text-[#688096]">
                    {analytics?.totalJobs || 0} total postings
                  </p>
                </CardContent>
              </Card>

              {isPlatformAdmin && <Card className="rounded-[26px] border border-[#D8E6F2] bg-[#F6FCF8] shadow-sm">
                <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-4">
                  <CardTitle className="text-sm text-[#24455F]">Active Courses</CardTitle>
                  <div className="rounded-2xl bg-[#DFF5E8] p-2 text-[#18A96B]">
                    <BookOpen className="h-4 w-4" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl text-[#173B57]">{analytics?.totalCourses || 0}</div>
                  <p className="mt-2 text-xs leading-5 text-[#688096]">
                    {analytics?.totalCourses || 0} total courses
                  </p>
                </CardContent>
              </Card>}

              <Card className="rounded-[26px] border border-[#D8E6F2] bg-[#FBF8FF] shadow-sm">
                <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-4">
                  <CardTitle className="text-sm text-[#24455F]">Applications</CardTitle>
                  <div className="rounded-2xl bg-[#EEE7FF] p-2 text-[#7A57D0]">
                    <TrendingUp className="h-4 w-4" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl text-[#173B57]">{analytics?.totalApplications || 0}</div>
                  <p className="mt-2 text-xs leading-5 text-[#688096]">
                    {analytics?.successfulMatches || 0} successful matches
                  </p>
                </CardContent>
              </Card>
            </div>

            <div className="mb-4 mt-8">
              <h2 className="text-lg text-[#173B57]">Recent Activity</h2>
              <p className="mt-1 text-sm text-[#688096]">
                {isPlatformAdmin ? 'Latest application activity across the platform.' : 'Latest applicant activity for your organization.'}
              </p>
            </div>

            <div className="space-y-3">
              {applications.slice(0, 5).map((app) => (
                <div
                  key={app.id}
                  className="flex items-center justify-between gap-3 rounded-[24px] border border-[#D8E6F2] bg-white px-4 py-4 shadow-sm"
                >
                  <div className="min-w-0">
                    <p className="text-sm text-[#173B57]">
                      {app.userName || 'User'} applied for {app.jobTitle || 'Job'}
                    </p>
                    <p className="mt-1 text-xs text-[#688096]">
                      {new Date(app.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <Badge variant={app.status === 'pending' ? 'secondary' : 'default'}>
                    {app.status}
                  </Badge>
                </div>
              ))}
              {applications.length === 0 && (
                <p className="py-4 text-center text-sm text-gray-500">No recent applications</p>
              )}
            </div>
          </TabsContent>

          {/* Users Tab */}
          {isPlatformAdmin && <TabsContent value="users">
            <div className="space-y-4">
              <div className="space-y-4">
                <div className="flex flex-col gap-4">
                  <CardTitle>User Management</CardTitle>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <Input
                      placeholder="Search users..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="pl-10 rounded-2xl border-[#D4E2EE]"
                    />
                  </div>
                </div>

                <div className="space-y-3 md:hidden">
                  {users
                    .filter((user) =>
                      user.name?.toLowerCase().includes(searchTerm.toLowerCase())
                    )
                    .map((user) => (
                      <div key={user.id} className="rounded-[26px] border border-[#D8E6F2] bg-white p-4 shadow-sm">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="text-base font-medium text-gray-900">{user.name}</div>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <Badge variant={isRefugeeUser(user) ? 'default' : 'secondary'}>
                                {getUserRole(user)}
                              </Badge>
                              <span className="text-sm text-gray-600">{user.skills?.length || 0} skills</span>
                            </div>
                            <div className="mt-2 text-sm text-gray-500">
                              {new Date(user.createdAt).toLocaleDateString()}
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            {isRefugeeUser(user) && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setViewingUserCV(user)}
                              >
                                <Eye className="w-4 h-4 text-blue-600" />
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDelete('user', user.id)}
                            >
                              <Trash2 className="w-4 h-4 text-red-600" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))}
                </div>

                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b text-left">
                        <th className="pb-3 text-sm text-gray-600">Name</th>
                        <th className="pb-3 text-sm text-gray-600">Type</th>
                        <th className="pb-3 text-sm text-gray-600">Skills</th>
                        <th className="pb-3 text-sm text-gray-600">Joined</th>
                        <th className="pb-3 text-sm text-gray-600">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users
                        .filter((user) =>
                          user.name?.toLowerCase().includes(searchTerm.toLowerCase())
                        )
                        .map((user) => (
                          <tr key={user.id} className="border-b last:border-0">
                            <td className="py-3">{user.name}</td>
                            <td className="py-3">
                              <Badge variant={isRefugeeUser(user) ? 'default' : 'secondary'}>
                                {getUserRole(user)}
                              </Badge>
                            </td>
                            <td className="py-3 text-sm text-gray-600">
                              {user.skills?.length || 0} skills
                            </td>
                            <td className="py-3 text-sm text-gray-600">
                              {new Date(user.createdAt).toLocaleDateString()}
                            </td>
                            <td className="py-3 flex gap-2">
                              {isRefugeeUser(user) && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setViewingUserCV(user)}
                                >
                                  <Eye className="w-4 h-4 text-blue-600" />
                                </Button>
                              )}
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleDelete('user', user.id)}
                              >
                                <Trash2 className="w-4 h-4 text-red-600" />
                              </Button>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
                {users.length === 0 && (
                  <p className="py-8 text-center text-gray-500">No users found</p>
                )}
              </div>
            </div>
          </TabsContent>}

          {/* Organization Tab */}
          <TabsContent value="organization">
            {isPlatformAdmin ? (
              <div className="space-y-6">
                <div>
                  <h2 className="text-lg text-[#173B57]">Employer Organizations</h2>
                  <p className="mt-1 text-sm text-[#688096]">
                    Platform-level view of organizations and employer account owners.
                  </p>
                </div>
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {employerUsers.map((user) => {
                    const preferredSkills = Array.isArray(user.preferredSkills)
                      ? user.preferredSkills.join(', ')
                      : user.preferredSkills;
                    return (
                      <Card key={user.id} className="rounded-[26px] border border-[#D8E6F2] bg-white shadow-sm">
                        <CardHeader>
                          <div className="flex items-start gap-3">
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#EEF4FF] text-[#2E63C3]">
                              {user.organizationLogo ? (
                                <img src={user.organizationLogo} alt="" className="h-full w-full object-cover" />
                              ) : (
                                <Building2 className="h-5 w-5" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <CardTitle className="truncate text-[#173B57]">
                                {user.organizationName || user.name || 'Organization'}
                              </CardTitle>
                              <p className="mt-1 text-sm text-[#688096]">
                                {user.industry || 'Industry not set'} {user.companySize ? `• ${user.companySize}` : ''}
                              </p>
                            </div>
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-4 text-sm text-[#4C667D]">
                          <div className="grid gap-3 sm:grid-cols-2">
                            {[
                              ['Owner', user.name],
                              ['Email', user.email || 'Not available'],
                              ['Location', user.location || 'Not set'],
                              ['Website', user.website || 'Not set'],
                            ].map(([label, value]) => (
                              <div key={label}>
                                <p className="text-xs uppercase tracking-wide text-[#8BA0B3]">{label}</p>
                                <p className="mt-1 break-words text-[#173B57]">{value}</p>
                              </div>
                            ))}
                          </div>

                          <div>
                            <p className="text-xs uppercase tracking-wide text-[#8BA0B3]">Company profile</p>
                            <p className="mt-1 line-clamp-3 leading-6 text-[#4C667D]">
                              {user.organizationDescription || user.companyCulture || user.mission || 'No company description has been added yet.'}
                            </p>
                          </div>

                          <div className="grid gap-3 sm:grid-cols-2">
                            <div>
                              <p className="text-xs uppercase tracking-wide text-[#8BA0B3]">Hiring focus</p>
                              <p className="mt-1 text-[#173B57]">{user.hiringAreas || user.opportunityTypes?.join(', ') || 'Not set'}</p>
                            </div>
                            <div>
                              <p className="text-xs uppercase tracking-wide text-[#8BA0B3]">Preferred skills</p>
                              <p className="mt-1 text-[#173B57]">{preferredSkills || 'Not set'}</p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 border-t border-[#E8F0F7] pt-3">
                            <Badge className="rounded-full bg-[#F7ECFF] text-[#6D50D8] hover:bg-[#F7ECFF]">
                              Employer
                            </Badge>
                            {typeof user.profileCompletion === 'number' && (
                              <Badge className="rounded-full bg-[#F1F6FF] text-[#2E63C3] hover:bg-[#F1F6FF]">
                                {user.profileCompletion}% complete
                              </Badge>
                            )}
                            {user.trustStatus && (
                              <Badge className="rounded-full bg-[#EEF9F2] text-[#18A96B] hover:bg-[#EEF9F2]">
                                {String(user.trustStatus).replace(/_/g, ' ')}
                              </Badge>
                            )}
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
                {employerUsers.length === 0 && (
                  <p className="rounded-[24px] border border-[#D8E6F2] bg-white p-6 text-center text-sm text-[#688096]">
                    No employer organizations found yet.
                  </p>
                )}
              </div>
            ) : (
            <div className="space-y-6">
              <div className="relative h-28 overflow-hidden rounded-2xl border border-[#D8E6F2] bg-[linear-gradient(135deg,#e0f2fe_0%,#ede9fe_100%)] sm:h-32">
                {employerProfile.organizationBanner && (
                  <img src={employerProfile.organizationBanner} alt="" className="h-full w-full object-cover" />
                )}
                <label className="absolute bottom-4 right-4 inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl border border-[#D8E6F2] bg-white/95 px-3 text-xs font-semibold text-[#173B57] shadow-sm transition hover:bg-[#F7FAFE]">
                  <Upload className="h-4 w-4" />
                  Upload cover
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => handleEmployerImageUpload(e, 'organizationBanner')} />
                </label>
              </div>

              <div className="px-1 py-1">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex min-w-0 items-center gap-4">
                    <label className="flex h-16 w-16 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-2xl border border-[#D8E6F2] bg-[#F4F8FF] text-[#5B7BD5] shadow-sm transition hover:bg-[#EEF4FF]">
                      {employerProfile.organizationLogo ? (
                        <img src={employerProfile.organizationLogo} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <Camera className="h-6 w-6" />
                      )}
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => handleEmployerImageUpload(e, 'organizationLogo')} />
                    </label>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#8BA0B3]">Organization Profile</p>
                      <h3 className="truncate text-2xl font-semibold text-[#173B57]">
                        {employerProfile.organizationName || employerProfile.name || 'Organization name not set'}
                      </h3>
                      <p className="mt-1 text-sm text-[#688096]">
                        {employerProfile.industry || 'Industry not set'} {employerProfile.companySize ? `• ${employerProfile.companySize}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="min-w-[220px]">
                    <div className="mb-2 flex items-center justify-between text-sm">
                      <span className="font-medium text-[#173B57]">Completion</span>
                      <span className="text-[#688096]">{employerCompletion}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-[#EAF2FA]">
                      <div className="h-2 rounded-full bg-[linear-gradient(135deg,#ef5b2f_0%,#db2777_100%)] transition-all" style={{ width: `${employerCompletion}%` }} />
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
                <nav className="lg:sticky lg:top-24 lg:self-start">
                  <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[#F6FAFE] p-1 sm:grid-cols-3 lg:flex lg:flex-col">
                    {[
                      ['overview', 'Overview'],
                      ['details', 'Company Details'],
                      ['branding', 'Branding & Social'],
                      ['hiring', 'Hiring'],
                      ['verification', 'Verification'],
                    ].map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setOrganizationSection(value as typeof organizationSection)}
                        className={`min-h-10 rounded-xl px-3 py-2 text-center text-sm font-medium leading-5 transition lg:text-left ${
                          organizationSection === value
                            ? 'bg-white text-[#2E63C3] shadow-sm'
                            : 'text-[#4C667D] hover:bg-white/70 hover:text-[#173B57]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </nav>

                <div className="min-w-0 rounded-2xl border border-[#E8F0F7] bg-white/70 p-4 sm:p-6 lg:min-h-[420px]">
                  {organizationSection === 'overview' && (
                    <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
                      <section className="min-w-0 space-y-4">
                        <div>
                          <h4 className="text-lg font-semibold text-[#173B57]">Company snapshot</h4>
                          <p className="mt-1 text-sm text-[#688096]">The information applicants use to quickly understand your organization.</p>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-3">
                          {[
                            ['Industry', employerProfile.industry || 'Not set'],
                            ['Location', employerProfile.location || 'Not set'],
                            ['Open jobs', jobs.length],
                          ].map(([label, value]) => (
                            <div key={label} className="rounded-xl border border-[#E8F0F7] bg-[#FBFDFF] p-4">
                              <p className="text-xs font-medium uppercase tracking-wide text-[#8BA0B3]">{label}</p>
                              <p className="mt-2 text-lg font-semibold text-[#173B57]">{value}</p>
                            </div>
                          ))}
                        </div>
                        <div className="grid gap-4 md:grid-cols-2">
                          <div>
                            <label className="mb-2 block text-sm font-medium text-[#173B57]">Organization name</label>
                            <Input value={employerProfile.organizationName || ''} onChange={(e) => updateEmployerProfileField('organizationName', e.target.value)} placeholder="Your legal or public company name" className="h-11 rounded-xl border-[#D8E6F2] bg-white shadow-none" />
                          </div>
                          <div>
                            <label className="mb-2 block text-sm font-medium text-[#173B57]">Industry / category</label>
                            <Input value={employerProfile.industry || ''} onChange={(e) => updateEmployerProfileField('industry', e.target.value)} placeholder="Technology, Education, Health..." className="h-11 rounded-xl border-[#D8E6F2] bg-white shadow-none" />
                          </div>
                        </div>
                      </section>
                      <aside className="rounded-xl border border-[#E8F0F7] bg-[#FBFDFF] p-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl bg-[#EEF4FF] text-[#2E63C3]">
                            {employerProfile.organizationLogo ? <img src={employerProfile.organizationLogo} alt="" className="h-full w-full object-cover" /> : <Building2 className="h-5 w-5" />}
                          </div>
                          <div>
                            <p className="font-semibold text-[#173B57]">{employerProfile.organizationName || 'Organization name'}</p>
                            <p className="text-sm text-[#688096]">{employerProfile.location || 'Location not set'}</p>
                          </div>
                        </div>
                        <p className="mt-4 text-sm leading-6 text-[#4C667D]">{employerProfile.organizationDescription || 'Add a company description so applicants can understand your mission and hiring environment.'}</p>
                      </aside>
                    </div>
                  )}

                  {organizationSection === 'details' && (
                    <section className="min-w-0 space-y-5">
                      <div>
                        <h4 className="text-lg font-semibold text-[#173B57]">Company details</h4>
                        <p className="mt-1 text-sm text-[#688096]">Keep legal, operational, and public contact details in one place.</p>
                      </div>
                      <div className="grid gap-4 md:grid-cols-2">
                        {[
                          ['companySize', 'Company size', '1-10, 11-50, 51-200...'],
                          ['foundedYear', 'Founded year', '2020'],
                          ['website', 'Website URL', 'https://company.com'],
                          ['phone', 'Phone number', '+49...'],
                          ['location', 'Office location', 'Berlin, Germany'],
                        ].map(([field, label, placeholder]) => (
                          <div key={field}>
                            <label className="mb-2 block text-sm font-medium text-[#173B57]">{label}</label>
                            <Input value={employerProfile[field] || ''} onChange={(e) => updateEmployerProfileField(field, e.target.value)} placeholder={placeholder} className="h-11 rounded-xl border-[#D8E6F2] bg-white shadow-none" />
                          </div>
                        ))}
                      </div>
                      <div className="grid gap-4 md:grid-cols-2">
                        <div>
                          <label className="mb-2 block text-sm font-medium text-[#173B57]">Company description / About us</label>
                          <textarea value={employerProfile.organizationDescription || ''} onChange={(e) => updateEmployerProfileField('organizationDescription', e.target.value)} rows={5} placeholder="Tell applicants what your organization does..." className="w-full rounded-xl border border-[#D8E6F2] bg-white p-3 text-sm outline-none transition focus:border-[#8DB7DF] focus:ring-2 focus:ring-[#D8E6F2]" />
                        </div>
                        <div>
                          <label className="mb-2 block text-sm font-medium text-[#173B57]">Mission, culture, and values</label>
                          <textarea value={employerProfile.companyCulture || employerProfile.mission || ''} onChange={(e) => updateEmployerProfileField('companyCulture', e.target.value)} rows={5} placeholder="Describe your team, mentoring style, and values..." className="w-full rounded-xl border border-[#D8E6F2] bg-white p-3 text-sm outline-none transition focus:border-[#8DB7DF] focus:ring-2 focus:ring-[#D8E6F2]" />
                        </div>
                      </div>
                    </section>
                  )}

                  {organizationSection === 'branding' && (
                    <section className="min-w-0 space-y-5">
                      <div>
                        <h4 className="text-lg font-semibold text-[#173B57]">Branding and social links</h4>
                        <p className="mt-1 max-w-2xl text-sm leading-6 text-[#688096]">Use recognizable public signals to build applicant trust.</p>
                      </div>
                      <div className="grid gap-4 md:grid-cols-2">
                        <label className="flex min-h-24 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#CFE0EE] bg-[#FBFDFF] p-4 text-center text-sm font-medium text-[#4C667D] transition hover:border-[#8DB7DF] hover:bg-[#F7FAFE]">
                          <Camera className="h-5 w-5 text-[#5B7BD5]" />
                          Upload logo
                          <input type="file" accept="image/*" className="hidden" onChange={(e) => handleEmployerImageUpload(e, 'organizationLogo')} />
                        </label>
                        <label className="flex min-h-24 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#CFE0EE] bg-[#FBFDFF] p-4 text-center text-sm font-medium text-[#4C667D] transition hover:border-[#8DB7DF] hover:bg-[#F7FAFE]">
                          <Upload className="h-5 w-5 text-[#5B7BD5]" />
                          Upload banner
                          <input type="file" accept="image/*" className="hidden" onChange={(e) => handleEmployerImageUpload(e, 'organizationBanner')} />
                        </label>
                        <div className="md:col-span-2">
                          <label className="mb-2 block text-sm font-medium text-[#173B57]">LinkedIn / social link</label>
                          <Input value={employerProfile.linkedinUrl || ''} onChange={(e) => updateEmployerProfileField('linkedinUrl', e.target.value)} placeholder="https://linkedin.com/company/..." className="h-11 rounded-xl border-[#D8E6F2] bg-white shadow-none" />
                        </div>
                      </div>
                    </section>
                  )}

                  {organizationSection === 'hiring' && (
                    <section className="min-w-0 space-y-5">
                      <div>
                        <h4 className="text-lg font-semibold text-[#173B57]">Hiring focus</h4>
                        <p className="mt-1 text-sm text-[#688096]">Tell the platform what you hire for so matches are more relevant.</p>
                      </div>
                      <div className="grid gap-4 md:grid-cols-2">
                        <div>
                          <label className="mb-2 block text-sm font-medium text-[#173B57]">Types of opportunities</label>
                          <Input value={(employerProfile.opportunityTypes || []).join(', ')} onChange={(e) => updateEmployerProfileField('opportunityTypes', e.target.value.split(',').map((item) => item.trim()).filter(Boolean))} placeholder="Internships, Full-time, Apprenticeships" className="h-11 rounded-xl border-[#D8E6F2] bg-white shadow-none" />
                        </div>
                        <div>
                          <label className="mb-2 block text-sm font-medium text-[#173B57]">Work options</label>
                          <Input value={(employerProfile.workModes || []).join(', ')} onChange={(e) => updateEmployerProfileField('workModes', e.target.value.split(',').map((item) => item.trim()).filter(Boolean))} placeholder="Remote, Hybrid, On-site" className="h-11 rounded-xl border-[#D8E6F2] bg-white shadow-none" />
                        </div>
                        <div>
                          <label className="mb-2 block text-sm font-medium text-[#173B57]">Areas of hiring</label>
                          <Input value={employerProfile.hiringAreas || ''} onChange={(e) => updateEmployerProfileField('hiringAreas', e.target.value)} placeholder="Engineering, Marketing, Support" className="h-11 rounded-xl border-[#D8E6F2] bg-white shadow-none" />
                        </div>
                        <div>
                          <label className="mb-2 block text-sm font-medium text-[#173B57]">Preferred skills</label>
                          <Input value={employerProfile.preferredSkills || ''} onChange={(e) => updateEmployerProfileField('preferredSkills', e.target.value)} placeholder="JavaScript, communication..." className="h-11 rounded-xl border-[#D8E6F2] bg-white shadow-none" />
                        </div>
                      </div>
                    </section>
                  )}

                  {organizationSection === 'verification' && (
                    <section className="min-w-0 space-y-5">
                      <div>
                        <h4 className="text-lg font-semibold text-[#173B57]">Verification workflow</h4>
                        <p className="mt-1 text-sm text-[#688096]">Complete these steps to improve profile trust and visibility.</p>
                      </div>
                      <div className="divide-y divide-[#E8F0F7] rounded-xl border border-[#E8F0F7] bg-white">
                        {employerChecklistStatus.map((item, index) => (
                          <div key={item.label} className="grid gap-3 p-4 sm:grid-cols-[36px_1fr_auto] sm:items-start">
                            <div className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold ${item.completed ? 'bg-emerald-50 text-emerald-700' : 'bg-[#F1F6FF] text-[#2E63C3]'}`}>
                              {item.completed ? <Check className="h-4 w-4" /> : index + 1}
                            </div>
                            <div>
                              <p className="font-medium text-[#173B57]">{item.label}</p>
                              <p className="mt-1 text-sm text-[#688096]">{item.reason}</p>
                              {!item.completed && (
                                <p className="mt-2 text-xs text-[#E05A73]">
                                  Missing: {item.missing.map((field) => field.replace(/([A-Z])/g, ' $1').toLowerCase()).join(', ')}
                                </p>
                              )}
                            </div>
                            <Badge className={`w-fit rounded-full ${item.completed ? 'bg-emerald-50 text-emerald-700' : 'bg-[#FFF4EC] text-[#F17B2D]'} hover:bg-transparent`}>
                              {item.completed ? 'Done' : 'Needs info'}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  <div className="mt-8 flex flex-col gap-3 border-t border-[#E8F0F7] pt-5 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm text-[#688096]">Complete missing fields to increase trust and visibility to applicants.</p>
                    <Button onClick={saveEmployerProfileDraft} className="h-11 rounded-xl bg-[linear-gradient(135deg,#ef5b2f_0%,#db2777_100%)] px-5 font-semibold text-white shadow-[0_10px_24px_rgba(219,39,119,0.18)] transition hover:opacity-95">
                      Save changes
                    </Button>
                  </div>
                </div>
              </div>
            </div>
            )}
          </TabsContent>

          {isPlatformAdmin && (
            <TabsContent value="partners">
              <div className="grid gap-6 xl:grid-cols-[380px_minmax(0,1fr)]">
                <Card className="rounded-[26px] border border-[#D8E6F2] bg-white shadow-sm">
                  <CardHeader>
                    <CardTitle className="text-[#173B57]">Add Partner Organization</CardTitle>
                    <p className="text-sm leading-6 text-[#688096]">
                      Partners added here appear on the onboarding partner card.
                    </p>
                  </CardHeader>
                  <CardContent>
                    <form onSubmit={handleAddPartner} className="space-y-4">
                      <div>
                        <label className="mb-2 block text-sm font-medium text-[#173B57]">Organization name</label>
                        <Input
                          value={partnerForm.name}
                          onChange={(event) => setPartnerForm({ ...partnerForm, name: event.target.value })}
                          placeholder="Example: UNHCR"
                          className="h-11 rounded-xl border-[#D8E6F2] bg-white shadow-none"
                          required
                        />
                      </div>
                      <div>
                        <label className="mb-2 block text-sm font-medium text-[#173B57]">Short description</label>
                        <Input
                          value={partnerForm.subtitle}
                          onChange={(event) => setPartnerForm({ ...partnerForm, subtitle: event.target.value })}
                          placeholder="Education & Training"
                          className="h-11 rounded-xl border-[#D8E6F2] bg-white shadow-none"
                          required
                        />
                      </div>
                      <div>
                        <label className="mb-2 block text-sm font-medium text-[#173B57]">Full description</label>
                        <textarea
                          value={partnerForm.description}
                          onChange={(event) => setPartnerForm({ ...partnerForm, description: event.target.value })}
                          placeholder="Explain what this partner offers to refugees and platform users..."
                          rows={4}
                          className="w-full rounded-xl border border-[#D8E6F2] bg-white p-3 text-sm text-[#173B57] outline-none transition focus:border-[#8DB7DF] focus:ring-2 focus:ring-[#D8E6F2]"
                        />
                      </div>
                      <div>
                        <label className="mb-2 block text-sm font-medium text-[#173B57]">Website</label>
                        <Input
                          value={partnerForm.website}
                          onChange={(event) => setPartnerForm({ ...partnerForm, website: event.target.value })}
                          placeholder="https://organization.org"
                          className="h-11 rounded-xl border-[#D8E6F2] bg-white shadow-none"
                        />
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-2 block text-sm font-medium text-[#173B57]">Icon</label>
                          <select
                            value={partnerForm.icon}
                            onChange={(event) => setPartnerForm({ ...partnerForm, icon: event.target.value as PartnerIcon })}
                            className="h-11 w-full rounded-xl border border-[#D8E6F2] bg-white px-3 text-sm text-[#173B57] outline-none focus:border-[#8DB7DF] focus:ring-2 focus:ring-[#D8E6F2]"
                          >
                            <option value="building">Building</option>
                            <option value="graduation">Education</option>
                            <option value="users">Community</option>
                          </select>
                        </div>
                        <div>
                          <label className="mb-2 block text-sm font-medium text-[#173B57]">Color</label>
                          <select
                            value={partnerForm.accent}
                            onChange={(event) => setPartnerForm({ ...partnerForm, accent: event.target.value as PartnerAccent })}
                            className="h-11 w-full rounded-xl border border-[#D8E6F2] bg-white px-3 text-sm text-[#173B57] outline-none focus:border-[#8DB7DF] focus:ring-2 focus:ring-[#D8E6F2]"
                          >
                            <option value="blue">Blue</option>
                            <option value="green">Green</option>
                            <option value="purple">Purple</option>
                          </select>
                        </div>
                      </div>
                      <Button
                        type="submit"
                        disabled={savingPartner}
                        className="h-11 w-full rounded-xl bg-[#2563EB] font-semibold text-white hover:bg-[#1D4ED8]"
                      >
                        <Plus className="mr-2 h-4 w-4" />
                        {savingPartner ? 'Adding...' : 'Add Partner'}
                      </Button>
                    </form>
                  </CardContent>
                </Card>

                <div className="space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h2 className="text-lg text-[#173B57]">Onboarding Partners</h2>
                      <p className="mt-1 text-sm text-[#688096]">
                        Manage the partner organizations shown before login.
                      </p>
                    </div>
                    <Badge className="w-fit rounded-full bg-[#EEF9F2] px-3 py-1.5 text-[#18A96B] hover:bg-[#EEF9F2]">
                      {partners.length} partners
                    </Badge>
                  </div>

                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8BA0B3]" />
                    <Input
                      value={partnerSearchTerm}
                      onChange={(event) => setPartnerSearchTerm(event.target.value)}
                      placeholder="Search partners..."
                      className="h-11 rounded-2xl border-[#D8E6F2] bg-white pl-10 shadow-sm"
                    />
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    {filteredPartners.map((partner) => {
                      const Icon = partnerIconMap[partner.icon] || Building2;
                      const accent = partnerAccentClasses[partner.accent] || partnerAccentClasses.blue;
                      return (
                        <Card key={partner.id} className={`rounded-[26px] border shadow-sm ${accent.card}`}>
                          <CardHeader className="pb-3">
                            <div className="flex items-start gap-3">
                              <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white ${accent.icon}`}>
                                <Icon className="h-6 w-6" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <CardTitle className="truncate text-[#173B57]">{partner.name}</CardTitle>
                                <p className="mt-1 truncate text-sm text-[#4C667D]">{partner.subtitle}</p>
                              </div>
                            </div>
                          </CardHeader>
                          <CardContent className="space-y-4">
                            <p className="line-clamp-3 text-sm leading-6 text-[#4C667D]">
                              {partner.description || 'No description added yet.'}
                            </p>
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/70 pt-3">
                              <a
                                href={partner.website || '#'}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-2 text-sm font-medium text-[#2563EB]"
                              >
                                <ExternalLink className="h-4 w-4" />
                                Website
                              </a>
                              <Button
                                type="button"
                                variant="outline"
                                onClick={() =>
                                  openConfirmationDialog(
                                    'Delete Partner Organization',
                                    `Remove "${partner.name}" from the onboarding partner list?`,
                                    () => handleDeletePartner(partner),
                                  )
                                }
                                className="h-9 rounded-xl border-rose-200 bg-white px-3 text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="mr-2 h-4 w-4" />
                                Delete
                              </Button>
                            </div>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>

                  {filteredPartners.length === 0 && (
                    <p className="rounded-[24px] border border-[#D8E6F2] bg-white p-6 text-center text-sm text-[#688096]">
                      No partner organizations match your search.
                    </p>
                  )}
                </div>
              </div>
            </TabsContent>
          )}

          {/* Jobs Tab */}
          <TabsContent value="jobs">
            <JobManagementPanel
              jobs={jobs}
              onAddJob={() => openModal('job')}
              onEditJob={(job) => openModal('job', job)}
              onDeleteJob={(job) =>
                openConfirmationDialog(
                  'Delete Job',
                  `Are you sure you want to delete "${job.title}"? This action cannot be undone.`,
                  () => handleDelete('job', job.id),
                )
              }
            />
          </TabsContent>

          {/* Courses Tab */}
          <TabsContent value="courses">
            <CourseManagementPanel
              courses={courses}
              onAddCourse={() => openModal('course')}
              onEditCourse={(course) => openModal('course', course)}
              onDeleteCourse={(course) =>
                openConfirmationDialog(
                  'Delete Course',
                  `Are you sure you want to delete "${course.title}"? This action cannot be undone.`,
                  () => handleDelete('course', course.id),
                )
              }
            />
          </TabsContent>

          {isPlatformAdmin && <TabsContent value="verifications">
            <div className="space-y-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg text-[#173B57]">Refugee Verification Requests</h2>
                  <p className="mt-1 text-sm text-[#688096]">
                    Review identification details, documents, notes, and free-course access eligibility.
                  </p>
                </div>
                <Badge className="w-fit rounded-full bg-[#EFF6FF] px-3 py-1.5 text-[#2563EB] hover:bg-[#EFF6FF]">
                  {verificationRequests.length} requests
                </Badge>
              </div>

              <div className="overflow-hidden rounded-[24px] border border-[#D8E6F2] bg-white shadow-sm">
                <div className="hidden grid-cols-[1.2fr_1fr_1fr_1fr_170px] gap-4 border-b border-[#E8F0F7] bg-[#F8FBFE] px-5 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-[#7890A5] md:grid">
                  <span>User</span>
                  <span>Refugee ID</span>
                  <span>Status</span>
                  <span>Submitted</span>
                  <span>Action</span>
                </div>
                <div className="divide-y divide-[#E8F0F7]">
                  {verificationRequests.map((request) => {
                    const user = getVerificationUser(request);
                    return (
                      <div key={request.id} className="grid gap-4 px-5 py-4 md:grid-cols-[1.2fr_1fr_1fr_1fr_170px] md:items-center">
                        <div className="min-w-0">
                          <p className="font-medium text-[#173B57]">{user?.name || 'Unknown user'}</p>
                          <p className="truncate text-sm text-[#688096]">{user?.email || request.user_id}</p>
                          {(request.data?.country || request.data?.organization) && (
                            <p className="mt-1 text-xs text-[#7890A5]">
                              {[request.data?.country, request.data?.organization].filter(Boolean).join(' · ')}
                            </p>
                          )}
                        </div>
                        <div className="text-sm text-[#2F516A]">{request.refugee_id_number}</div>
                        <div>
                          <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-medium ${getVerificationStatusClass(request.status)}`}>
                            {verificationStatusLabels[request.status]}
                          </span>
                        </div>
                        <div className="text-sm text-[#688096]">
                          {request.created_at ? new Date(request.created_at).toLocaleDateString() : 'Unknown'}
                        </div>
                        <div className="flex gap-2">
                          <Button type="button" variant="outline" onClick={() => openVerificationDetails(request)} className="h-10 flex-1 rounded-xl border-[#D8E6F2]">
                            <Eye className="mr-2 h-4 w-4" />
                            Review
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() =>
                              openConfirmationDialog(
                                'Delete Verification Request',
                                `Delete verification request ${request.refugee_id_number}? This removes it from the admin list.`,
                                () => deleteVerificationRequest(request),
                              )
                            }
                            className="h-10 rounded-xl border-rose-200 px-3 text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                  {verificationRequests.length === 0 && (
                    <div className="px-5 py-12 text-center">
                      <ShieldCheck className="mx-auto mb-3 h-10 w-10 text-[#BDD0DE]" />
                      <p className="text-[#173B57]">No verification requests yet</p>
                      <p className="mt-1 text-sm text-[#688096]">Submitted refugee verification requests will appear here.</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </TabsContent>}

          {/* Applications Tab */}
          {isPlatformAdmin && <TabsContent value="applications">
            <ApplicationManagementPanel
              applications={applications}
              onViewUserProfile={openUserProfileFromStorage}
              onOpenConfirmation={openConfirmationDialog}
              onApplicationDecision={handleApplicationDecision}
              onContactApplicant={() => {
                toast.info('Contact flow can be expanded here to open email or messaging for the applicant.', 'Contact Applicant');
              }}
              onDeleteApplication={(application) =>
                openConfirmationDialog(
                  'Delete Application',
                  `Delete the application from ${application.userName || 'this applicant'} for ${application.jobTitle || 'this opportunity'}? This action cannot be undone.`,
                  () => handleDelete('application', application.id),
                )
              }
            />
          </TabsContent>}

          {isPlatformAdmin && <TabsContent value="support">
            <SupportDashboard currentUser={currentUser} />
          </TabsContent>}

          {/* Applicants Tab */}
          <TabsContent value="applicants">
            <AdminApplicantManagement
              applications={applications}
              users={users}
              onStatusChange={handleStatusChange}
              onBulkStatusChange={handleBulkStatusChange}
              onSendNotification={handleSendNotification}
              onDeleteApplication={(application) =>
                openConfirmationDialog(
                  'Delete Application',
                  `Delete the application from ${application.userName || 'this applicant'} for ${application.jobTitle || 'this opportunity'}? This action cannot be undone.`,
                  () => handleDelete('application', application.id),
                )
              }
            />
          </TabsContent>

          <TabsContent value="shortlists">
            <ShortlistManagement
              shortlistRecords={shortlistRecords}
              filteredShortlistRecords={filteredShortlistRecords}
              shortlistSearchTerm={shortlistSearchTerm}
              setShortlistSearchTerm={setShortlistSearchTerm}
              shortlistOpportunityFilter={shortlistOpportunityFilter}
              setShortlistOpportunityFilter={setShortlistOpportunityFilter}
              shortlistSortOrder={shortlistSortOrder}
              setShortlistSortOrder={setShortlistSortOrder}
              jobs={jobs}
              users={users}
              exportShortlistsCsv={exportShortlistsCsv}
              openInviteDialog={openInviteDialog}
              contactCandidate={contactCandidate}
              openCandidateProfile={(candidate) => candidate && setViewingUserCV(candidate)}
              removeShortlistRecord={removeShortlistRecord}
              acceptCandidateRequestedSchedule={acceptCandidateRequestedSchedule}
              rejectCandidateRequestedSchedule={rejectCandidateRequestedSchedule}
            />
          </TabsContent>

          {/* Email Automation Tab */}
          {isPlatformAdmin && <TabsContent value="emails">
            <EmailAutomationSettings />
          </TabsContent>}
        </Tabs>
        )}
      </div>

      {/* Modal for Add/Edit Job/Course */}
      {showModal && <ItemModal
        type={modalType!}
        item={editingItem}
        onSave={(data) => handleSave(modalType!, data)}
        onClose={() => {
          setShowModal(false);
          setEditingItem(null);
        }}
      />}

      <InterviewInvitationDialog
        open={inviteDialogOpen}
        onOpenChange={(open) => {
          setInviteDialogOpen(open);
          if (!open) {
            setInviteDialogRecord(null);
            setInviteDialogCandidate(null);
            setInviteDialogOpportunity(null);
            setInviteDialogNote('');
            setInviteDialogReason('');
            setInviteDialogProposedAt('');
            setInviteDialogMode('video');
            setInviteDialogLocation('');
          }
        }}
        candidateName={inviteDialogRecord?.candidateName || inviteDialogCandidate?.name}
        opportunityTitle={inviteDialogRecord?.opportunityTitle || inviteDialogOpportunity?.title}
        companyName={inviteDialogRecord?.companyName || inviteDialogOpportunity?.company}
        note={inviteDialogNote}
        onNoteChange={setInviteDialogNote}
        reason={inviteDialogReason}
        onReasonChange={setInviteDialogReason}
        proposedAt={inviteDialogProposedAt}
        onProposedAtChange={setInviteDialogProposedAt}
        mode={inviteDialogMode}
        onModeChange={setInviteDialogMode}
        location={inviteDialogLocation}
        onLocationChange={setInviteDialogLocation}
        onSubmit={inviteShortlistedCandidate}
        onCancel={() => {
          setInviteDialogOpen(false);
          setInviteDialogRecord(null);
          setInviteDialogCandidate(null);
          setInviteDialogOpportunity(null);
          setInviteDialogNote('');
          setInviteDialogReason('');
          setInviteDialogProposedAt('');
          setInviteDialogMode('video');
          setInviteDialogLocation('');
        }}
      />

      <ConfirmationDialog
        open={confirmDialogOpen}
        title={confirmDialogTitle}
        description={confirmDialogDescription}
        onOpenChange={(open) => {
          setConfirmDialogOpen(open);
          if (!open) {
            setConfirmDialogTitle('');
            setConfirmDialogDescription('');
            setConfirmDialogAction(null);
          }
        }}
        onCancel={() => {
          setConfirmDialogOpen(false);
          setConfirmDialogTitle('');
          setConfirmDialogDescription('');
          setConfirmDialogAction(null);
        }}
        onConfirm={async () => {
          if (confirmDialogAction) {
            await confirmDialogAction();
          }
          setConfirmDialogOpen(false);
          setConfirmDialogTitle('');
          setConfirmDialogDescription('');
          setConfirmDialogAction(null);
        }}
      />

      {selectedVerification && (
        <div className="fixed inset-0 z-50 flex min-h-full items-start justify-center overflow-y-auto bg-slate-950/25 p-3 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="my-3 w-full max-w-4xl overflow-hidden rounded-[28px] border border-[#D8E6F2] bg-white shadow-2xl sm:my-4 sm:max-h-[92dvh]">
            <div className="flex items-start justify-between gap-4 border-b border-[#E8F0F7] px-5 py-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#8BA0B3]">Refugee Verification</p>
                <h2 className="mt-1 text-xl font-semibold text-[#173B57]">
                  {getVerificationUser(selectedVerification)?.name || 'Verification request'}
                </h2>
                <p className="mt-1 text-sm text-[#688096]">
                  Submitted {selectedVerification.created_at ? new Date(selectedVerification.created_at).toLocaleString() : 'recently'}
                </p>
              </div>
              <Button type="button" variant="ghost" onClick={() => setSelectedVerification(null)} className="h-9 w-9 rounded-full p-0">
                <X className="h-5 w-5" />
              </Button>
            </div>

            <div className="px-5 py-5 sm:max-h-[calc(92dvh-9rem)] sm:overflow-y-auto">
              <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
                <div className="space-y-5">
                  <section className="space-y-3 border-b border-[#E8F0F7] pb-5">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-base font-semibold text-[#173B57]">Request Details</h3>
                      <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-medium ${getVerificationStatusClass(selectedVerification.status)}`}>
                        {verificationStatusLabels[selectedVerification.status]}
                      </span>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {[
                        ['User email', getVerificationUser(selectedVerification)?.email || selectedVerification.user_id],
                        ['Refugee ID', selectedVerification.refugee_id_number],
                        ['Country', selectedVerification.data?.country || 'Not provided'],
                        ['Organization', selectedVerification.data?.organization || 'Not provided'],
                        ['Details', selectedVerification.data?.description || 'Not provided'],
                        ['Comments', selectedVerification.data?.comments || 'Not provided'],
                      ].map(([label, value]) => (
                        <div key={label} className="rounded-2xl bg-[#F8FBFE] px-4 py-3">
                          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#7890A5]">{label}</p>
                          <p className="mt-1 break-words text-sm text-[#173B57]">{value}</p>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="space-y-3 border-b border-[#E8F0F7] pb-5">
                    <h3 className="text-base font-semibold text-[#173B57]">Uploaded Documents</h3>
                    {selectedVerification.document_url ? (
                      <div className="rounded-2xl border border-[#D8E6F2] bg-[#F8FBFE] p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <p className="truncate font-medium text-[#173B57]">
                              {selectedVerification.document_name || 'Verification document'}
                            </p>
                            <p className="mt-1 break-all text-xs text-[#688096]">{selectedVerification.document_url}</p>
                          </div>
                          <Button type="button" variant="outline" className="h-10 rounded-xl border-[#D8E6F2]" onClick={() => window.open(selectedVerification.document_url || '', '_blank', 'noopener,noreferrer')}>
                            <Eye className="mr-2 h-4 w-4" />
                            Preview
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-dashed border-[#D8E6F2] bg-[#F8FBFE] px-4 py-6 text-sm text-[#688096]">
                        No upload URL was provided. The submitted document reference is "{selectedVerification.document_name || 'not provided'}".
                      </div>
                    )}
                    {selectedVerification.data?.documents?.length ? (
                      <div className="space-y-2">
                        {selectedVerification.data.documents.map((document, index) => (
                          <div key={`${document.name}-${index}`} className="flex items-center justify-between gap-3 rounded-xl border border-[#D8E6F2] bg-white px-4 py-3 text-sm">
                            <span className="min-w-0 truncate text-[#173B57]">{document.name}</span>
                            {document.url && (
                              <Button type="button" variant="ghost" className="h-8 rounded-lg px-3 text-[#2E63C3]" onClick={() => window.open(document.url, '_blank', 'noopener,noreferrer')}>
                                Preview
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </section>

                  <section className="space-y-3">
                    <h3 className="text-base font-semibold text-[#173B57]">Verification History</h3>
                    <div className="divide-y divide-[#E8F0F7] rounded-2xl border border-[#D8E6F2]">
                      {(selectedVerification.data?.history || []).map((entry, index) => (
                        <div key={`${entry.status}-${entry.at}-${index}`} className="px-4 py-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-medium text-[#173B57]">{verificationStatusLabels[entry.status] || entry.status}</p>
                            <p className="text-xs text-[#7890A5]">{entry.at ? new Date(entry.at).toLocaleString() : ''}</p>
                          </div>
                          {entry.note && <p className="mt-1 text-sm text-[#688096]">{entry.note}</p>}
                          {entry.requestedDocuments && <p className="mt-1 text-sm text-amber-700">Requested: {entry.requestedDocuments}</p>}
                        </div>
                      ))}
                      {(!selectedVerification.data?.history || selectedVerification.data.history.length === 0) && (
                        <div className="px-4 py-5 text-sm text-[#688096]">No review history yet.</div>
                      )}
                    </div>
                  </section>
                </div>

                <aside className="space-y-4 rounded-2xl border border-[#D8E6F2] bg-[#F8FBFE] p-4">
                  <div>
                    <h3 className="font-semibold text-[#173B57]">Admin Review</h3>
                    <p className="mt-1 text-sm text-[#688096]">Update status and add notes visible to the workflow.</p>
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-medium text-[#173B57]">Admin notes/comments</label>
                    <textarea
                      className="min-h-28 w-full rounded-2xl border border-[#D8E6F2] bg-white px-3 py-3 text-sm text-[#173B57] outline-none focus:border-[#8DB7DF] focus:ring-2 focus:ring-[#D8E6F2]"
                      value={verificationAdminNote}
                      onChange={(event) => setVerificationAdminNote(event.target.value)}
                      placeholder="Add review notes or explain the decision."
                    />
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-medium text-[#173B57]">Additional information/documents</label>
                    <textarea
                      className="min-h-20 w-full rounded-2xl border border-[#D8E6F2] bg-white px-3 py-3 text-sm text-[#173B57] outline-none focus:border-[#8DB7DF] focus:ring-2 focus:ring-[#D8E6F2]"
                      value={verificationRequestedDocuments}
                      onChange={(event) => setVerificationRequestedDocuments(event.target.value)}
                      placeholder="Example: clearer ID scan, UNHCR document, organization letter..."
                    />
                  </div>
                  <div className="grid gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        openConfirmationDialog(
                          'Delete Verification Request',
                          `Delete verification request ${selectedVerification.refugee_id_number}? This removes the request from the admin review list.`,
                          () => deleteVerificationRequest(selectedVerification),
                        )
                      }
                      className="h-11 justify-start rounded-xl border-rose-200 bg-white text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="mr-2 h-4 w-4" />
                      Delete Request
                    </Button>
                    <Button type="button" variant="outline" onClick={() => updateVerificationStatus(selectedVerification, 'under_review')} className="h-11 justify-start rounded-xl border-[#D8E6F2] bg-white">
                      <Clock className="mr-2 h-4 w-4" />
                      Mark Under Review
                    </Button>
                    <Button type="button" variant="outline" onClick={() => updateVerificationStatus(selectedVerification, 'additional_info_required')} className="h-11 justify-start rounded-xl border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100">
                      <AlertCircle className="mr-2 h-4 w-4" />
                      Request More Info
                    </Button>
                    <Button type="button" onClick={() => updateVerificationStatus(selectedVerification, 'approved')} className="h-11 justify-start rounded-xl bg-emerald-600 text-white hover:bg-emerald-700">
                      <Check className="mr-2 h-4 w-4" />
                      Approve and Unlock Access
                    </Button>
                    <Button type="button" variant="outline" onClick={() => updateVerificationStatus(selectedVerification, 'rejected')} className="h-11 justify-start rounded-xl border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100">
                      <X className="mr-2 h-4 w-4" />
                      Reject Request
                    </Button>
                  </div>
                </aside>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CV Viewer Modal */}
      {viewingUserCV && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(232,244,248,0.82)] p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-[28px] border border-[#D7E6F2] bg-[#FCFEFF] p-8 shadow-2xl">
            <div className="mb-6 flex items-center justify-between gap-4">
              <h2 className="text-lg font-medium text-[#173B57]">Candidate Profile - {viewingUserCV.name}</h2>
              <Button variant="ghost" onClick={() => setViewingUserCV(null)} className="rounded-full">
                <X className="w-5 h-5" />
              </Button>
            </div>

            {/* CV-style layout */}
            <div className="space-y-6">
              {/* Header */}
              <div className="rounded-[24px] bg-gradient-to-r from-[#2E63C3] via-[#4F63E0] to-[#9A2BE8] p-6 text-white shadow-[0_18px_40px_rgba(79,99,224,0.22)]">
                <h1 className="text-[2rem] leading-tight">{viewingUserCV.name}</h1>
                <div className="mt-5 grid grid-cols-1 gap-3 text-sm [&>p]:rounded-2xl [&>p]:bg-white/12 [&>p]:px-3 [&>p]:py-2.5 [&>p]:leading-6 [&>p]:backdrop-blur-sm [&>p]:break-all sm:grid-cols-2">
                  {viewingUserCV.email && <p>📧 {viewingUserCV.email}</p>}
                  {viewingUserCV.phone && <p>📞 {viewingUserCV.phone}</p>}
                  {viewingUserCV.location && <p>📍 {viewingUserCV.location}</p>}
                  {viewingUserCV.language && <p>🌐 {viewingUserCV.language.toUpperCase()}</p>}
                </div>
              </div>

              {/* Skills */}
              {viewingUserCV.skills && viewingUserCV.skills.length > 0 && (
                <div>
                  <h3 className="text-gray-900 mb-3 flex items-center gap-2">
                    <div className="w-1 h-6 bg-blue-600 rounded"></div>
                    Skills
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {viewingUserCV.skills.map((skill: string, index: number) => (
                      <span key={index} className="bg-blue-100 text-blue-800 px-3 py-1 rounded-full text-sm">
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Experience */}
              {viewingUserCV.experience && viewingUserCV.experience.length > 0 && (
                <div>
                  <h3 className="text-gray-900 mb-3 flex items-center gap-2">
                    <div className="w-1 h-6 bg-green-600 rounded"></div>
                    Work Experience
                  </h3>
                  <div className="space-y-4">
                    {viewingUserCV.experience.map((exp, index: number) => (
                      <div key={index} className="border-l-4 border-green-500 pl-4">
                        <h4 className="text-gray-900">{exp.position}</h4>
                        <p className="text-gray-600">{exp.company} - {exp.location}</p>
                        <p className="text-sm text-gray-500">{exp.startDate} - {exp.endDate}</p>
                        {exp.description && <p className="text-sm text-gray-600 mt-2">{exp.description}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Education */}
              {viewingUserCV.education && viewingUserCV.education.length > 0 && (
                <div>
                  <h3 className="text-gray-900 mb-3 flex items-center gap-2">
                    <div className="w-1 h-6 bg-purple-600 rounded"></div>
                    Education
                  </h3>
                  <div className="space-y-4">
                    {viewingUserCV.education.map((edu, index: number) => (
                      <div key={index} className="border-l-4 border-purple-500 pl-4">
                        <h4 className="text-gray-900">{edu.degree} in {edu.field}</h4>
                        <p className="text-gray-600">{edu.school}</p>
                        <p className="text-sm text-gray-500">{edu.startYear} - {edu.endYear}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Certificates */}
              {viewingUserCV.badges && viewingUserCV.badges.length > 0 && (
                <div>
                  <h3 className="text-gray-900 mb-3 flex items-center gap-2">
                    <div className="w-1 h-6 bg-yellow-600 rounded"></div>
                    Certificates & Achievements
                  </h3>
                  <ul className="list-disc list-inside space-y-1">
                    {viewingUserCV.badges.map((badge: string, index: number) => (
                      <li key={index} className="text-gray-600">{badge}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="mt-6 pt-6 border-t flex justify-end">
              <Button onClick={() => setViewingUserCV(null)}>Close</Button>
            </div>
          </div>
        </div>
      )}

      <ToastContainer toasts={toasts} onClose={removeToast} />
    </div>
  );
}

interface ItemModalProps {
  type: AdminModalType;
  item: EditableAdminItem | null;
  onSave: (data: ItemFormData) => void;
  onClose: () => void;
}

// Modal Component for Adding/Editing Items
function ItemModal({ type, item, onSave, onClose }: ItemModalProps) {
  const initialFormData = item
    ? type === 'course'
      ? { ...item, ...normalizeCourseDraft(item as AdminCourse) }
      : item
    : type === 'course'
    ? { ...normalizeCourseDraft({}), id: makeId('course') }
    : {
      title: '',
      company: type === 'job' ? '' : undefined,
      location: type === 'job' ? '' : undefined,
      description: '',
      requiredSkills: type === 'job' ? [] : undefined,
      preferredSkills: type === 'job' ? [] : undefined,
      requiredLanguages: type === 'job' ? [] : undefined,
      category: type === 'job' ? [] : undefined,
      workMode: type === 'job' ? 'onsite' : undefined,
      minimumExperience: type === 'job' ? 0 : undefined,
      trainingRequirements: type === 'job' ? [] : undefined,
      preferredBadges: type === 'job' ? [] : undefined,
      locationIsMandatory: type === 'job' ? false : undefined,
      status: 'active',
    };
  const [formData, setFormData] = useState(initialFormData);
  const [mediaUploadProgress, setMediaUploadProgress] = useState<Record<string, number>>({});
  const [requiredSkillsText, setRequiredSkillsText] = useState(type === 'job' ? toArray(formData.requiredSkills).join(', ') : '');
  const [preferredSkillsText, setPreferredSkillsText] = useState(type === 'job' ? toArray(formData.preferredSkills).join(', ') : '');
  const [requiredLanguagesText, setRequiredLanguagesText] = useState(type === 'job' ? toArray(formData.requiredLanguages).join(', ') : '');
  const [categoryText, setCategoryText] = useState(type === 'job' ? toArray(formData.category).join(', ') : '');
  const [trainingRequirementsText, setTrainingRequirementsText] = useState(type === 'job' ? toArray(formData.trainingRequirements).join(', ') : '');
  const [preferredBadgesText, setPreferredBadgesText] = useState(type === 'job' ? toArray(formData.preferredBadges).join(', ') : '');
  const [coursePrerequisitesText, setCoursePrerequisitesText] = useState(
    type === 'course' ? normalizeCourseDraft(formData as CourseFormData).prerequisites.join(', ') : '',
  );
  const [courseObjectivesText, setCourseObjectivesText] = useState(
    type === 'course' ? normalizeCourseDraft(formData as CourseFormData).learningObjectives.join('\n') : '',
  );

  const parseCommaList = (value: string) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

  const renderUploadProgress = (targetKey: string) => {
    const progress = mediaUploadProgress[targetKey];
    if (!progress) return null;

    return (
      <div className="mt-3 rounded-xl border border-[#D8E6F2] bg-[#F8FBFE] px-3 py-2">
        <div className="flex items-center justify-between text-xs font-medium text-[#4C667D]">
          <span>Uploading to Supabase Storage</span>
          <span>{progress}%</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#E3ECF4]">
          <div className="h-full rounded-full bg-[#2D63F6] transition-all" style={{ width: `${Math.max(progress, 4)}%` }} />
        </div>
      </div>
    );
  };

  const uploadMedia = async (
    file: File,
    options: {
      targetKey: string;
      mediaType: 'video' | 'resource';
      lessonId?: string;
    },
  ) => {
    if (type !== 'course') {
      throw new Error('Media uploads are only available for courses.');
    }

    const courseId = String((formData as CourseFormData & { id?: string }).id || makeId('course'));
    if (!(formData as CourseFormData & { id?: string }).id) {
      setFormData((current: any) => ({ ...current, id: courseId }));
    }

    setMediaUploadProgress((current) => ({ ...current, [options.targetKey]: 1 }));
    try {
      const uploaded = await uploadCourseMediaFile(file, {
        courseId,
        lessonId: options.lessonId,
        mediaType: options.mediaType,
        onProgress: (progress) => setMediaUploadProgress((current) => ({ ...current, [options.targetKey]: progress })),
      });
      return uploaded;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Media upload failed.';
      toast.error(message, 'Upload Failed');
      throw error;
    } finally {
      setTimeout(() => {
        setMediaUploadProgress((current) => {
          const next = { ...current };
          delete next[options.targetKey];
          return next;
        });
      }, 900);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, fileType: 'video' | 'material') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const targetKey = fileType === 'video' ? 'course-video' : 'course-material';
    const media = await uploadMedia(file, {
      targetKey,
      mediaType: fileType === 'video' ? 'video' : 'resource',
    }).catch(() => null);
    if (!media) return;

    if (fileType === 'video') {
      setFormData((current: any) => ({ ...current, videoUrl: media.url, videoFileName: media.name }));
    } else {
      setFormData((current: any) => {
        const materials = current.materials || [];
        return {
          ...current,
          materials: [...materials, { name: media.name, url: media.url, type: media.type, size: media.size }],
        };
      });
    }
  };

  const handleThumbnailUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.warning('Please upload an image file for the course thumbnail.', 'Invalid Thumbnail');
      return;
    }

    const media = await uploadMedia(file, {
      targetKey: 'course-thumbnail',
      mediaType: 'resource',
    }).catch(() => null);
    if (!media) return;

    setFormData((current: any) => ({ ...current, thumbnailUrl: media.url }));
  };

  const updateModule = (moduleId: string, updates: Partial<CourseModule>) => {
    const courseDraft = normalizeCourseDraft(formData as CourseFormData);
    setFormData({
      ...formData,
      modules: courseDraft.modules.map((module) =>
        module.id === moduleId ? { ...module, ...updates } : module,
      ),
    });
  };

  const updateLesson = (moduleId: string, lessonId: string, updates: Partial<CourseModule['lessons'][number]>) => {
    const courseDraft = normalizeCourseDraft(formData as CourseFormData);
    setFormData({
      ...formData,
      modules: courseDraft.modules.map((module) =>
        module.id === moduleId
          ? {
              ...module,
              lessons: module.lessons.map((lesson) =>
                lesson.id === lessonId ? { ...lesson, ...updates } : lesson,
              ),
            }
          : module,
      ),
    });
  };

  const addCourseModule = () => {
    const courseDraft = normalizeCourseDraft(formData as CourseFormData);
    setFormData({
      ...formData,
      modules: [...courseDraft.modules, createDefaultCourseModule(`Module ${courseDraft.modules.length + 1}`)],
    });
  };

  const addLesson = (moduleId: string) => {
    const courseDraft = normalizeCourseDraft(formData as CourseFormData);
    setFormData({
      ...formData,
      modules: courseDraft.modules.map((module) =>
        module.id === moduleId
          ? {
              ...module,
              lessons: [
                ...module.lessons,
                {
                  id: makeId('lesson'),
                  title: `Lesson ${module.lessons.length + 1}`,
                  type: 'article',
                  duration: '10 min',
                  content: '',
                  resources: [],
                },
              ],
            }
          : module,
      ),
    });
  };

  const updateQuizQuestion = (
    moduleId: string,
    lessonId: string,
    questionIndex: number,
    updates: Partial<{ question: string; options: string[]; answer: string }>,
  ) => {
    const courseDraft = normalizeCourseDraft(formData as CourseFormData);
    setFormData({
      ...formData,
      modules: courseDraft.modules.map((module) =>
        module.id === moduleId
          ? {
              ...module,
              lessons: module.lessons.map((lesson) => {
                if (lesson.id !== lessonId) return lesson;
                const quizQuestions = lesson.quizQuestions?.length
                  ? lesson.quizQuestions
                  : [{ question: '', options: ['', '', '', ''], answer: '' }];
                return {
                  ...lesson,
                  quizQuestions: quizQuestions.map((question, index) =>
                    index === questionIndex ? { ...question, ...updates } : question,
                  ),
                };
              }),
            }
          : module,
      ),
    });
  };

  const updateQuizOption = (moduleId: string, lessonId: string, questionIndex: number, optionIndex: number, value: string) => {
    const lesson = normalizeCourseDraft(formData as CourseFormData)
      .modules.find((module) => module.id === moduleId)
      ?.lessons.find((entry) => entry.id === lessonId);
    const question = lesson?.quizQuestions?.[questionIndex] || { question: '', options: ['', '', '', ''], answer: '' };
    const options = [...(question.options?.length ? question.options : ['', '', '', ''])];
    options[optionIndex] = value;
    updateQuizQuestion(moduleId, lessonId, questionIndex, {
      options,
      answer: question.answer === question.options?.[optionIndex] ? value : question.answer,
    });
  };

  const addQuizQuestion = (moduleId: string, lessonId: string) => {
    const courseDraft = normalizeCourseDraft(formData as CourseFormData);
    setFormData({
      ...formData,
      modules: courseDraft.modules.map((module) =>
        module.id === moduleId
          ? {
              ...module,
              lessons: module.lessons.map((lesson) =>
                lesson.id === lessonId
                  ? {
                      ...lesson,
                      quizQuestions: [
                        ...(lesson.quizQuestions || []),
                        { question: '', options: ['', '', '', ''], answer: '' },
                      ],
                    }
                  : lesson,
              ),
            }
          : module,
      ),
    });
  };

  const handleLessonFileUpload = async (
    event: React.ChangeEvent<HTMLInputElement>,
    moduleId: string,
    lessonId: string,
    target: 'video' | 'resource',
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const media = await uploadMedia(file, {
      targetKey: `${target}-${lessonId}`,
      mediaType: target === 'video' ? 'video' : 'resource',
      lessonId,
    }).catch(() => null);
    if (!media) return;

    if (target === 'video') {
      updateLesson(moduleId, lessonId, {
        videoUrl: media.url,
        resources: [{ name: media.name, url: media.url, type: media.type, size: media.size }],
      });
      return;
    }

    const courseDraft = normalizeCourseDraft(formData as CourseFormData);
    const lesson = courseDraft.modules
      .find((module) => module.id === moduleId)
      ?.lessons.find((entry) => entry.id === lessonId);
    updateLesson(moduleId, lessonId, {
      resources: [...(lesson?.resources || []), { name: media.name, url: media.url, type: media.type, size: media.size }],
    });
  };

  const applyWritingFormat = (moduleId: string, lessonId: string, marker: 'bold' | 'italic' | 'heading' | 'list') => {
    const lesson = normalizeCourseDraft(formData as CourseFormData)
      .modules.find((module) => module.id === moduleId)
      ?.lessons.find((entry) => entry.id === lessonId);
    const current = lesson?.content || '';
    const insertions = {
      bold: `${current}${current ? '\n' : ''}**Bold text**`,
      italic: `${current}${current ? '\n' : ''}_Italic text_`,
      heading: `${current}${current ? '\n' : ''}## Section heading`,
      list: `${current}${current ? '\n' : ''}- List item`,
    };
    updateLesson(moduleId, lessonId, { content: insertions[marker] });
  };

  const renderLessonTypeFields = (moduleId: string, lesson: CourseModule['lessons'][number]) => {
    const fieldLabelClass = 'mb-2 block text-xs font-semibold uppercase tracking-[0.12em] text-[#7890A5]';
    const lessonType = lesson.type || 'article';
    const resources = lesson.resources || [];

    if (lessonType === 'video') {
      return (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={fieldLabelClass}>Video Title</label>
              <Input className={inputClass} value={lesson.title} onChange={(e) => updateLesson(moduleId, lesson.id, { title: e.target.value })} placeholder="Video title" />
            </div>
            <div>
              <label className={fieldLabelClass}>Video Duration</label>
              <Input className={inputClass} value={lesson.duration || ''} onChange={(e) => updateLesson(moduleId, lesson.id, { duration: e.target.value })} placeholder="12 min" />
            </div>
          </div>
          <div>
            <label className={fieldLabelClass}>Video Description</label>
            <textarea className="min-h-24 w-full rounded-2xl border border-[#D8E6F2] bg-white px-3 py-3 text-sm text-[#173B57] outline-none focus:border-[#8DB7DF] focus:ring-2 focus:ring-[#D8E6F2]" value={lesson.content || ''} onChange={(e) => updateLesson(moduleId, lesson.id, { content: e.target.value })} placeholder="Explain what learners will watch and what they should pay attention to." />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={fieldLabelClass}>Upload Video</label>
              <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#C9DCEB] bg-white px-4 py-5 text-center text-sm text-[#4C667D] transition hover:border-[#8DB7DF] hover:bg-[#F7FBFE]">
                <Upload className="h-5 w-5 text-[#6D50D8]" />
                Choose video file
                <input type="file" accept="video/*" className="hidden" onChange={(event) => handleLessonFileUpload(event, moduleId, lesson.id, 'video')} />
              </label>
              {renderUploadProgress(`video-${lesson.id}`)}
            </div>
            <div>
              <label className={fieldLabelClass}>Video URL</label>
              <Input className={inputClass} value={lesson.videoUrl || ''} onChange={(e) => updateLesson(moduleId, lesson.id, { videoUrl: e.target.value })} placeholder="https://..." />
              <p className="mt-2 text-xs text-[#688096]">Use a hosted video, private LMS link, or uploaded preview URL.</p>
            </div>
          </div>
          {lesson.videoUrl && (
            <div className="rounded-2xl border border-[#D8E6F2] bg-white p-4">
              <div className="mb-3 flex items-center gap-2 text-sm font-medium text-[#173B57]">
                <Eye className="h-4 w-4 text-[#2E63C3]" />
                Preview
              </div>
              <VideoPreview src={lesson.videoUrl} className="max-h-56 w-full rounded-xl bg-slate-950" />
            </div>
          )}
        </div>
      );
    }

    if (lessonType === 'quiz') {
      const quizQuestions = lesson.quizQuestions?.length
        ? lesson.quizQuestions
        : [{ question: '', options: ['', '', '', ''], answer: '' }];
      return (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-[1fr_150px_150px]">
            <div>
              <label className={fieldLabelClass}>Quiz Title</label>
              <Input className={inputClass} value={lesson.title} onChange={(e) => updateLesson(moduleId, lesson.id, { title: e.target.value })} placeholder="Quiz title" />
            </div>
            <div>
              <label className={fieldLabelClass}>Passing Score</label>
              <Input className={inputClass} type="number" min="0" max="100" value={lesson.passingScore ?? 70} onChange={(e) => updateLesson(moduleId, lesson.id, { passingScore: Number(e.target.value) })} />
            </div>
            <div>
              <label className={fieldLabelClass}>Time Limit</label>
              <Input className={inputClass} value={lesson.timeLimit || ''} onChange={(e) => updateLesson(moduleId, lesson.id, { timeLimit: e.target.value })} placeholder="15 min" />
            </div>
          </div>
          <div className="space-y-4 divide-y divide-[#E3ECF4] rounded-2xl border border-[#D8E6F2] bg-white p-4">
            {quizQuestions.map((question, questionIndex) => (
              <div key={`${lesson.id}-question-${questionIndex}`} className="space-y-3 pt-4 first:pt-0">
                <label className={fieldLabelClass}>Question {questionIndex + 1}</label>
                <Input className={inputClass} value={question.question} onChange={(e) => updateQuizQuestion(moduleId, lesson.id, questionIndex, { question: e.target.value })} placeholder="Write the question" />
                <div className="grid gap-3 sm:grid-cols-2">
                  {(question.options?.length ? question.options : ['', '', '', '']).map((option, optionIndex) => (
                    <div key={`${lesson.id}-question-${questionIndex}-option-${optionIndex}`}>
                      <label className="mb-1 block text-xs text-[#688096]">Option {optionIndex + 1}</label>
                      <Input className={inputClass} value={option} onChange={(e) => updateQuizOption(moduleId, lesson.id, questionIndex, optionIndex, e.target.value)} placeholder={`Choice ${optionIndex + 1}`} />
                    </div>
                  ))}
                </div>
                <div>
                  <label className={fieldLabelClass}>Correct Answer</label>
                  <select className={selectClass} value={question.answer} onChange={(e) => updateQuizQuestion(moduleId, lesson.id, questionIndex, { answer: e.target.value })}>
                    <option value="">Select correct answer</option>
                    {(question.options || []).filter(Boolean).map((option, optionIndex) => (
                      <option key={`${lesson.id}-answer-${questionIndex}-${optionIndex}`} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
          <Button type="button" variant="outline" onClick={() => addQuizQuestion(moduleId, lesson.id)} className="h-10 rounded-xl border-[#D8E6F2]">
            <Plus className="mr-2 h-4 w-4" />
            Add Question
          </Button>
        </div>
      );
    }

    if (lessonType === 'assignment') {
      return (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
            <div>
              <label className={fieldLabelClass}>Assignment Title</label>
              <Input className={inputClass} value={lesson.title} onChange={(e) => updateLesson(moduleId, lesson.id, { title: e.target.value })} placeholder="Assignment title" />
            </div>
            <div>
              <label className={fieldLabelClass}>Due Date</label>
              <Input className={inputClass} type="date" value={lesson.dueDate || ''} onChange={(e) => updateLesson(moduleId, lesson.id, { dueDate: e.target.value })} />
            </div>
          </div>
          <div>
            <label className={fieldLabelClass}>Description</label>
            <textarea className="min-h-32 w-full rounded-2xl border border-[#D8E6F2] bg-white px-3 py-3 text-sm text-[#173B57] outline-none focus:border-[#8DB7DF] focus:ring-2 focus:ring-[#D8E6F2]" value={lesson.assignmentPrompt || ''} onChange={(e) => updateLesson(moduleId, lesson.id, { assignmentPrompt: e.target.value })} placeholder="Describe the task, submission requirements, and grading expectations." />
          </div>
          <div>
            <label className={fieldLabelClass}>File Upload</label>
            <label className="flex min-h-20 cursor-pointer items-center justify-center gap-3 rounded-2xl border border-dashed border-[#C9DCEB] bg-white px-4 py-4 text-sm text-[#4C667D] transition hover:border-[#8DB7DF] hover:bg-[#F7FBFE]">
              <File className="h-5 w-5 text-[#2E63C3]" />
              Attach assignment brief or template
              <input type="file" className="hidden" onChange={(event) => handleLessonFileUpload(event, moduleId, lesson.id, 'resource')} />
            </label>
            {renderUploadProgress(`resource-${lesson.id}`)}
          </div>
        </div>
      );
    }

    if (lessonType === 'resource') {
      return (
        <div className="space-y-5">
          <div>
            <label className={fieldLabelClass}>Resource Title</label>
            <Input className={inputClass} value={lesson.title} onChange={(e) => updateLesson(moduleId, lesson.id, { title: e.target.value })} placeholder="Downloadable resources" />
          </div>
          <label className="flex min-h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#C9DCEB] bg-white px-4 py-5 text-center text-sm text-[#4C667D] transition hover:border-[#8DB7DF] hover:bg-[#F7FBFE]">
            <Download className="h-5 w-5 text-[#18A96B]" />
            Add PDFs, documents, spreadsheets, or slides
            <input type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv" className="hidden" onChange={(event) => handleLessonFileUpload(event, moduleId, lesson.id, 'resource')} />
          </label>
          {renderUploadProgress(`resource-${lesson.id}`)}
          {resources.length > 0 && (
            <div className="divide-y divide-[#E3ECF4] rounded-2xl border border-[#D8E6F2] bg-white">
              {resources.map((resource, index) => (
                <div key={`${lesson.id}-resource-${index}`} className="flex items-center justify-between gap-3 px-4 py-3 text-sm text-[#4C667D]">
                  <span className="min-w-0 truncate">{resource.name}</span>
                  <Badge variant="outline">Download</Badge>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="space-y-5">
        <div>
          <label className={fieldLabelClass}>Writing Title</label>
          <Input className={inputClass} value={lesson.title} onChange={(e) => updateLesson(moduleId, lesson.id, { title: e.target.value })} placeholder="Reading or writing lesson title" />
        </div>
        <div className="rounded-2xl border border-[#D8E6F2] bg-white">
          <div className="flex flex-wrap gap-2 border-b border-[#E3ECF4] px-3 py-2">
            {[
              { key: 'heading', label: 'H' },
              { key: 'bold', label: 'B' },
              { key: 'italic', label: 'I' },
              { key: 'list', label: 'List' },
            ].map((tool) => (
              <Button key={tool.key} type="button" variant="ghost" onClick={() => applyWritingFormat(moduleId, lesson.id, tool.key as 'bold' | 'italic' | 'heading' | 'list')} className="h-8 rounded-lg px-3 text-sm text-[#2F516A]">
                {tool.label}
              </Button>
            ))}
          </div>
          <textarea className="min-h-44 w-full border-0 bg-white px-4 py-3 text-sm leading-7 text-[#173B57] outline-none" value={lesson.content || ''} onChange={(e) => updateLesson(moduleId, lesson.id, { content: e.target.value })} placeholder="Write lesson notes, instructions, examples, or reading content." />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={fieldLabelClass}>Attachments and Resources</label>
            <label className="flex min-h-20 cursor-pointer items-center justify-center gap-3 rounded-2xl border border-dashed border-[#C9DCEB] bg-white px-4 py-4 text-sm text-[#4C667D] transition hover:border-[#8DB7DF] hover:bg-[#F7FBFE]">
              <FileText className="h-5 w-5 text-[#2E63C3]" />
              Attach supporting files
              <input type="file" className="hidden" onChange={(event) => handleLessonFileUpload(event, moduleId, lesson.id, 'resource')} />
            </label>
            {renderUploadProgress(`resource-${lesson.id}`)}
          </div>
          <div>
            <label className={fieldLabelClass}>Notes Section</label>
            <textarea className="min-h-20 w-full rounded-2xl border border-[#D8E6F2] bg-white px-3 py-3 text-sm text-[#173B57] outline-none focus:border-[#8DB7DF] focus:ring-2 focus:ring-[#D8E6F2]" value={lesson.assignmentPrompt || ''} onChange={(e) => updateLesson(moduleId, lesson.id, { assignmentPrompt: e.target.value })} placeholder="Internal notes or learner reminders." />
          </div>
        </div>
      </div>
    );
  };

  const validateForm = () => {
    if (!formData.title?.trim()) {
      toast.warning(type === 'job' ? 'Please enter the job title.' : 'Please enter the course title.', 'Missing Title');
      return false;
    }

    if (!formData.description?.trim()) {
      toast.warning('Please enter a description.', 'Missing Description');
      return false;
    }

    if (type === 'job') {
      if (!formData.company?.trim()) {
        toast.warning('Please enter a company name.', 'Missing Company');
        return false;
      }

      if (!formData.location?.trim()) {
        toast.warning('Please enter a location.', 'Missing Location');
        return false;
      }
    }

    if (type === 'course') {
      const courseDraft = normalizeCourseDraft(formData as CourseFormData);
      if (!courseDraft.duration.trim()) {
        toast.warning('Please enter a duration.', 'Missing Duration');
        return false;
      }
      if (!courseDraft.modules.length || courseDraft.modules.some((module) => !module.title.trim() || !module.lessons.length)) {
        toast.warning('Each course needs at least one titled module with one lesson.', 'Curriculum Required');
        return false;
      }
      if (courseDraft.pricing.price < 0) {
        toast.warning('Course price cannot be negative.', 'Invalid Price');
        return false;
      }
    }

    return true;
  };

  const validateCourseMediaBeforeSave = async (courseDraft: CourseFormData) => {
    const mediaEntries = [
      courseDraft.thumbnailUrl ? { label: 'course thumbnail', url: courseDraft.thumbnailUrl } : null,
      courseDraft.videoUrl ? { label: 'course video', url: courseDraft.videoUrl } : null,
      ...(courseDraft.materials || []).map((material) => ({ label: material.name || 'course material', url: material.url })),
      ...courseDraft.modules.flatMap((module) =>
        module.lessons.flatMap((lesson) => [
          lesson.videoUrl ? { label: `${lesson.title} video`, url: lesson.videoUrl } : null,
          ...(lesson.resources || []).map((resource) => ({ label: `${lesson.title} resource`, url: resource.url })),
        ]),
      ),
    ].filter(Boolean) as Array<{ label: string; url?: string }>;

    for (const entry of mediaEntries) {
      if (!entry.url || !isCourseStorageUrl(entry.url)) continue;
      try {
        await verifyCourseMediaExists(entry.url);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Media object was not found in Supabase Storage.';
        toast.error(`${entry.label}: ${message}. Re-upload this file before saving.`, 'Missing Media File');
        return false;
      }
    }

    return true;
  };

  const submitForm = async () => {
    if (!validateForm()) return;
    if (type === 'course') {
      const normalizedCourse = normalizeCourseDraft({
        ...(formData as CourseFormData),
        prerequisites: parseCommaList(coursePrerequisitesText),
        learningObjectives: courseObjectivesText
          .split('\n')
          .map((item) => item.trim())
          .filter(Boolean),
      });
      if (!(await validateCourseMediaBeforeSave(normalizedCourse))) return;
      onSave(normalizedCourse);
      return;
    }

    onSave({
      ...formData,
      requiredSkills: type === 'job' ? parseCommaList(requiredSkillsText) : formData.requiredSkills,
      preferredSkills: type === 'job' ? parseCommaList(preferredSkillsText) : formData.preferredSkills,
      requiredLanguages: type === 'job' ? parseCommaList(requiredLanguagesText) : formData.requiredLanguages,
      category: type === 'job' ? parseCommaList(categoryText) : formData.category,
      trainingRequirements: type === 'job' ? parseCommaList(trainingRequirementsText) : formData.trainingRequirements,
      preferredBadges: type === 'job' ? parseCommaList(preferredBadgesText) : formData.preferredBadges,
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitForm();
  };

  const inputClass =
    'h-11 rounded-2xl border-[#D8E6F2] bg-white text-[#173B57] shadow-none transition focus-visible:border-[#8DB7DF] focus-visible:ring-[#D8E6F2]';
  const selectClass =
    'h-11 w-full rounded-2xl border border-[#D8E6F2] bg-white px-3 text-sm text-[#173B57] shadow-none outline-none transition focus:border-[#8DB7DF] focus:ring-2 focus:ring-[#D8E6F2]';
  const sectionClass = 'space-y-4 border-b border-[#E8F0F7] pb-5 last:border-b-0';

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/25 p-3 backdrop-blur-sm sm:p-6">
      <div className="mx-auto flex min-h-full max-w-3xl items-center justify-center">
        <div className="max-h-[calc(100vh-1.5rem)] w-full overflow-hidden rounded-[24px] border border-[#D8E6F2] bg-white shadow-[0_24px_80px_rgba(15,23,42,0.18)] sm:max-h-[calc(100vh-3rem)]">
          <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-[#E8F0F7] bg-white px-5 py-5 sm:px-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#8BA0B3]">
                {type === 'job' ? 'Opportunity' : 'Learning'}
              </p>
              <h2 className="mt-1 text-2xl font-semibold tracking-tight text-[#173B57]">
                {item ? 'Edit' : 'Add'} {type === 'job' ? 'Job' : 'Course'}
              </h2>
              <p className="mt-1 text-sm text-[#688096]">
                {type === 'job'
                  ? 'Create a clear opportunity profile for matching and applications.'
                  : 'Publish learning content for the platform catalog.'}
              </p>
            </div>
            <Button type="button" variant="ghost" onClick={onClose} className="h-9 w-9 shrink-0 rounded-full p-0 text-[#688096] hover:bg-[#F1F6FF]">
              <X className="h-5 w-5" />
            </Button>
          </div>

          <form onSubmit={handleSubmit} className="max-h-[calc(100vh-9.5rem)] space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
          {type === 'job' && (
            <>
            <section className={sectionClass}>
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-base font-semibold text-[#173B57]">Core details</h3>
                  <p className="text-sm text-[#688096]">The basic information applicants see first.</p>
                </div>
                <span className="w-fit rounded-full bg-[#F1F6FF] px-3 py-1 text-xs font-medium text-[#2E63C3]">
                  Required
                </span>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-2 block text-sm font-medium text-slate-700">Job Title</label>
                <Input
                  className={inputClass}
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  placeholder="Frontend Developer, Tailoring Apprentice, Kitchen Assistant"
                  required
                />
              </div>
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">Company</label>
                <Input
                  className={inputClass}
                  value={formData.company}
                  onChange={(e) => setFormData({ ...formData, company: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">Location</label>
                <Input
                  className={inputClass}
                  value={formData.location}
                  onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                  required
                />
              </div>
              </div>
            </section>

            <section className={sectionClass}>
              <div>
                <h3 className="text-base font-semibold text-[#173B57]">Matching criteria</h3>
                <p className="text-sm text-[#688096]">Used by the recommendation engine and applicant filters.</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">Required Skills</label>
                <Input
                  className={inputClass}
                  value={requiredSkillsText}
                  onChange={(e) => setRequiredSkillsText(e.target.value)}
                  placeholder="HTML/CSS, JavaScript, Customer Service"
                />
              </div>
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">Preferred Skills</label>
                <Input
                  className={inputClass}
                  value={preferredSkillsText}
                  onChange={(e) => setPreferredSkillsText(e.target.value)}
                  placeholder="Git, React, Food Hygiene"
                />
              </div>
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">Required Languages</label>
                <Input
                  className={inputClass}
                  value={requiredLanguagesText}
                  onChange={(e) => setRequiredLanguagesText(e.target.value)}
                  placeholder="English, German"
                />
              </div>
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">Categories / Sectors</label>
                <Input
                  className={inputClass}
                  value={categoryText}
                  onChange={(e) => setCategoryText(e.target.value)}
                  placeholder="IT & Tech, Apprenticeship"
                />
              </div>
              </div>
            </section>

            <section className={sectionClass}>
              <div>
                <h3 className="text-base font-semibold text-[#173B57]">Role settings</h3>
                <p className="text-sm text-[#688096]">Define work model, experience, and optional credentials.</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">Work Mode</label>
                  <select
                    value={formData.workMode || 'onsite'}
                    onChange={(e) => setFormData({ ...formData, workMode: e.target.value })}
                    className={selectClass}
                  >
                    <option value="onsite">Onsite</option>
                    <option value="hybrid">Hybrid</option>
                    <option value="remote">Remote</option>
                  </select>
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">Minimum Experience</label>
                  <Input
                    className={inputClass}
                    type="number"
                    min="0"
                    value={formData.minimumExperience ?? 0}
                    onChange={(e) => setFormData({ ...formData, minimumExperience: Number(e.target.value) })}
                  />
                </div>
              </div>
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">Training Requirements</label>
                <Input
                  className={inputClass}
                  value={trainingRequirementsText}
                  onChange={(e) => setTrainingRequirementsText(e.target.value)}
                  placeholder="Web Development Basics, Food Safety & Hygiene"
                />
              </div>
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">Preferred Badges / Certificates</label>
                <Input
                  className={inputClass}
                  value={preferredBadgesText}
                  onChange={(e) => setPreferredBadgesText(e.target.value)}
                  placeholder="Web Developer, Food Safety Certified"
                />
              </div>
              <div className="flex items-center gap-2 rounded-2xl border border-[#D8E6F2] bg-[#F9FCFF] px-4 py-3">
                <input
                  type="checkbox"
                  id="locationIsMandatory"
                  checked={Boolean(formData.locationIsMandatory)}
                  onChange={(e) => setFormData({ ...formData, locationIsMandatory: e.target.checked })}
                />
                <label htmlFor="locationIsMandatory" className="text-sm text-slate-700">Require exact location match</label>
              </div>
            </section>
            </>
          )}

          {type === 'course' && (
            <section className={sectionClass}>
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-base font-semibold text-[#173B57]">Course details</h3>
                  <p className="text-sm text-[#688096]">Core learning information and materials.</p>
                </div>
                <span className="w-fit rounded-full bg-[#F1F6FF] px-3 py-1 text-xs font-medium text-[#2E63C3]">Learning content</span>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">Course Title</label>
                  <Input
                    className={inputClass}
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    placeholder="Web Development Basics, Customer Service Excellence"
                    required
                  />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">Category</label>
                  <Input
                    className={inputClass}
                    value={formData.category || ''}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    placeholder="Digital Skills, Language, Career Readiness"
                  />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">Level</label>
                  <select
                    value={formData.level || 'beginner'}
                    onChange={(e) => setFormData({ ...formData, level: e.target.value })}
                    className={selectClass}
                  >
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                    <option value="all-levels">All levels</option>
                  </select>
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">Duration</label>
                  <Input
                    className={inputClass}
                    value={formData.duration}
                    onChange={(e) => setFormData({ ...formData, duration: e.target.value })}
                    placeholder="e.g., 2 hours"
                    required
                  />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">Issuing Organization</label>
                  <Input
                    className={inputClass}
                    value={formData.issuer || ''}
                    onChange={(e) => setFormData({ ...formData, issuer: e.target.value })}
                    placeholder="ProMatchAI Learning Center"
                  />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">Certificate Name</label>
                  <Input
                    className={inputClass}
                    value={formData.certificateName || ''}
                    onChange={(e) => setFormData({ ...formData, certificateName: e.target.value })}
                    placeholder="Certificate of Completion"
                  />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">Thumbnail URL</label>
                  <Input
                    className={inputClass}
                    value={formData.thumbnailUrl || ''}
                    onChange={(e) => setFormData({ ...formData, thumbnailUrl: e.target.value })}
                    placeholder="https://..."
                  />
                  <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-[#B9D8EE] bg-[#F9FCFF] px-4 py-3 text-sm font-medium text-[#2E63C3] transition-colors hover:bg-[#F4FAFF]">
                    <Upload className="h-4 w-4" />
                    Upload thumbnail image
                    <input type="file" accept="image/*" className="hidden" onChange={handleThumbnailUpload} />
                  </label>
                  {renderUploadProgress('course-thumbnail')}
                  {formData.thumbnailUrl && (
                    <div className="mt-3 overflow-hidden rounded-2xl border border-[#D8E6F2] bg-[#F8FBFE]">
                      <img
                        src={isCourseStorageUrl(formData.thumbnailUrl) ? '' : formData.thumbnailUrl}
                        alt="Course thumbnail preview"
                        className={`h-28 w-full object-cover ${isCourseStorageUrl(formData.thumbnailUrl) ? 'hidden' : ''}`}
                      />
                      <p className="px-3 py-2 text-xs text-green-700">
                        {isCourseStorageUrl(formData.thumbnailUrl) ? 'Thumbnail uploaded to Supabase Storage' : 'Thumbnail preview'}
                      </p>
                    </div>
                  )}
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">Instructor Name</label>
                  <Input
                    className={inputClass}
                    value={formData.instructor?.name || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        instructor: { ...normalizeCourseDraft(formData as CourseFormData).instructor, name: e.target.value },
                      })
                    }
                    placeholder="Instructor or organization lead"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">Prerequisites</label>
                  <Input
                    className={inputClass}
                    value={coursePrerequisitesText}
                    onChange={(e) => setCoursePrerequisitesText(e.target.value)}
                    placeholder="Basic English, Computer access"
                  />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">Price and Currency</label>
                  <div className="grid grid-cols-[1fr_90px] gap-2">
                    <Input
                      className={inputClass}
                      type="number"
                      min="0"
                      step="0.01"
                      value={normalizeCourseDraft(formData as CourseFormData).pricing.price}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          pricing: { ...normalizeCourseDraft(formData as CourseFormData).pricing, price: Number(e.target.value) },
                        })
                      }
                    />
                    <Input
                      className={inputClass}
                      value={normalizeCourseDraft(formData as CourseFormData).pricing.currency}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          pricing: { ...normalizeCourseDraft(formData as CourseFormData).pricing, currency: e.target.value.toUpperCase() },
                        })
                      }
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">Learning Objectives</label>
                <textarea
                  className="min-h-24 w-full rounded-2xl border border-[#D8E6F2] bg-white px-3 py-3 text-sm text-[#173B57] shadow-none outline-none transition focus:border-[#8DB7DF] focus:ring-2 focus:ring-[#D8E6F2]"
                  value={courseObjectivesText}
                  onChange={(e) => setCourseObjectivesText(e.target.value)}
                  placeholder={'Build a portfolio-ready app\nUnderstand workplace vocabulary\nComplete a final assessment'}
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="flex items-center gap-2 rounded-2xl border border-[#D8E6F2] bg-[#F9FCFF] px-4 py-3 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={normalizeCourseDraft(formData as CourseFormData).pricing.isFreeForRefugees}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        pricing: { ...normalizeCourseDraft(formData as CourseFormData).pricing, isFreeForRefugees: e.target.checked },
                      })
                    }
                  />
                  Free for verified refugees
                </label>
                <label className="flex items-center gap-2 rounded-2xl border border-[#D8E6F2] bg-[#F9FCFF] px-4 py-3 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={Boolean(formData.discussionEnabled)}
                    onChange={(e) => setFormData({ ...formData, discussionEnabled: e.target.checked })}
                  />
                  Discussion enabled
                </label>
                <label className="flex items-center gap-2 rounded-2xl border border-[#D8E6F2] bg-[#F9FCFF] px-4 py-3 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={Boolean(formData.certificateEnabled)}
                    onChange={(e) => setFormData({ ...formData, certificateEnabled: e.target.checked })}
                  />
                  Certificate enabled
                </label>
              </div>

              <div className="space-y-5 rounded-2xl border border-[#D8E6F2] bg-[#F9FCFF] p-5">
                <div className="flex flex-col gap-3 border-b border-[#E3ECF4] pb-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h4 className="text-base font-semibold text-[#173B57]">Modules and Lessons</h4>
                    <p className="mt-1 max-w-2xl text-sm leading-6 text-[#688096]">
                      Build the curriculum in sections. Each lesson opens a dedicated authoring area based on its content type.
                    </p>
                  </div>
                  <Button type="button" variant="outline" onClick={addCourseModule} className="h-10 rounded-xl border-[#D8E6F2] bg-white">
                    <Plus className="mr-2 h-4 w-4" />
                    Module
                  </Button>
                </div>
                <div className="space-y-6">
                  {normalizeCourseDraft(formData as CourseFormData).modules.map((module, moduleIndex) => (
                    <section key={module.id} className="rounded-2xl border border-[#E2ECF5] bg-white">
                      <div className="grid gap-3 border-b border-[#E8F0F7] px-4 py-4 sm:grid-cols-[92px_1fr] sm:items-center">
                        <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#8BA0B3]">
                          Module {moduleIndex + 1}
                        </div>
                        <Input
                          className="h-11 rounded-xl border-[#D8E6F2] bg-white text-[#173B57] shadow-none"
                          value={module.title}
                          onChange={(e) => updateModule(module.id, { title: e.target.value })}
                          placeholder={`Module ${moduleIndex + 1} title`}
                        />
                      </div>

                      <div className="divide-y divide-[#E8F0F7]">
                        {module.lessons.map((lesson, lessonIndex) => (
                          <section key={lesson.id} className="px-4 py-5">
                            <div className="grid gap-3 sm:grid-cols-[92px_1fr_160px_110px] sm:items-center">
                              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#8BA0B3]">
                                Lesson {lessonIndex + 1}
                              </div>
                              <Input
                                className="h-11 rounded-xl border-[#D8E6F2] bg-white text-[#173B57] shadow-none"
                                value={lesson.title}
                                onChange={(e) => updateLesson(module.id, lesson.id, { title: e.target.value })}
                                placeholder="Lesson title"
                              />
                              <select
                                value={lesson.type}
                                onChange={(e) => updateLesson(module.id, lesson.id, { type: e.target.value as any })}
                                className="h-11 w-full rounded-xl border border-[#D8E6F2] bg-white px-3 text-sm text-[#173B57] shadow-none outline-none transition focus:border-[#8DB7DF] focus:ring-2 focus:ring-[#D8E6F2]"
                              >
                                <option value="article">Writing</option>
                                <option value="video">Video</option>
                                <option value="quiz">Quiz</option>
                                <option value="assignment">Assignment</option>
                                <option value="resource">Resource</option>
                              </select>
                              <Input
                                className="h-11 rounded-xl border-[#D8E6F2] bg-white text-[#173B57] shadow-none"
                                value={lesson.duration || ''}
                                onChange={(e) => updateLesson(module.id, lesson.id, { duration: e.target.value })}
                                placeholder="10 min"
                              />
                            </div>
                            <div className="mt-5 rounded-2xl bg-[#F8FBFE] p-4 sm:p-5">
                              {renderLessonTypeFields(module.id, lesson)}
                            </div>
                          </section>
                        ))}
                      </div>

                      <div className="border-t border-[#E8F0F7] px-4 py-3">
                        <Button type="button" variant="ghost" onClick={() => addLesson(module.id)} className="h-10 rounded-xl text-[#2E63C3]">
                          <Plus className="mr-2 h-4 w-4" />
                          Add Lesson
                        </Button>
                      </div>
                    </section>
                  ))}
                </div>
              </div>

              {/* Video Upload */}
              <div className="rounded-2xl border border-dashed border-[#D8E6F2] bg-[#F9FCFF] p-4">
                <div className="flex items-center gap-3 mb-2">
                  <Video className="w-5 h-5 text-purple-600" />
                  <label className="block text-sm font-medium text-slate-700">Course Video</label>
                </div>
                <input
                  type="file"
                  accept="video/*"
                  onChange={(e) => handleFileUpload(e, 'video')}
                  className="text-sm text-[#4C667D]"
                />
                {renderUploadProgress('course-video')}
                {formData.videoUrl && (
                  <p className="mt-2 text-xs text-green-600">Video uploaded to Supabase Storage</p>
                )}
              </div>

              {/* Materials Upload */}
              <div className="rounded-2xl border border-dashed border-[#D8E6F2] bg-[#F9FCFF] p-4">
                <div className="flex items-center gap-3 mb-2">
                  <File className="w-5 h-5 text-blue-600" />
                  <label className="block text-sm font-medium text-slate-700">Course Materials (PDFs, Documents)</label>
                </div>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,.ppt,.pptx"
                  onChange={(e) => handleFileUpload(e, 'material')}
                  className="text-sm text-[#4C667D]"
                />
                {renderUploadProgress('course-material')}
                {formData.materials && formData.materials.length > 0 && (
                  <div className="mt-3 space-y-1">
                    {formData.materials.map((material: { name: string; url: string }, index: number) => (
                      <p key={index} className="text-xs text-green-600">
                        {material.name}
                      </p>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 rounded-2xl border border-[#D8E6F2] bg-[#F9FCFF] px-4 py-3">
                <input
                  type="checkbox"
                  id="offlineAvailable"
                  checked={formData.offlineAvailable}
                  onChange={(e) => setFormData({ ...formData, offlineAvailable: e.target.checked })}
                />
                <label htmlFor="offlineAvailable" className="text-sm text-slate-700">Make available offline</label>
              </div>
            </section>
          )}

          <section className={sectionClass}>
            <div>
              <h3 className="text-base font-semibold text-[#173B57]">Description</h3>
              <p className="text-sm text-[#688096]">
                Add clear responsibilities, expectations, and what applicants can learn.
              </p>
            </div>
            <textarea
              className="min-h-28 w-full rounded-2xl border border-[#D8E6F2] bg-white px-3 py-3 text-sm text-[#173B57] shadow-none outline-none transition focus:border-[#8DB7DF] focus:ring-2 focus:ring-[#D8E6F2]"
              rows={4}
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder={type === 'job' ? 'Describe the role, responsibilities, candidate expectations, and application process.' : 'Describe what learners will gain from this course.'}
              required
            />
          </section>

          <div className="sticky bottom-0 -mx-5 flex flex-col-reverse gap-3 border-t border-[#E8F0F7] bg-white px-5 py-4 sm:-mx-6 sm:flex-row sm:justify-end sm:px-6">
            <Button type="button" variant="outline" onClick={onClose} className="h-11 rounded-2xl border-[#D8E6F2] bg-white px-6 text-[#4C667D] hover:bg-[#F9FCFF]">
              Cancel
            </Button>
            <Button type="button" onClick={submitForm} className="h-11 rounded-2xl bg-[linear-gradient(135deg,#ef5b2f_0%,#db2777_100%)] px-7 text-white shadow-[0_12px_28px_rgba(219,39,119,0.22)] hover:opacity-95">
              Save
            </Button>
          </div>
        </form>
        </div>
      </div>
    </div>
  );
}

