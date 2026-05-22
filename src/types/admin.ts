import type { ApplicationStatus, Education, Experience, UserType } from '../App';
import type { ScoreBreakdown } from '../utils/recommendations';

export type AdminTab =
  | 'dashboard'
  | 'users'
  | 'jobs'
  | 'courses'
  | 'applications'
  | 'applicants'
  | 'shortlists'
  | 'organization'
  | 'partners'
  | 'verifications'
  | 'support'
  | 'emails';

export type AdminModalType = 'job' | 'course';

export interface AdminAnalytics {
  totalRefugees: number;
  totalEmployers: number;
  totalJobs: number;
  activeJobs: number;
  totalCourses: number;
  totalApplications: number;
  successfulMatches: number;
}

export interface AdminUser {
  id: string;
  name: string;
  email?: string;
  role?: UserType;
  phone?: string;
  location?: string;
  languages?: string[];
  language?: string;
  userType?: UserType;
  skills: string[];
  learning?: string[];
  training?: string[];
  experience: Experience[];
  education: Education[];
  badges: string[];
  interests?: string[];
  preferredSectors?: string[];
  preferredOpportunityTypes?: string[];
  bio?: string;
  summary?: string;
  workModePreference?: string;
  organizationName?: string;
  organizationDescription?: string;
  organizationLogo?: string;
  organizationBanner?: string;
  organizationRole?: string;
  industry?: string;
  companySize?: string;
  foundedYear?: string;
  website?: string;
  companyCulture?: string;
  mission?: string;
  linkedinUrl?: string;
  opportunityTypes?: string[];
  workModes?: string[];
  hiringAreas?: string;
  preferredSkills?: string | string[];
  profileCompletion?: number;
  trustStatus?: string;
  createdAt?: string;
  updatedAt?: string;
  applications?: AdminApplication[];
}

export interface AdminJob {
  id: string;
  title: string;
  company: string;
  location: string;
  description: string;
  requiredSkills?: string[];
  preferredSkills?: string[];
  requiredLanguages?: string[];
  category?: string[];
  workMode?: string;
  minimumExperience?: number;
  trainingRequirements?: string[];
  preferredBadges?: string[];
  locationIsMandatory?: boolean;
  status?: string;
  matchScore?: number;
  createdAt?: string;
}

export interface CourseMaterial {
  name: string;
  url: string;
  type?: string;
  size?: number;
}

export interface CourseLesson {
  id: string;
  title: string;
  type: 'video' | 'article' | 'quiz' | 'assignment' | 'resource';
  duration?: string;
  content?: string;
  videoUrl?: string;
  resources?: CourseMaterial[];
  assignmentPrompt?: string;
  dueDate?: string;
  passingScore?: number;
  timeLimit?: string;
  quizQuestions?: Array<{
    question: string;
    options: string[];
    answer: string;
  }>;
}

export interface CourseModule {
  id: string;
  title: string;
  description?: string;
  lessons: CourseLesson[];
}

export interface CoursePricing {
  isFreeForRefugees: boolean;
  price: number;
  currency: string;
  discountPercent?: number;
  promotionCode?: string;
}

export interface CourseInstructor {
  name: string;
  title?: string;
  bio?: string;
  avatarUrl?: string;
}

export interface AdminCourse {
  id: string;
  title: string;
  description: string;
  category?: string;
  level?: string;
  duration?: string;
  issuer?: string;
  certificateName?: string;
  thumbnailUrl?: string;
  instructor?: CourseInstructor;
  prerequisites?: string[];
  learningObjectives?: string[];
  modules?: CourseModule[];
  pricing?: CoursePricing;
  discussionEnabled?: boolean;
  certificateEnabled?: boolean;
  status?: string;
  offlineAvailable?: boolean;
  videoUrl?: string;
  materials?: CourseMaterial[];
  createdAt?: string;
}

export interface AdminApplication {
  id: string;
  userId: string;
  jobId: string;
  jobTitle?: string;
  company?: string;
  location?: string;
  status: ApplicationStatus;
  createdAt: string;
  appliedDate?: string;
  introduction?: string;
  coverLetter?: string;
  coverLetterFile?: string;
  coverLetterFileName?: string;
  cv?: string;
  cvFileName?: string;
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
  updatedAt?: string;
  userName?: string;
  userEmail?: string;
  userSkills?: string[];
  requiredSkills?: string[];
  matchScore?: number;
}

export interface ShortlistRecord {
  id: string;
  opportunityId: string;
  opportunityTitle?: string;
  companyName?: string;
  candidateId: string;
  candidateName?: string;
  candidateEmail?: string;
  createdAt: string;
  updatedAt?: string;
  invitedAt?: string;
  invitationNote?: string;
  invitationStatus?: 'interview_scheduled';
  interviewReason?: string;
  interviewProposedAt?: string;
  interviewMode?: 'video' | 'phone' | 'in_person';
  interviewLocation?: string;
  interviewAgreementStatus?: 'pending' | 'accepted' | 'rejected' | 'change_requested';
  interviewRequestedAt?: string;
  interviewRequestedMode?: 'video' | 'phone' | 'in_person';
  interviewRequestedLocation?: string;
  interviewChangeMessage?: string;
  employerId?: string;
}

export interface CandidateRecommendation {
  candidate: AdminUser;
  score: number;
  breakdown: ScoreBreakdown;
}

export interface JobFormData {
  title: string;
  company: string;
  location: string;
  description: string;
  requiredSkills: string[];
  preferredSkills: string[];
  requiredLanguages: string[];
  category: string[];
  workMode: string;
  minimumExperience: number;
  trainingRequirements: string[];
  preferredBadges: string[];
  locationIsMandatory: boolean;
  status: string;
}

export interface CourseFormData {
  title: string;
  description: string;
  category: string;
  level: string;
  duration: string;
  issuer?: string;
  certificateName?: string;
  thumbnailUrl?: string;
  instructor: CourseInstructor;
  prerequisites: string[];
  learningObjectives: string[];
  modules: CourseModule[];
  pricing: CoursePricing;
  discussionEnabled: boolean;
  certificateEnabled: boolean;
  status: string;
  offlineAvailable: boolean;
  videoUrl: string;
  materials: CourseMaterial[];
}

export type EditableAdminItem = AdminJob | AdminCourse;
export type ItemFormData = JobFormData | CourseFormData;
