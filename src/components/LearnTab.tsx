import { useEffect, useMemo, useRef, useState } from 'react';
import { CourseProgress, EarnedCertificate, UserProfile } from '../App';
import {
  BookOpen,
  Award,
  ChevronLeft,
  ChevronRight,
  CheckCircle,
  Clock,
  CreditCard,
  Download,
  FileText,
  Filter,
  MessageCircle,
  Play,
  Search,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { getTranslation } from '../utils/translations';
import { apiFetch } from '../utils/supabase/api';
import { supabase } from '../utils/supabase/client';
import {
  addCourseCompletedNotification,
  addVerificationStatusNotification,
  notifyLocalAdminsOfVerificationRequest,
} from '../utils/notifications';
import { Input } from './ui/input';
import { resolveCourseMediaReference, resolveCourseMediaUrl } from '../utils/courseMediaStorage';

interface LearnTabProps {
  userProfile: UserProfile;
  onCourseComplete: (certificate: EarnedCertificate) => void;
  onUpdateProfile: (profile: UserProfile) => void;
}

interface CourseResource {
  name: string;
  url?: string;
  type?: string;
  size?: number;
}

interface CourseLesson {
  id: string;
  title: string;
  type: 'video' | 'article' | 'quiz' | 'assignment' | 'resource' | string;
  duration?: string;
  content?: string;
  videoUrl?: string;
  resources?: CourseResource[];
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

interface CourseModule {
  id: string;
  title: string;
  description?: string;
  lessons: CourseLesson[];
}

interface Course {
  id: string | number;
  title: string;
  description: string;
  duration: string;
  thumbnail: string;
  category: string;
  downloaded: boolean;
  progress: number;
  badge: string;
  certificateName: string;
  issuer: string;
  videoUrl?: string;
  offlineAvailable?: boolean;
  level?: string;
  thumbnailUrl?: string;
  instructor?: { name?: string; title?: string; bio?: string; avatarUrl?: string };
  prerequisites?: string[];
  learningObjectives?: string[];
  modules?: CourseModule[];
  pricing?: {
    isFreeForRefugees: boolean;
    price: number;
    currency: string;
    discountPercent?: number;
    promotionCode?: string;
  };
  discussionEnabled?: boolean;
  certificateEnabled?: boolean;
  enrollmentStatus?: 'none' | 'pending_verification' | 'pending_payment' | 'active' | 'completed';
}

interface EnrollmentRecord {
  id: string;
  course_id: string;
  status: Course['enrollmentStatus'];
  access_type?: string;
  progress?: number;
  data?: {
    completedLessonIds?: string[];
    activeLessonId?: string;
  };
}

interface VerificationRecord {
  id: string;
  user_id?: string;
  status: string;
  data?: {
    courseId?: string | number | null;
    courseTitle?: string | null;
  };
}

const isUnlockedEnrollmentStatus = (status?: Course['enrollmentStatus']) =>
  status === 'active' || status === 'completed';

const categoryThemes = [
  'from-[#F3F8FF] via-[#E7F0FF] to-[#DCEBFF]',
  'from-[#F5FBFF] via-[#E6F6FF] to-[#D8EEFF]',
  'from-[#F8F7FF] via-[#EEF0FF] to-[#E3E8FF]',
  'from-[#F4FBF8] via-[#E7F7F0] to-[#D7F0E6]',
];

const toSafeCourseProgress = (value: UserProfile['courseProgress']) =>
  value && typeof value === 'object' ? value : {};

const buildCourseVisual = (course: any) => {
  if (typeof course.thumbnail === 'string' && course.thumbnail.trim()) {
    return course.thumbnail;
  }

  const title = String(course.title || '').toLowerCase();
  if (title.includes('web') || title.includes('code') || title.includes('developer')) return '💻';
  if (title.includes('language') || title.includes('english') || title.includes('german')) return '🗣️';
  if (title.includes('network') || title.includes('security')) return '🌐';
  if (title.includes('mobile') || title.includes('app')) return '📱';
  if (title.includes('food') || title.includes('cook')) return '🍽️';
  return '📘';
};

const getProgressPercentFromLessons = (course: any, progressState?: CourseProgress) => {
  const completedLessonIds = Array.isArray(progressState?.completedLessonIds) ? progressState.completedLessonIds : [];
  const modules = Array.isArray(course.modules) ? course.modules : [];
  const lessonCount = modules.reduce((count: number, module: CourseModule) => count + (module.lessons?.length || 0), 0);
  if (lessonCount > 0 && completedLessonIds.length > 0) {
    return Math.min(100, Math.round((completedLessonIds.length / lessonCount) * 100));
  }
  return Number(progressState?.progress ?? course.progress ?? 0);
};

const normalizeCourse = (course: any, courseProgress: Record<string, CourseProgress>): Course => {
  const id = String(course.id ?? `course-${course.title ?? 'unknown'}`);
  const progressState = courseProgress[id];

  return {
    id,
    title: course.title || 'Untitled course',
    description: course.description || 'No description available yet.',
    duration: course.duration || 'Self-paced',
    thumbnail: buildCourseVisual(course),
    category: course.category || 'General',
    downloaded: progressState?.downloaded ?? Boolean(course.downloaded),
    progress: getProgressPercentFromLessons(course, progressState),
    badge: course.badge || course.certificate || 'Course Completed',
    certificateName: course.certificateName || course.badge || course.certificate || course.title || 'Course Certificate',
    issuer: course.issuer || course.provider || course.company || 'ProMatchAI Learning Center',
    videoUrl: course.videoUrl || '',
    offlineAvailable: Boolean(course.offlineAvailable),
    level: course.level || 'beginner',
    thumbnailUrl: course.thumbnailUrl || '',
    instructor: course.instructor || {},
    prerequisites: course.prerequisites || [],
    learningObjectives: course.learningObjectives || [],
    modules: course.modules || [],
    pricing: course.pricing || { isFreeForRefugees: true, price: 0, currency: 'USD' },
    discussionEnabled: course.discussionEnabled ?? true,
    certificateEnabled: course.certificateEnabled ?? true,
    enrollmentStatus: course.enrollmentStatus || 'none',
  };
};

const formatProgressLabel = (progress: number) => {
  if (progress >= 100) return 'Completed';
  if (progress > 0) return 'In progress';
  return 'Ready to start';
};

const getCourseProgressSummary = (course: Course, progressRecord?: CourseProgress) => {
  const lessonCount = getCourseLessons(course).length;
  const completedCount = Array.isArray(progressRecord?.completedLessonIds)
    ? progressRecord.completedLessonIds.length
    : Math.round((course.progress / 100) * lessonCount);

  if (lessonCount > 0) {
    return `${Math.min(completedCount, lessonCount)} of ${lessonCount} lessons`;
  }

  if (progressRecord?.activeLessonId && course.progress < 100) return 'Started';
  return course.progress >= 100 ? 'Course complete' : 'No lesson progress yet';
};

const getCourseMonogram = (course: Course) =>
  course.title
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('') || 'CR';

const CourseThumbnailImage = ({ course, compact }: { course: Course; compact: boolean }) => {
  const thumbnailSource = course.thumbnailUrl || '';
  const [resolvedThumbnail, setResolvedThumbnail] = useState('');

  useEffect(() => {
    let cancelled = false;
    setResolvedThumbnail('');
    if (!thumbnailSource) return;

    resolveCourseMediaUrl(thumbnailSource, { courseId: course.id })
      .then((url) => {
        if (!cancelled) setResolvedThumbnail(url);
      })
      .catch(() => {
        if (!cancelled) setResolvedThumbnail('');
      });

    return () => {
      cancelled = true;
    };
  }, [thumbnailSource, course.id]);

  if (!resolvedThumbnail) return null;

  return (
    <>
      <img
        src={resolvedThumbnail}
        alt={course.title}
        className="absolute inset-0 h-full w-full object-cover"
        loading="lazy"
      />
      <div className={`absolute inset-0 ${compact ? 'bg-gradient-to-t from-slate-950/28 via-transparent to-white/8' : 'bg-gradient-to-r from-white/18 via-transparent to-transparent'}`} />
    </>
  );
};

const getProgressRingStyle = (progress: number) => ({
  background: `conic-gradient(#2B9C8F 0deg ${Math.max(progress, 4) * 3.6}deg, #E6E8CE ${
    Math.max(progress, 4) * 3.6
  }deg 360deg)`,
});

const getCourseLessons = (course: Course) =>
  (course.modules || []).flatMap((module, moduleIndex) =>
    (module.lessons || []).map((lesson, lessonIndex) => ({
      module,
      moduleIndex,
      lesson,
      lessonIndex,
    })),
  );

const getVideoSource = (lesson: CourseLesson) =>
  lesson.videoUrl ||
  lesson.resources?.find((resource) => resource.type?.startsWith('video/'))?.url ||
  '';

const isVolatileInlineMediaUrl = (url?: string | null) =>
  Boolean(
    url?.startsWith('blob:') ||
      url?.startsWith('data:video') ||
      url?.startsWith('data:application') ||
      url?.startsWith('local-media://'),
  );

const sanitizeCourseMedia = (course: any) => ({
  ...course,
  videoUrl: isVolatileInlineMediaUrl(course.videoUrl) ? '' : course.videoUrl,
  materials: (course.materials || []).map((material: CourseResource) => ({
    ...material,
    url: isVolatileInlineMediaUrl(material.url) ? '' : material.url,
  })),
  modules: (course.modules || []).map((module: CourseModule) => ({
    ...module,
    lessons: (module.lessons || []).map((lesson) => ({
      ...lesson,
      videoUrl: isVolatileInlineMediaUrl(lesson.videoUrl) ? '' : lesson.videoUrl,
      resources: (lesson.resources || []).map((resource) => ({
        ...resource,
        url: isVolatileInlineMediaUrl(resource.url) ? '' : resource.url,
      })),
    })),
  })),
});

const sanitizeCoursesMedia = (courses: any[]) => courses.map(sanitizeCourseMedia);

const isMissingVerificationTableError = (error: unknown) => {
  const message = String((error as { message?: string })?.message || error || '').toLowerCase();
  return (
    message.includes('refugee_verifications') &&
    (message.includes('could not find the table') ||
      message.includes('does not exist') ||
      message.includes('schema cache'))
  );
};

export default function LearnTab({ userProfile, onCourseComplete, onUpdateProfile }: LearnTabProps) {
  const [filter, setFilter] = useState<'all' | 'downloaded' | 'inprogress'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [downloading, setDownloading] = useState<string | number | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [pendingEnrollmentCourse, setPendingEnrollmentCourse] = useState<Course | null>(null);
  const [activeLearningCourse, setActiveLearningCourse] = useState<Course | null>(null);
  const [activeModuleIndex, setActiveModuleIndex] = useState(0);
  const [activeLessonIndex, setActiveLessonIndex] = useState(0);
  const [videoState, setVideoState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [resolvedVideoSrc, setResolvedVideoSrc] = useState('');
  const [videoErrorMessage, setVideoErrorMessage] = useState('');
  const [resolvedResourceUrls, setResolvedResourceUrls] = useState<Record<string, string>>({});
  const [quizAnswers, setQuizAnswers] = useState<Record<string, string>>({});
  const [assignmentResponse, setAssignmentResponse] = useState('');
  const [refugeeIdNumber, setRefugeeIdNumber] = useState('');
  const [verificationDocumentName, setVerificationDocumentName] = useState('');
  const [verificationCountry, setVerificationCountry] = useState('');
  const [verificationOrganization, setVerificationOrganization] = useState('');
  const [verificationDetails, setVerificationDetails] = useState('');
  const [verificationComments, setVerificationComments] = useState('');
  const [verificationDocuments, setVerificationDocuments] = useState<CourseResource[]>([]);
  const [paymentPromotionCode, setPaymentPromotionCode] = useState('');
  const [enrollmentBusy, setEnrollmentBusy] = useState(false);
  const [enrollmentNotice, setEnrollmentNotice] = useState('');
  const [approvedVerificationForEnrollment, setApprovedVerificationForEnrollment] = useState<any | null>(null);
  const [verificationCheckBusy, setVerificationCheckBusy] = useState(false);
  const [featuredScrollIndex, setFeaturedScrollIndex] = useState(0);
  const featuredRailRef = useRef<HTMLDivElement | null>(null);

  const t = getTranslation(userProfile.language);
  const filterButtonStyles: Record<'all' | 'downloaded' | 'inprogress', string> = {
    all: 'border-[#2D63F6] bg-[#2D63F6] text-white shadow-sm',
    downloaded: 'border-[#16A34A] bg-[#16A34A] text-white shadow-sm',
    inprogress: 'border-[#F59E0B] bg-[#F59E0B] text-white shadow-sm',
  };

  const persistCourseProgressRecord = async (
    courseId: string | number,
    patch: Partial<CourseProgress>,
  ) => {
    const courseKey = String(courseId);
    const existingProgress = toSafeCourseProgress(userProfile.courseProgress);
    const nextCourseProgress: Record<string, CourseProgress> = {
      ...existingProgress,
      [courseKey]: {
        progress: 0,
        downloaded: false,
        ...(existingProgress[courseKey] || {}),
        ...patch,
        lastAccessedAt: patch.lastAccessedAt || new Date().toISOString(),
      },
    };

    const updatedProfile: UserProfile = {
      ...userProfile,
      courseProgress: nextCourseProgress,
    };

    onUpdateProfile(updatedProfile);

    try {
      const storedUsers = localStorage.getItem('promatchai_users');
      if (storedUsers && userProfile.id) {
        const users = JSON.parse(storedUsers);
        const updatedUsers = users.map((user: UserProfile) =>
          String(user.id) === String(userProfile.id)
            ? { ...user, courseProgress: nextCourseProgress }
            : user,
        );
        localStorage.setItem('promatchai_users', JSON.stringify(updatedUsers));
      }
    } catch (error) {
      console.error('Error updating course progress in localStorage:', error);
    }

    if (userProfile.id) {
      try {
        await apiFetch(`/users/${userProfile.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ courseProgress: nextCourseProgress }),
        });
      } catch (error) {
        console.error('Error syncing course progress to backend:', error);
      }
    }
  };

  const persistCourses = (nextCourses: Course[], changedCourse?: Course) => {
    setCourses(nextCourses);
    if (changedCourse) {
      setActiveLearningCourse((current) =>
        current && String(current.id) === String(changedCourse.id)
          ? { ...current, progress: changedCourse.progress, enrollmentStatus: changedCourse.enrollmentStatus }
          : current,
      );
      persistCourseProgressRecord(changedCourse.id, {
        progress: changedCourse.progress,
        downloaded: changedCourse.downloaded,
      });
    }
  };

  const fetchEnrollmentRecords = async (): Promise<EnrollmentRecord[]> => {
    const storageKey = `promatchai_course_enrollments_${userProfile.id || 'guest'}`;
    const getCachedRecords = () => {
      try {
        const cached = localStorage.getItem(storageKey);
        return cached ? JSON.parse(cached) : [];
      } catch {
        return [];
      }
    };

    try {
      const response = await apiFetch('/enrollments');
      if (!response.ok) throw new Error('Enrollment API unavailable');
      const result = await response.json();
      if (result.success && Array.isArray(result.data)) {
        localStorage.setItem(storageKey, JSON.stringify(result.data));
        return result.data;
      }
      throw new Error('Enrollment API returned no records');
    } catch (error) {
      try {
        const { data: authData } = await supabase.auth.getUser();
        const userId = authData.user?.id || userProfile.id;
        if (userId) {
          const { data } = await supabase
            .from('course_enrollments')
            .select('*')
            .eq('user_id', userId)
            .order('created_at', { ascending: false });
          if (Array.isArray(data)) {
            localStorage.setItem(storageKey, JSON.stringify(data));
            return data;
          }
        }
      } catch (directError) {
        console.warn('Could not load enrollments directly:', directError);
      }
      return getCachedRecords();
    }
  };

  const fetchVerificationRecords = async (): Promise<VerificationRecord[]> => {
    try {
      const response = await apiFetch('/refugee-verifications');
      const result = await response.json().catch(() => null);
      if (response.ok && Array.isArray(result?.data)) return result.data;
    } catch (error) {
      console.warn('Could not load verifications from API:', error);
    }

    try {
      const { data: authData } = await supabase.auth.getUser();
      const userId = authData.user?.id || userProfile.id;
      if (userId) {
        const { data } = await supabase
          .from('refugee_verifications')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false });
        if (Array.isArray(data)) return data;
      }
    } catch (error) {
      console.warn('Could not load verifications directly:', error);
    }

    try {
      const cached = localStorage.getItem('promatchai_refugee_verifications');
      const records = cached ? JSON.parse(cached) : [];
      return Array.isArray(records)
        ? records.filter((record: VerificationRecord) => String(record.user_id || userProfile.id) === String(userProfile.id))
        : [];
    } catch {
      return [];
    }
  };

  const syncApprovedVerificationEnrollments = async (
    enrollmentRecords: EnrollmentRecord[],
    verificationRecords: VerificationRecord[],
  ): Promise<EnrollmentRecord[]> => {
    if (userProfile.userType !== 'refugee') return enrollmentRecords;

    const storageKey = `promatchai_course_enrollments_${userProfile.id || 'guest'}`;
    const nextRecords = [...enrollmentRecords];
    let changed = false;

    for (const verification of verificationRecords) {
      if (verification.status !== 'approved') continue;
      const courseId = verification.data?.courseId ? String(verification.data.courseId) : '';
      if (!courseId) continue;

      const existingIndex = nextRecords.findIndex((record) => String(record.course_id) === courseId);
      const existing = existingIndex >= 0 ? nextRecords[existingIndex] : null;
      if (isUnlockedEnrollmentStatus(existing?.status)) continue;

      let activeEnrollment: EnrollmentRecord | null = null;
      try {
        const response = await apiFetch('/enrollments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ courseId }),
        });
        const result = await response.json().catch(() => null);
        if (response.ok && result?.success && result.data) {
          activeEnrollment = result.data;
        }
      } catch (error) {
        console.warn('Could not auto-create approved course enrollment:', error);
      }

      const fallbackEnrollment: EnrollmentRecord = {
        id: existing?.id || `enrollment-${courseId}-${verification.id}`,
        course_id: courseId,
        status: activeEnrollment?.status || 'active',
        access_type: activeEnrollment?.access_type || 'free_refugee',
      };
      const nextEnrollment = activeEnrollment || fallbackEnrollment;

      if (existingIndex >= 0) {
        nextRecords[existingIndex] = nextEnrollment;
      } else {
        nextRecords.push(nextEnrollment);
      }
      changed = true;
    }

    if (changed) {
      localStorage.setItem(storageKey, JSON.stringify(nextRecords));
    }

    return nextRecords;
  };

  const fetchCourses = async () => {
    try {
      const currentProgress = toSafeCourseProgress(userProfile.courseProgress);
      const cachedCourses = localStorage.getItem('promatchai_courses');
      const verificationRecords = await fetchVerificationRecords();
      const enrollmentRecords = await syncApprovedVerificationEnrollments(await fetchEnrollmentRecords(), verificationRecords);
      const enrollmentByCourse = new Map(enrollmentRecords.map((record) => [String(record.course_id), record]));

      if (cachedCourses) {
        const parsedCourses = sanitizeCoursesMedia(JSON.parse(cachedCourses));
        localStorage.setItem('promatchai_courses', JSON.stringify(parsedCourses));
        setCourses(parsedCourses.map((course: any) => {
          const normalized = normalizeCourse(course, currentProgress);
          const enrollment = enrollmentByCourse.get(String(normalized.id));
          const enrollmentProgress = Number(enrollment?.progress ?? NaN);
          return {
            ...normalized,
            enrollmentStatus: enrollment?.status || normalized.enrollmentStatus,
            progress: Number.isFinite(enrollmentProgress) ? Math.max(normalized.progress, enrollmentProgress) : normalized.progress,
          };
        }));
      }

      const response = await apiFetch('/courses');

      if (!response.ok) throw new Error('Backend unavailable');

      const result = await response.json();
      if (result.success && Array.isArray(result.data)) {
        const sanitizedCourses = sanitizeCoursesMedia(result.data);
        localStorage.setItem('promatchai_courses', JSON.stringify(sanitizedCourses));
        setCourses(sanitizedCourses.map((course: any) => {
          const normalized = normalizeCourse(course, currentProgress);
          const enrollment = enrollmentByCourse.get(String(normalized.id));
          const enrollmentProgress = Number(enrollment?.progress ?? NaN);
          return {
            ...normalized,
            enrollmentStatus: enrollment?.status || normalized.enrollmentStatus,
            progress: Number.isFinite(enrollmentProgress) ? Math.max(normalized.progress, enrollmentProgress) : normalized.progress,
          };
        }));
      }
    } catch (error) {
      console.log('Course service unavailable, keeping cached courses only');
    }
  };

  useEffect(() => {
    fetchCourses();
  }, [userProfile.id]);

  useEffect(() => {
    const refreshEnrollments = () => {
      fetchCourses();
    };

    window.addEventListener('promatchai-enrollments-updated', refreshEnrollments);
    window.addEventListener('promatchai-verifications-updated', refreshEnrollments);
    window.addEventListener('storage', refreshEnrollments);
    window.addEventListener('focus', refreshEnrollments);

    return () => {
      window.removeEventListener('promatchai-enrollments-updated', refreshEnrollments);
      window.removeEventListener('promatchai-verifications-updated', refreshEnrollments);
      window.removeEventListener('storage', refreshEnrollments);
      window.removeEventListener('focus', refreshEnrollments);
    };
  }, [userProfile.id]);

  useEffect(() => {
    let cancelled = false;
    const pricing = pendingEnrollmentCourse?.pricing || { isFreeForRefugees: true, price: 0, currency: 'USD' };

    if (!pendingEnrollmentCourse || userProfile.userType !== 'refugee' || !pricing.isFreeForRefugees) {
      setApprovedVerificationForEnrollment(null);
      setVerificationCheckBusy(false);
      return;
    }

    setVerificationCheckBusy(true);
    getApprovedRefugeeVerification()
      .then((approved) => {
        if (!cancelled) {
          setApprovedVerificationForEnrollment(approved || null);
          if (approved) {
            setEnrollmentNotice('Your refugee verification is approved. Confirm enrollment to unlock this course for free.');
          }
        }
      })
      .catch(() => {
        if (!cancelled) setApprovedVerificationForEnrollment(null);
      })
      .finally(() => {
        if (!cancelled) setVerificationCheckBusy(false);
      });

    return () => {
      cancelled = true;
    };
  }, [pendingEnrollmentCourse?.id, userProfile.id, userProfile.userType]);

  useEffect(() => {
    const lesson = activeLearningCourse?.modules?.[activeModuleIndex]?.lessons?.[activeLessonIndex];
    const source = lesson && lesson.type === 'video' ? getVideoSource(lesson) : '';
    setResolvedVideoSrc('');
    setVideoErrorMessage('');
    setVideoState(source ? 'loading' : 'idle');

    if (!source) return;

    resolveCourseMediaReference(source, {
      courseId: activeLearningCourse?.id,
      lessonId: lesson?.id,
    })
      .then((resolved) => {
        setResolvedVideoSrc(resolved.signedUrl);
        if (resolved.recovered && resolved.storageUrl && lesson && activeLearningCourse) {
          const nextCourses = courses.map((course) =>
            String(course.id) === String(activeLearningCourse.id)
              ? {
                  ...course,
                  modules: (course.modules || []).map((module) => ({
                    ...module,
                    lessons: (module.lessons || []).map((entry) =>
                      entry.id === lesson.id ? { ...entry, videoUrl: resolved.storageUrl } : entry,
                    ),
                  })),
                }
              : course,
          );
          setCourses(nextCourses);
          setActiveLearningCourse((current) =>
            current && String(current.id) === String(activeLearningCourse.id)
              ? {
                  ...current,
                  modules: (current.modules || []).map((module) => ({
                    ...module,
                    lessons: (module.lessons || []).map((entry) =>
                      entry.id === lesson.id ? { ...entry, videoUrl: resolved.storageUrl } : entry,
                    ),
                  })),
                }
              : current,
          );
          localStorage.setItem('promatchai_courses', JSON.stringify(nextCourses));
        }
      })
      .catch((error) => {
        setVideoErrorMessage(error instanceof Error ? error.message : 'Could not load this video URL.');
        setVideoState('error');
      });
  }, [activeLearningCourse?.id, activeModuleIndex, activeLessonIndex]);

  useEffect(() => {
    const lesson = activeLearningCourse?.modules?.[activeModuleIndex]?.lessons?.[activeLessonIndex];
    const resources = lesson?.resources || [];
    let cancelled = false;
    setResolvedResourceUrls({});

    if (!resources.length) return;

    Promise.all(
      resources
        .filter((resource) => resource.url)
        .map(async (resource) => {
          try {
            return [resource.url!, await resolveCourseMediaUrl(resource.url)] as const;
          } catch {
            return [resource.url!, resource.url!] as const;
          }
        }),
    ).then((entries) => {
      if (!cancelled) {
        setResolvedResourceUrls(Object.fromEntries(entries));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [activeLearningCourse?.id, activeModuleIndex, activeLessonIndex]);

  const searchedCourses = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    const progressRecords = toSafeCourseProgress(userProfile.courseProgress);

    return courses.filter((course) => {
      const progressRecord = progressRecords[String(course.id)] as CourseProgress | undefined;
      const hasStarted = Boolean(progressRecord?.activeLessonId || progressRecord?.lastAccessedAt);
      const isInProgress = course.progress > 0 && course.progress < 100 || (hasStarted && course.progress < 100);
      const matchesFilter =
        filter === 'all'
          ? true
          : filter === 'downloaded'
          ? course.downloaded
          : isInProgress;

      if (!matchesFilter) return false;
      if (!normalizedQuery) return true;

      return [course.title, course.description, course.category]
        .filter(Boolean)
        .some((value) => value.toLowerCase().includes(normalizedQuery));
    });
  }, [courses, filter, searchQuery, userProfile.courseProgress]);

  const featuredCourses = searchedCourses.filter((course) => course.progress === 0).slice(0, 4);
  const activeCourses = searchedCourses.filter((course) =>
    course.progress > 0 || course.downloaded || isUnlockedEnrollmentStatus(course.enrollmentStatus)
  );
  const featuredDotCount = Math.max(1, Math.ceil(featuredCourses.length / 2));

  const handleDownload = (courseId: string | number) => {
    setDownloading(courseId);
    setTimeout(() => {
      const nextCourses = courses.map((course) =>
        course.id === courseId ? { ...course, downloaded: true } : course,
      );
      const changedCourse = nextCourses.find((course) => course.id === courseId);
      persistCourses(nextCourses, changedCourse);
      setDownloading(null);
    }, 1200);
  };

  const getCompletedLessonIds = (courseId: string | number) => {
    try {
      const stored = localStorage.getItem(`promatchai_learning_state_${userProfile.id || 'guest'}_${courseId}`);
      const parsed = stored ? JSON.parse(stored) : null;
      if (Array.isArray(parsed?.completedLessonIds)) return parsed.completedLessonIds;
    } catch (error) {
      console.error('Could not read local learning state:', error);
    }
    const progressState = toSafeCourseProgress(userProfile.courseProgress)[String(courseId)] as CourseProgress | undefined;
    return progressState?.completedLessonIds || [];
  };

  const persistLessonProgress = async (course: Course, completedLessonIds: string[], activeLessonId?: string) => {
    const lessonCount = Math.max(getCourseLessons(course).length, 1);
    const nextProgress = Math.min(100, Math.round((completedLessonIds.length / lessonCount) * 100));
    const nextCourses = courses.map((entry) =>
      String(entry.id) === String(course.id)
        ? { ...entry, progress: nextProgress, enrollmentStatus: nextProgress >= 100 ? 'completed' as const : entry.enrollmentStatus }
        : entry,
    );

    const nextCourseProgress = {
      ...toSafeCourseProgress(userProfile.courseProgress),
      [String(course.id)]: {
        progress: nextProgress,
        downloaded: course.downloaded,
        completedLessonIds,
        activeLessonId,
        lastAccessedAt: new Date().toISOString(),
      },
    };

    const updatedProfile: UserProfile = {
      ...userProfile,
      courseProgress: nextCourseProgress,
    };

    setCourses(nextCourses);
    setActiveLearningCourse((current) =>
      current && String(current.id) === String(course.id)
        ? { ...current, progress: nextProgress, enrollmentStatus: nextProgress >= 100 ? 'completed' : current.enrollmentStatus }
        : current,
    );
    onUpdateProfile(updatedProfile);
    localStorage.setItem(`promatchai_learning_state_${userProfile.id || 'guest'}_${course.id}`, JSON.stringify({
      completedLessonIds,
      activeLessonId,
      progress: nextProgress,
    }));

    try {
      const storedUsers = localStorage.getItem('promatchai_users');
      if (storedUsers && userProfile.id) {
        const users = JSON.parse(storedUsers);
        localStorage.setItem('promatchai_users', JSON.stringify(users.map((user: UserProfile) =>
          String(user.id) === String(userProfile.id) ? { ...user, courseProgress: nextCourseProgress } : user,
        )));
      }

      await apiFetch(`/users/${userProfile.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ courseProgress: nextCourseProgress }),
      });

      await updateEnrollmentProgress(course.id, nextProgress, completedLessonIds, activeLessonId);
    } catch (error) {
      console.error('Error syncing lesson progress:', error);
    }

    if (nextProgress >= 100 && course.progress < 100) {
      onCourseComplete({
        id: `certificate-${course.id}-${Date.now()}`,
        courseId: String(course.id),
        courseTitle: course.title,
        certificateName: course.certificateName || course.badge || course.title,
        issuer: course.issuer || 'ProMatchAI Learning Center',
        completedAt: new Date().toISOString(),
      });
      addCourseCompletedNotification(userProfile.id ? String(userProfile.id) : undefined, course.title);
    }
  };

  const updateEnrollmentProgress = async (
    courseId: string | number,
    progress: number,
    completedLessonIds: string[],
    activeLessonId?: string,
  ) => {
    try {
      const storageKey = `promatchai_course_enrollments_${userProfile.id || 'guest'}`;
      const stored = localStorage.getItem(storageKey);
      const records: EnrollmentRecord[] = stored ? JSON.parse(stored) : [];
      localStorage.setItem(storageKey, JSON.stringify(records.map((record) =>
        String(record.course_id) === String(courseId)
          ? {
              ...record,
              progress,
              status: progress >= 100 ? 'completed' : record.status,
              data: {
                ...(record.data || {}),
                completedLessonIds,
                activeLessonId,
              },
            }
          : record,
      )));
    } catch (error) {
      console.error('Could not cache enrollment progress:', error);
    }

    try {
      const { data: authData } = await supabase.auth.getUser();
      const userId = authData.user?.id || userProfile.id;
      if (!userId) return;

      const { data: existingEnrollment } = await supabase
        .from('course_enrollments')
        .select('id,data,status')
        .eq('user_id', userId)
        .eq('course_id', String(courseId))
        .maybeSingle();

      if (!existingEnrollment?.id) return;

      await supabase
        .from('course_enrollments')
        .update({
          progress,
          status: progress >= 100 ? 'completed' : existingEnrollment.status,
          completed_at: progress >= 100 ? new Date().toISOString() : null,
          data: {
            ...(existingEnrollment.data || {}),
            completedLessonIds,
            activeLessonId,
            progressUpdatedAt: new Date().toISOString(),
          },
        })
        .eq('id', existingEnrollment.id);
    } catch (error) {
      console.warn('Could not sync enrollment progress directly:', error);
    }
  };

  const openLearningPlayer = (course: Course) => {
    const lessons = getCourseLessons(course);
    const completedLessonIds = getCompletedLessonIds(course.id);
    const nextLesson = lessons.find((entry) => !completedLessonIds.includes(entry.lesson.id)) || lessons[0];
    const activeLessonId = nextLesson?.lesson.id;
    setActiveLearningCourse(course);
    setActiveModuleIndex(nextLesson?.moduleIndex || 0);
    setActiveLessonIndex(nextLesson?.lessonIndex || 0);
    setQuizAnswers({});
    setAssignmentResponse('');
    setVideoState('idle');
    persistCourseProgressRecord(course.id, {
      progress: course.progress,
      downloaded: course.downloaded,
      completedLessonIds,
      activeLessonId,
    });
  };

  const handleStartCourse = (courseId: string | number) => {
    const course = courses.find((entry) => entry.id === courseId);
    if (!course) return;

    if (course.progress === 0 && !isUnlockedEnrollmentStatus(course.enrollmentStatus)) {
      openEnrollmentPreview(course);
      return;
    }

    openLearningPlayer(course);
  };

  const openEnrollmentPreview = (course: Course) => {
    if (isUnlockedEnrollmentStatus(course.enrollmentStatus)) {
      openLearningPlayer(course);
      return;
    }
    setApprovedVerificationForEnrollment(null);
    setEnrollmentNotice('');
    setPendingEnrollmentCourse(course);
  };

  const getApprovedRefugeeVerification = async () => {
    try {
      const response = await apiFetch('/refugee-verifications');
      const result = await response.json().catch(() => null);
      const approved = Array.isArray(result?.data)
        ? result.data.find((request: any) => request.status === 'approved')
        : null;
      if (response.ok && approved) return approved;
    } catch (error) {
      console.warn('Could not load approved verification from API:', error);
    }

    try {
      const { data: authData } = await supabase.auth.getUser();
      const userId = authData.user?.id || userProfile.id;
      if (userId) {
        const { data } = await supabase
          .from('refugee_verifications')
          .select('*')
          .eq('user_id', userId)
          .eq('status', 'approved')
          .order('created_at', { ascending: false })
          .limit(1);
        const approved = Array.isArray(data) ? data[0] : null;
        if (approved) return approved;
      }
    } catch (error) {
      console.warn('Could not load approved verification directly:', error);
    }

    return null;
  };

  const storeLocalEnrollment = (course: Course, status: Course['enrollmentStatus'], accessType: string) => {
    const storageKey = `promatchai_course_enrollments_${userProfile.id || 'guest'}`;
    const stored = localStorage.getItem(storageKey);
    const records: EnrollmentRecord[] = stored ? JSON.parse(stored) : [];
    const nextRecord = {
      id: `enrollment-${course.id}-${Date.now()}`,
      course_id: String(course.id),
      status,
      access_type: accessType,
    };
    const nextRecords = [
      ...records.filter((record) => String(record.course_id) !== String(course.id)),
      nextRecord,
    ];
    localStorage.setItem(storageKey, JSON.stringify(nextRecords));
    return nextRecord;
  };

  const storeLocalVerificationRequest = (request: any) => {
    if (!request?.id) return;
    try {
      const storageKey = 'promatchai_refugee_verifications';
      const storedRequests = localStorage.getItem(storageKey);
      const requests = storedRequests ? JSON.parse(storedRequests) : [];
      const nextRequests = [
        request,
        ...requests.filter((entry: any) => String(entry.id) !== String(request.id)),
      ];
      localStorage.setItem(storageKey, JSON.stringify(nextRequests));
      window.dispatchEvent(new CustomEvent('promatchai-verifications-updated', { detail: { requestId: request.id } }));
    } catch (error) {
      console.error('Could not cache verification request locally:', error);
    }
  };

  const createVerificationPayload = (course: Course, userId: string) => {
    const now = new Date().toISOString();
    const requestId =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `verification-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    return {
      id: requestId,
      user_id: userId,
      refugee_id_number: refugeeIdNumber.trim(),
      document_url: null,
      document_name: verificationDocumentName.trim() || 'Document provided in person',
      status: 'submitted',
      data: {
        refugeeIdNumber: refugeeIdNumber.trim(),
        documentName: verificationDocumentName.trim() || 'Document provided in person',
        country: verificationCountry.trim(),
        organization: verificationOrganization.trim(),
        description: verificationDetails.trim(),
        comments: verificationComments.trim(),
        documents: verificationDocuments,
        courseId: String(course.id),
        courseTitle: course.title,
        history: [
          {
            status: 'submitted',
            note: 'Verification request submitted by user.',
            at: now,
            actorId: userId,
          },
        ],
      },
      created_at: now,
      updated_at: now,
    };
  };

  const saveVerificationRequest = async (course: Course) => {
    const { data: authData } = await supabase.auth.getUser();
    const userId = authData.user?.id || String(userProfile.id || '');
    if (!userId) {
      throw new Error('Please sign in again before submitting verification.');
    }

    const edgeResponse = await apiFetch('/refugee-verifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        refugeeIdNumber: refugeeIdNumber.trim(),
        documentName: verificationDocumentName.trim() || 'Document provided in person',
        country: verificationCountry.trim(),
        organization: verificationOrganization.trim(),
        description: verificationDetails.trim(),
        comments: verificationComments.trim(),
        documents: verificationDocuments,
        courseId: course.id,
        courseTitle: course.title,
      }),
    }).catch(() => null);

    const edgeResult = edgeResponse ? await edgeResponse.json().catch(() => null) : null;
    if (edgeResponse?.ok && edgeResult?.success && edgeResult?.data?.id) {
      return {
        ...edgeResult.data,
        enrollment: edgeResult.enrollment || null,
      };
    }
    if (edgeResponse?.status === 409) {
      throw new Error(edgeResult?.error || 'A request already exists for this course.');
    }

    const { data: existingEnrollment } = await supabase
      .from('course_enrollments')
      .select('*')
      .eq('user_id', userId)
      .eq('course_id', String(course.id))
      .in('status', ['active', 'completed', 'pending_verification'])
      .maybeSingle();
    if (existingEnrollment?.status === 'active' || existingEnrollment?.status === 'completed') {
      throw new Error('You already have access to this course.');
    }
    if (existingEnrollment?.status === 'pending_verification') {
      throw new Error('A verification request is already pending for this course.');
    }

    const fallbackRequest = createVerificationPayload(course, userId);
    const { data, error } = await supabase
      .from('refugee_verifications')
      .insert(fallbackRequest)
      .select('*')
      .single();

    if (error) {
      if (isMissingVerificationTableError(error) || isMissingVerificationTableError(edgeResult?.error)) {
        return {
          ...fallbackRequest,
          data: {
            ...fallbackRequest.data,
            localOnly: true,
            syncWarning: 'Database migration pending: public.refugee_verifications table is missing.',
          },
        };
      }

      throw new Error(edgeResult?.error || error.message || 'Verification request could not be saved.');
    }

    const enrollmentPayload = {
      id: `enrollment-${course.id}-${Date.now()}`,
      user_id: userId,
      course_id: String(course.id),
      access_type: 'free_refugee',
      status: 'pending_verification',
      progress: 0,
      data: {
        courseTitle: course.title,
        verificationId: data.id,
        verificationStatus: 'submitted',
      },
    };

    await supabase
      .from('course_enrollments')
      .upsert(enrollmentPayload, { onConflict: 'user_id,course_id' });

    return {
      ...data,
      enrollment: enrollmentPayload,
    };
  };

  const activateEnrollment = (course: Course, accessType: string, enrollmentRecord?: EnrollmentRecord) => {
    if (enrollmentRecord) {
      const storageKey = `promatchai_course_enrollments_${userProfile.id || 'guest'}`;
      const stored = localStorage.getItem(storageKey);
      const records: EnrollmentRecord[] = stored ? JSON.parse(stored) : [];
      localStorage.setItem(storageKey, JSON.stringify([
        ...records.filter((record) => String(record.course_id) !== String(course.id)),
        enrollmentRecord,
      ]));
    } else {
      storeLocalEnrollment(course, 'active', accessType);
    }
    const nextCourses = courses.map((entry) =>
      entry.id === course.id ? { ...entry, enrollmentStatus: 'active' as const } : entry,
    );
    const changedCourse = nextCourses.find((entry) => entry.id === course.id);
    persistCourses(nextCourses, changedCourse);
    window.dispatchEvent(new CustomEvent('promatchai-enrollments-updated', {
      detail: { userId: userProfile.id, courseId: course.id, status: 'active' },
    }));
  };

  const activateVerifiedRefugeeEnrollment = async (course: Course) => {
    setEnrollmentBusy(true);
    setEnrollmentNotice('');
    try {
      const response = await apiFetch('/enrollments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ courseId: course.id }),
      }).catch(() => null);
      const result = response ? await response.json().catch(() => null) : null;
      if (response?.ok && result?.success) {
        activateEnrollment(course, 'free_refugee', result.data);
        setPendingEnrollmentCourse(null);
        return;
      }
      throw new Error(result?.error || 'Could not create verified refugee enrollment.');
    } catch (error) {
      console.warn('Falling back to local verified refugee enrollment:', error);
      activateEnrollment(course, 'free_refugee');
      setPendingEnrollmentCourse(null);
    } finally {
      setEnrollmentBusy(false);
    }
  };

  const submitRefugeeVerification = async (course: Course) => {
    if (!refugeeIdNumber.trim()) {
      setEnrollmentNotice('Enter your refugee verification or identification number first.');
      return;
    }
    if (!verificationCountry.trim() || !verificationOrganization.trim() || !verificationDetails.trim()) {
      setEnrollmentNotice('Add your country, organization or agency, and verification details before submitting.');
      return;
    }

    setEnrollmentBusy(true);
    setEnrollmentNotice('');
    try {
      const verificationRequest = await saveVerificationRequest(course);
      if (!verificationRequest?.id) {
        throw new Error('Verification request could not be saved.');
      }

      storeLocalVerificationRequest(verificationRequest);
      if (verificationRequest.enrollment) {
        storeLocalEnrollment(course, verificationRequest.enrollment.status || 'pending_verification', verificationRequest.enrollment.access_type || 'free_refugee');
      } else {
        storeLocalEnrollment(course, 'pending_verification', 'free_refugee');
      }
      addVerificationStatusNotification(userProfile.id ? String(userProfile.id) : undefined, 'submitted');
      notifyLocalAdminsOfVerificationRequest({
        requestId: verificationRequest.id,
        userName: userProfile.name,
        refugeeIdNumber: refugeeIdNumber.trim(),
      });
      setCourses((entries) => entries.map((entry) =>
        entry.id === course.id ? { ...entry, enrollmentStatus: 'pending_verification' } : entry,
      ));
      setEnrollmentNotice('Verification submitted. An admin must approve it before free access unlocks.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Verification request could not be saved.';
      setEnrollmentNotice(`${message} Please try again before enrolling for free.`);
    } finally {
      setEnrollmentBusy(false);
    }
  };

  const confirmPaidEnrollment = async (course: Course) => {
    setEnrollmentBusy(true);
    setEnrollmentNotice('');
    try {
      const enrollmentResponse = await apiFetch('/enrollments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ courseId: course.id }),
      });
      const enrollmentResult = await enrollmentResponse.json().catch(() => null);
      const enrollmentId = enrollmentResult?.data?.id;

      const paymentResponse = await apiFetch('/payments/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseId: course.id,
          enrollmentId,
          promotionCode: paymentPromotionCode,
          paymentConfirmed: true,
        }),
      });
      if (!paymentResponse.ok) throw new Error('Payment failed');
      activateEnrollment(course, 'paid');
      setPendingEnrollmentCourse(null);
    } catch (error) {
      const purchasesKey = `promatchai_purchase_history_${userProfile.id || 'guest'}`;
      const purchases = JSON.parse(localStorage.getItem(purchasesKey) || '[]');
      const pricing = course.pricing || { price: 0, currency: 'USD' };
      localStorage.setItem(purchasesKey, JSON.stringify([
        ...purchases,
        {
          id: `payment-${course.id}-${Date.now()}`,
          courseId: course.id,
          courseTitle: course.title,
          amount: pricing.price,
          currency: pricing.currency,
          status: 'paid',
          receiptNumber: `LOCAL-${Date.now()}`,
          createdAt: new Date().toISOString(),
        },
      ]));
      activateEnrollment(course, 'paid');
      setPendingEnrollmentCourse(null);
    } finally {
      setEnrollmentBusy(false);
    }
  };

  const confirmEnrollment = async () => {
    if (!pendingEnrollmentCourse) return;
    const pricing = pendingEnrollmentCourse.pricing || { isFreeForRefugees: true, price: 0, currency: 'USD' };
    const role = userProfile.userType;
    if (isUnlockedEnrollmentStatus(pendingEnrollmentCourse.enrollmentStatus)) {
      setPendingEnrollmentCourse(null);
      openLearningPlayer(pendingEnrollmentCourse);
      return;
    }
    if (pendingEnrollmentCourse.enrollmentStatus === 'pending_verification') {
      setEnrollmentNotice('Your access request is already pending review. You cannot submit another request for this course.');
      return;
    }
    if (role === 'refugee' && pricing.isFreeForRefugees) {
      setEnrollmentBusy(true);
      setEnrollmentNotice('');
      const approvedVerification = approvedVerificationForEnrollment || await getApprovedRefugeeVerification();
      setEnrollmentBusy(false);
      if (approvedVerification) {
        activateVerifiedRefugeeEnrollment(pendingEnrollmentCourse);
        return;
      }
      submitRefugeeVerification(pendingEnrollmentCourse);
      return;
    }
    if (pricing.price > 0) {
      confirmPaidEnrollment(pendingEnrollmentCourse);
      return;
    }
    activateEnrollment(pendingEnrollmentCourse, 'admin_grant');
    setPendingEnrollmentCourse(null);
  };

  const handleVerificationDocumentUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) return;

    const readers = files.map((file) => new Promise<CourseResource>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve({
        name: file.name,
        url: reader.result as string,
        type: file.type,
        size: file.size,
      });
      reader.readAsDataURL(file);
    }));

    Promise.all(readers).then((documents) => {
      setVerificationDocuments((current) => [...current, ...documents]);
      if (!verificationDocumentName.trim()) {
        setVerificationDocumentName(documents.map((document) => document.name).join(', '));
      }
    });
  };

  const handleFeaturedRailScroll = () => {
    const rail = featuredRailRef.current;
    if (!rail) return;

    const cardWidth = 224;
    const nextIndex = Math.round(rail.scrollLeft / (cardWidth * 2));
    setFeaturedScrollIndex(Math.max(0, Math.min(nextIndex, featuredDotCount - 1)));
  };

  const scrollFeaturedToDot = (dotIndex: number) => {
    const rail = featuredRailRef.current;
    if (!rail) return;

    const cardWidth = 224;
    rail.scrollTo({
      left: dotIndex * cardWidth * 2,
      behavior: 'smooth',
    });
    setFeaturedScrollIndex(dotIndex);
  };

  const renderCourseMedia = (course: Course, compact = false, showOverlayContent = true) => {
    const themeIndex = Math.abs(String(course.id).split('').reduce((sum, char) => sum + char.charCodeAt(0), 0)) % categoryThemes.length;
    const theme = categoryThemes[themeIndex];
    const hasThumbnail = Boolean(course.thumbnailUrl);

    return (
      <div
        className={`relative overflow-hidden bg-gradient-to-br ${theme} ${
          compact ? 'h-full min-h-[168px] w-full rounded-[18px]' : 'h-32 w-full rounded-[22px]'
        }`}
      >
        {hasThumbnail ? (
          <CourseThumbnailImage course={course} compact={compact} />
        ) : (
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(255,255,255,0.95),rgba(255,255,255,0.35)_55%,transparent_75%)]" />
        )}
        {!compact && showOverlayContent && (
          <div className="absolute right-3 top-3 rounded-full bg-white/80 px-2.5 py-1 text-[11px] font-medium text-[#4A6A85]">
            {course.category}
          </div>
        )}
        {!hasThumbnail && (
          <div
            className={`absolute ${
              compact ? 'left-1/2 top-6 h-16 w-16 -translate-x-1/2 text-xl' : 'left-5 top-5 h-16 w-16 text-xl'
            } flex items-center justify-center rounded-2xl bg-white/88 font-semibold text-[#2F5EA8] shadow-[0_10px_24px_rgba(148,163,184,0.14)]`}
          >
            {getCourseMonogram(course)}
          </div>
        )}
        {compact && (
          <div className="absolute inset-x-3 bottom-3">
            <div className="rounded-full bg-white/82 px-2.5 py-1 text-center text-[11px] font-medium text-[#5A728A]">
              {course.category}
            </div>
          </div>
        )}
        {!compact && showOverlayContent && (
          <div className="absolute inset-x-4 bottom-4">
            <h3 className="max-w-[85%] text-xl leading-[1.08] text-[#183B56]">{course.title}</h3>
            <div className="mt-2 inline-flex items-center rounded-full bg-[#1FC98A] px-3 py-1 text-xs font-medium text-white shadow-sm">
              {isUnlockedEnrollmentStatus(course.enrollmentStatus)
                ? course.progress > 0
                  ? 'Continue Learning'
                  : 'Access Granted'
                : course.enrollmentStatus === 'pending_verification'
                ? 'Access Pending'
                : 'Request Access'}
            </div>
          </div>
        )}
      </div>
    );
  };

  const activeModule = activeLearningCourse?.modules?.[activeModuleIndex];
  const activeLesson = activeModule?.lessons?.[activeLessonIndex];
  const activeLessonFlatIndex = activeLearningCourse && activeLesson
    ? getCourseLessons(activeLearningCourse).findIndex((entry) => entry.lesson.id === activeLesson.id)
    : -1;
  const activeLessonCount = activeLearningCourse ? getCourseLessons(activeLearningCourse).length : 0;
  const activeCompletedLessonIds = activeLearningCourse ? getCompletedLessonIds(activeLearningCourse.id) : [];
  const activeLessonCompleted = activeLesson ? activeCompletedLessonIds.includes(activeLesson.id) : false;

  const goToLessonByFlatIndex = (flatIndex: number) => {
    if (!activeLearningCourse) return;
    const lessons = getCourseLessons(activeLearningCourse);
    const entry = lessons[Math.max(0, Math.min(flatIndex, lessons.length - 1))];
    if (!entry) return;
    setActiveModuleIndex(entry.moduleIndex);
    setActiveLessonIndex(entry.lessonIndex);
    setQuizAnswers({});
    setAssignmentResponse('');
    setVideoState('idle');
  };

  const markActiveLessonComplete = async () => {
    if (!activeLearningCourse || !activeLesson) return;
    const nextCompletedLessonIds = Array.from(new Set([...activeCompletedLessonIds, activeLesson.id]));
    await persistLessonProgress(activeLearningCourse, nextCompletedLessonIds, activeLesson.id);
    const isFinalLesson = nextCompletedLessonIds.length >= activeLessonCount;
    if (!isFinalLesson) {
      goToLessonByFlatIndex(activeLessonFlatIndex + 1);
    }
  };

  const renderActiveLessonContent = () => {
    if (!activeLesson) return null;
    const resources = activeLesson.resources || [];

    if (activeLesson.type === 'video') {
      const videoSource = getVideoSource(activeLesson);
      return (
        <div className="space-y-4">
          {videoSource ? (
            <div className="overflow-hidden rounded-[22px] border border-[#D8E6F2] bg-slate-950 shadow-sm">
              <div className="relative">
                {videoState === 'loading' && (
                  <div className="flex aspect-video max-h-[420px] w-full items-center justify-center bg-slate-950/80 text-sm text-white">
                    Loading video...
                  </div>
                )}
                {resolvedVideoSrc && videoState !== 'error' && (
                  <video
                    key={resolvedVideoSrc}
                    src={resolvedVideoSrc}
                    controls
                    preload="metadata"
                    playsInline
                    controlsList="nodownload"
                    className="aspect-video max-h-[420px] w-full bg-slate-950 object-contain"
                    onLoadStart={() => setVideoState('loading')}
                    onCanPlay={() => setVideoState('ready')}
                    onError={() => {
                      setVideoErrorMessage('The browser could not play this file. Re-upload it as H.264 MP4 or WebM.');
                      setVideoState('error');
                    }}
                  >
                    Your browser does not support video playback.
                  </video>
                )}
              </div>
              {videoState === 'error' && (
                <div className="border-t border-white/10 bg-[#FFF4EC] px-4 py-3 text-sm text-[#B85D12]">
                  This video could not be played. {videoErrorMessage || 'Check that the uploaded file is valid and that the learner is enrolled.'}
                  {videoErrorMessage.toLowerCase().includes('object not found') &&
                    ' The course record points to a missing Supabase Storage object, so the admin needs to re-upload this lesson video and save the course again.'}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-[22px] border border-dashed border-[#D8E6F2] bg-[#F8FBFE] px-4 py-10 text-center text-sm text-[#688096]">
              No video was attached to this lesson. Add a video upload or URL in the course builder.
            </div>
          )}
          {activeLesson.content && (
            <div className="border-t border-[#E8F0F7] pt-4">
              <p className="text-sm leading-7 text-[#58728A]">{activeLesson.content}</p>
            </div>
          )}
        </div>
      );
    }

    if (activeLesson.type === 'quiz') {
      const questions = activeLesson.quizQuestions || [];
      const answeredCount = questions.filter((question, index) => quizAnswers[`${activeLesson.id}-${index}`] === question.answer).length;
      const score = questions.length ? Math.round((answeredCount / questions.length) * 100) : 100;
      return (
        <div className="space-y-5">
          <div className="rounded-2xl bg-[#F8FBFE] px-4 py-3 text-sm text-[#58728A]">
            Passing score: {activeLesson.passingScore ?? 70}% {activeLesson.timeLimit ? `· Time limit: ${activeLesson.timeLimit}` : ''}
          </div>
          {questions.length === 0 && <p className="text-sm text-[#688096]">No quiz questions were added yet.</p>}
          {questions.map((question, questionIndex) => (
            <div key={`${activeLesson.id}-learn-question-${questionIndex}`} className="space-y-3 border-b border-[#E8F0F7] pb-4 last:border-b-0">
              <p className="font-medium text-[#173B57]">{questionIndex + 1}. {question.question}</p>
              <div className="grid gap-2">
                {question.options.map((option, optionIndex) => (
                  <label key={`${activeLesson.id}-learn-option-${questionIndex}-${optionIndex}`} className="flex cursor-pointer items-center gap-3 rounded-2xl border border-[#D8E6F2] bg-white px-4 py-3 text-sm text-[#58728A]">
                    <input
                      type="radio"
                      name={`${activeLesson.id}-question-${questionIndex}`}
                      checked={quizAnswers[`${activeLesson.id}-${questionIndex}`] === option}
                      onChange={() => setQuizAnswers((answers) => ({ ...answers, [`${activeLesson.id}-${questionIndex}`]: option }))}
                    />
                    <span>{option}</span>
                  </label>
                ))}
              </div>
            </div>
          ))}
          {questions.length > 0 && (
            <div className="rounded-2xl bg-[#F4FBF8] px-4 py-3 text-sm font-medium text-[#1B7B5D]">
              Current score: {score}%
            </div>
          )}
        </div>
      );
    }

    if (activeLesson.type === 'assignment') {
      return (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#F8FBFE] px-4 py-4">
            <p className="text-sm leading-7 text-[#58728A]">{activeLesson.assignmentPrompt || activeLesson.content || 'No assignment instructions were added yet.'}</p>
            {activeLesson.dueDate && <p className="mt-3 text-xs font-medium text-[#E38B2C]">Due date: {activeLesson.dueDate}</p>}
          </div>
          <textarea
            value={assignmentResponse}
            onChange={(event) => setAssignmentResponse(event.target.value)}
            placeholder="Write your assignment response or notes here."
            className="min-h-32 w-full rounded-2xl border border-[#D8E6F2] bg-white px-4 py-3 text-sm text-[#173B57] outline-none focus:border-[#8DB7DF] focus:ring-2 focus:ring-[#D8E6F2]"
          />
        </div>
      );
    }

    if (activeLesson.type === 'resource') {
      return (
        <div className="space-y-3">
          <p className="text-sm leading-7 text-[#58728A]">{activeLesson.content || 'Download the materials for this lesson.'}</p>
          {resources.length === 0 && <p className="text-sm text-[#688096]">No resources were attached.</p>}
          {resources.map((resource, index) => (
            <a
              key={`${activeLesson.id}-resource-${index}`}
              href={(resource.url && resolvedResourceUrls[resource.url]) || resource.url || '#'}
              download={resource.name}
              className="flex items-center justify-between gap-3 rounded-2xl border border-[#D8E6F2] bg-[#F8FBFE] px-4 py-3 text-sm text-[#173B57]"
            >
              <span className="truncate">{resource.name}</span>
              <Download className="h-4 w-4 text-[#2E63C3]" />
            </a>
          ))}
        </div>
      );
    }

    return (
      <div className="space-y-4">
        <div className="whitespace-pre-wrap rounded-2xl border border-[#E3ECF4] bg-white px-4 py-4 text-sm leading-7 text-[#24455F]">
          {activeLesson.content || 'No written content was added yet.'}
        </div>
        {resources.length > 0 && (
          <div className="space-y-2">
            {resources.map((resource, index) => (
              <a key={`${activeLesson.id}-article-resource-${index}`} href={(resource.url && resolvedResourceUrls[resource.url]) || resource.url || '#'} download={resource.name} className="flex items-center justify-between rounded-xl bg-[#F8FBFE] px-4 py-3 text-sm text-[#173B57]">
                {resource.name}
                <Download className="h-4 w-4 text-[#2E63C3]" />
              </a>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#E8F4F8]">
      <div className="mx-auto max-w-4xl">
        <div className="px-5 pb-2 pt-5">
          <div className="mb-4">
            <div className="min-w-0">
              <h1 className="text-[30px] leading-none tracking-tight font-medium text-[#173B57]">Learning Center</h1>
              <p className="mt-2 text-sm text-[#58728A]">Grow your skills with guided courses and track your progress.</p>
            </div>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8AA0B5]" />
            <input
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search courses"
              className="w-full rounded-2xl border border-[#D5E6F3] bg-[#FCFEFF] px-11 py-3 text-[#24455F] outline-none transition focus:border-[#BDD9F0] focus:ring-2 focus:ring-[#E6F3FB]"
            />
          </div>
        </div>

        <div className="space-y-7 px-5 py-6">
          <div>
            <div className="mb-3 flex items-center gap-2 text-[#49637B]">
              <Filter className="h-4 w-4" />
              <span>Filter</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { key: 'all', label: 'All Courses' },
                { key: 'downloaded', label: 'Downloaded' },
                { key: 'inprogress', label: 'In Progress' },
              ].map((option) => (
                <button
                  key={option.key}
                  onClick={() => setFilter(option.key as 'all' | 'downloaded' | 'inprogress')}
                  className={`rounded-2xl border px-4 py-3 text-sm font-medium transition-colors ${
                    filter === option.key
                      ? filterButtonStyles[option.key as 'all' | 'downloaded' | 'inprogress']
                      : 'border-[#D7E5F3] bg-white text-[#5A748B] hover:bg-[#F5FAFE]'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          {featuredCourses.length > 0 && (
            <section>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-xl text-[#183B56]">New Courses</h2>
                <span className="text-sm text-[#6A839A]">{featuredCourses.length} available</span>
              </div>
              <div
                ref={featuredRailRef}
                onScroll={handleFeaturedRailScroll}
                className="-mx-5 overflow-x-auto px-5 pb-2 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
              >
                <div className="flex w-max snap-x snap-mandatory gap-4 pr-8">
                  {featuredCourses.map((course) => (
                    <div
                      key={course.id}
                      className="w-[208px] flex-shrink-0 snap-start rounded-[26px] border border-[#DFEAF3] bg-white px-3 py-3.5 shadow-[0_10px_24px_rgba(148,163,184,0.10)]"
                    >
                      {renderCourseMedia(course, false, false)}
                      <div className="px-1 pt-3">
                        <h3 className="line-clamp-2 min-h-[52px] text-[17px] leading-6 text-[#183B56]">{course.title}</h3>
                        <button
                          onClick={() => openEnrollmentPreview(course)}
                          className="mt-3 rounded-full bg-[#1FC98A] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#19B87D]"
                        >
                          Enroll
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              {featuredDotCount > 1 && (
                <div className="mt-3 flex items-center justify-center gap-2">
                  {Array.from({ length: featuredDotCount }).map((_, dotIndex) => (
                    <button
                      key={`featured-dot-${dotIndex}`}
                      onClick={() => scrollFeaturedToDot(dotIndex)}
                      aria-label={`Go to course group ${dotIndex + 1}`}
                      className={`h-2 rounded-full transition-all ${
                        featuredScrollIndex === dotIndex ? 'w-5 bg-[#2E63C3]' : 'w-2 bg-[#C7D7E4]'
                      }`}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          <section>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-xl text-[#183B56]">My Courses</h2>
              <span className="text-sm text-[#6A839A]">
                {activeCourses.length > 0 ? `${activeCourses.length} active` : 'No active courses yet'}
              </span>
            </div>

            <div className="space-y-4">
              {(activeCourses.length > 0 ? activeCourses : searchedCourses).map((course) => (
                <div
                  key={course.id}
                  className="overflow-hidden rounded-[22px] border border-[#D7E8F4] bg-white shadow-sm transition-shadow hover:shadow-md"
                >
                  <div className="flex items-stretch gap-0">
                    <div className="w-[118px] flex-shrink-0">
                      <div className="h-full min-h-[188px] overflow-hidden rounded-r-[20px]">
                        {renderCourseMedia(course, true)}
                      </div>
                    </div>

                    <div className="min-w-0 flex-1 p-4">
                      <div className="mb-2 flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <h3 className="text-[17px] leading-6 text-[#183B56]">{course.title}</h3>
                          <p className="mt-1 line-clamp-2 text-sm leading-6 text-[#6A839A]">{course.description}</p>
                        </div>

                        {course.progress >= 100 ? (
                          <div className="rounded-full bg-emerald-100 p-2 text-emerald-600">
                            <CheckCircle className="h-5 w-5" />
                          </div>
                        ) : downloading === course.id ? (
                          <div className="rounded-full bg-blue-100 p-2">
                            <div className="h-5 w-5 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
                          </div>
                        ) : (
                          <button
                            onClick={() => handleDownload(course.id)}
                            className="flex flex-col items-center gap-1 rounded-2xl p-2 text-[#6A839A] transition-colors hover:bg-[#F6FAFD]"
                            title={course.offlineAvailable ? 'Download course' : 'Save course for offline list'}
                          >
                            <div className="rounded-full bg-[#F3F7FB] p-2">
                              <Download className="h-5 w-5" />
                            </div>
                            <span className="text-xs">
                              {course.offlineAvailable ? 'Download' : 'Save'}
                            </span>
                          </button>
                        )}
                      </div>

                      <div className="mb-3 flex flex-wrap items-center gap-3 text-sm text-[#6A839A]">
                        <div className="flex items-center gap-1.5">
                          <Clock className="h-4 w-4" />
                          <span>{course.duration}</span>
                        </div>
                        <span className="rounded-full bg-[#F3F7FB] px-2.5 py-1 text-xs font-medium text-[#59758D]">
                          {course.category}
                        </span>
                        {course.level && (
                          <span className="rounded-full bg-[#F3F7FB] px-2.5 py-1 text-xs font-medium capitalize text-[#59758D]">
                            {course.level}
                          </span>
                        )}
                        {course.enrollmentStatus === 'pending_verification' && (
                          <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700">
                            Verification pending
                          </span>
                        )}
                        {course.enrollmentStatus === 'active' && (
                          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                            Enrolled
                          </span>
                        )}
                        {course.enrollmentStatus === 'completed' && (
                          <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">
                            Completed
                          </span>
                        )}
                        {course.downloaded && (
                          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-600">
                            Offline
                          </span>
                        )}
                      </div>

                      <div className="mb-4 flex items-center justify-between gap-4 rounded-2xl border border-[#E3ECF4] bg-[#FBFDFF] px-3 py-2.5">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#2F516A]">{formatProgressLabel(course.progress)}</p>
                          <p className="mt-0.5 text-xs text-[#6A839A]">
                            {getCourseProgressSummary(course, toSafeCourseProgress(userProfile.courseProgress)[String(course.id)] as CourseProgress | undefined)}
                          </p>
                          <div className="mt-2 h-2.5 w-full max-w-[160px] overflow-hidden rounded-full bg-[#E5EEF5]">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#FFCA55] to-[#F59E0B] transition-all"
                              style={{ width: `${Math.max(course.progress, course.progress > 0 ? 8 : 0)}%` }}
                            />
                          </div>
                        </div>
                        <div
                          className="relative flex h-14 w-14 items-center justify-center rounded-full"
                          style={getProgressRingStyle(course.progress)}
                        >
                          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-xs font-semibold text-[#2F516A]">
                            {course.progress}%
                          </div>
                        </div>
                      </div>

                      <button
                        onClick={() => handleStartCourse(course.id)}
                        className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-white transition-colors ${
                          course.progress >= 100
                            ? 'bg-[#2E63C3] hover:bg-[#2554AA]'
                            : 'bg-[#1FC98A] hover:bg-[#19B87D]'
                        }`}
                      >
                        {course.progress >= 100 ? <CheckCircle className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                        <span>
                          {course.progress >= 100
                            ? 'Review Course'
                            : isUnlockedEnrollmentStatus(course.enrollmentStatus) && course.progress > 0
                            ? 'Continue Learning'
                            : isUnlockedEnrollmentStatus(course.enrollmentStatus)
                            ? 'Start Course'
                            : course.enrollmentStatus === 'pending_verification'
                            ? 'Access Pending'
                            : 'Request Access'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {(activeCourses.length > 0 ? activeCourses : searchedCourses).length > 0 && (
            <section>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-xl text-[#183B56]">Learning Progress</h2>
                <span className="text-sm text-[#6A839A]">Completion overview</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {(activeCourses.length > 0 ? activeCourses : searchedCourses).slice(0, 4).map((course) => (
                  <div
                    key={`${course.id}-progress`}
                    className="rounded-[20px] border border-[#D7E8F4] bg-white px-4 py-3 shadow-sm"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="line-clamp-2 text-sm font-medium leading-5 text-[#264761]">{course.title}</p>
                        <p className="mt-1 text-xs text-[#6A839A]">
                          {getCourseProgressSummary(course, toSafeCourseProgress(userProfile.courseProgress)[String(course.id)] as CourseProgress | undefined)}
                        </p>
                      </div>
                      <div
                        className="relative flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full"
                        style={getProgressRingStyle(course.progress)}
                      >
                        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[11px] font-semibold text-[#2F516A]">
                          {course.progress}%
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {searchedCourses.length === 0 && (
            <div className="rounded-3xl border border-[#D9EAF5] bg-white px-6 py-12 text-center shadow-sm">
              <BookOpen className="mx-auto mb-4 h-14 w-14 text-[#BDD0DE]" />
              <h3 className="text-[#183B56]">No courses found</h3>
              <p className="mt-2 text-sm text-[#6A839A]">
                No real courses match your current search or filter yet. Add courses from the organization dashboard and they will appear here.
              </p>
            </div>
          )}
        </div>
      </div>

      {pendingEnrollmentCourse && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[rgba(232,244,248,0.82)] backdrop-blur-sm p-4 sm:items-center">
          <div className="w-full max-w-lg overflow-hidden rounded-[30px] border border-[#D7E8F4] bg-white shadow-[0_24px_70px_rgba(47,81,106,0.20)]">
            <div className="flex items-start justify-between border-b border-[#E3ECF4] bg-[linear-gradient(135deg,#F4FBF8_0%,#EAF4FF_52%,#FFF7EC_100%)] px-5 py-5">
              <div>
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-white font-semibold text-[#2E63C3] shadow-sm">
                  {getCourseMonogram(pendingEnrollmentCourse)}
                </div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#6A839A]">Course Enrollment</p>
                <h3 className="mt-1 text-2xl font-semibold leading-tight text-[#183B56]">{pendingEnrollmentCourse.title}</h3>
                <p className="mt-1 text-sm text-[#6A839A]">
                  {pendingEnrollmentCourse.category} · {pendingEnrollmentCourse.duration}
                </p>
              </div>
              <button
                onClick={() => {
                  setPendingEnrollmentCourse(null);
                  setApprovedVerificationForEnrollment(null);
                  setEnrollmentNotice('');
                }}
                className="rounded-full p-2 text-[#6A839A] transition-colors hover:bg-[#F4F8FB] hover:text-[#183B56]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="max-h-[62vh] overflow-y-auto px-5 py-5">
              <p className="text-sm leading-7 text-[#58728A]">{pendingEnrollmentCourse.description}</p>
              <div className="mt-5 grid grid-cols-2 gap-3 text-xs text-[#58728A]">
                <div className="rounded-2xl bg-[#F7FBFE] px-4 py-3">
                  <BookOpen className="mb-2 h-4 w-4 text-[#2E63C3]" />
                  <p className="font-medium text-[#173B57]">{pendingEnrollmentCourse.modules?.length || 1} modules</p>
                  <p className="mt-0.5">Guided structure</p>
                </div>
                <div className="rounded-2xl bg-[#F7FBFE] px-4 py-3">
                  <Award className="mb-2 h-4 w-4 text-[#2E63C3]" />
                  <p className="font-medium text-[#173B57]">{pendingEnrollmentCourse.certificateEnabled ? 'Certificate' : 'No certificate'}</p>
                  <p className="mt-0.5">{pendingEnrollmentCourse.certificateEnabled ? 'Included' : 'Not included'}</p>
                </div>
                <div className="rounded-2xl bg-[#F7FBFE] px-4 py-3">
                  <MessageCircle className="mb-2 h-4 w-4 text-[#2E63C3]" />
                  <p className="font-medium text-[#173B57]">Discussion</p>
                  <p className="mt-0.5">{pendingEnrollmentCourse.discussionEnabled ? 'Enabled' : 'Closed'}</p>
                </div>
                <div className="rounded-2xl bg-[#F7FBFE] px-4 py-3">
                  <CreditCard className="mb-2 h-4 w-4 text-[#2E63C3]" />
                  <p className="font-medium text-[#173B57]">
                    {pendingEnrollmentCourse.pricing?.price
                      ? `${pendingEnrollmentCourse.pricing.currency} ${pendingEnrollmentCourse.pricing.price}`
                      : 'Free'}
                  </p>
                  <p className="mt-0.5">Access price</p>
                </div>
              </div>
              {pendingEnrollmentCourse.learningObjectives?.length ? (
                <div className="mt-5 rounded-2xl border border-[#E3ECF4] bg-white px-4 py-4">
                  <p className="text-sm font-medium text-[#183B56]">Learning objectives</p>
                  <ul className="mt-3 space-y-2 text-sm text-[#58728A]">
                    {pendingEnrollmentCourse.learningObjectives.slice(0, 4).map((objective, index) => (
                      <li key={`${pendingEnrollmentCourse.id}-objective-${index}`} className="flex gap-2">
                        <CheckCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-[#1FC98A]" />
                        <span>{objective}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {pendingEnrollmentCourse.pricing?.isFreeForRefugees && userProfile.userType === 'refugee' ? (
                <div className="mt-5 rounded-3xl border border-[#BFE2D4] bg-[linear-gradient(180deg,#F7FFFB_0%,#F3FAFF_100%)] p-4">
                  <div className="mb-4 flex items-start gap-3">
                    <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-[#1FC98A]">
                      <ShieldCheck className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[#183B56]">
                        {approvedVerificationForEnrollment ? 'Verified refugee access approved' : 'Free access for verified refugees'}
                      </p>
                      <p className="mt-1 text-xs leading-5 text-[#58728A]">
                        {pendingEnrollmentCourse.enrollmentStatus === 'pending_verification'
                          ? 'Your request is waiting for admin review. Access will unlock automatically after approval.'
                          : verificationCheckBusy
                          ? 'Checking your verification approval...'
                          : approvedVerificationForEnrollment
                          ? 'Your verification has been approved. Confirm enrollment to unlock this course for free.'
                          : 'Submit your verification details once. After admin approval, eligible courses unlock automatically.'}
                      </p>
                    </div>
                  </div>
                  {pendingEnrollmentCourse.enrollmentStatus === 'pending_verification' ? (
                    <div className="rounded-2xl border border-amber-200 bg-white px-4 py-3 text-sm text-amber-700">
                      Access request pending review
                    </div>
                  ) : approvedVerificationForEnrollment ? (
                    <div className="rounded-2xl border border-emerald-200 bg-white px-4 py-3 text-sm text-emerald-700">
                      Approved verification ID: {approvedVerificationForEnrollment.refugee_id_number || approvedVerificationForEnrollment.id}
                    </div>
                  ) : (
                    <>
                      <Input
                        value={refugeeIdNumber}
                        onChange={(event) => setRefugeeIdNumber(event.target.value)}
                        placeholder="Refugee ID or case number"
                        className="mb-3 h-12 rounded-2xl border-[#CFE4F4] bg-white"
                      />
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Input
                          value={verificationCountry}
                          onChange={(event) => setVerificationCountry(event.target.value)}
                          placeholder="Country"
                          className="h-12 rounded-2xl border-[#CFE4F4] bg-white"
                        />
                        <Input
                          value={verificationOrganization}
                          onChange={(event) => setVerificationOrganization(event.target.value)}
                          placeholder="Organization or agency"
                          className="h-12 rounded-2xl border-[#CFE4F4] bg-white"
                        />
                      </div>
                      <Input
                        value={verificationDocumentName}
                        onChange={(event) => setVerificationDocumentName(event.target.value)}
                        placeholder="Document name or reference"
                        className="mt-3 h-12 rounded-2xl border-[#CFE4F4] bg-white"
                      />
                      <textarea
                        value={verificationDetails}
                        onChange={(event) => setVerificationDetails(event.target.value)}
                        placeholder="Verification description or details"
                        className="mt-3 min-h-24 w-full rounded-2xl border border-[#CFE4F4] bg-white px-4 py-3 text-sm text-[#173B57] outline-none focus:border-[#8DB7DF] focus:ring-2 focus:ring-[#D8E6F2]"
                      />
                      <textarea
                        value={verificationComments}
                        onChange={(event) => setVerificationComments(event.target.value)}
                        placeholder="Additional comments"
                        className="mt-3 min-h-20 w-full rounded-2xl border border-[#CFE4F4] bg-white px-4 py-3 text-sm text-[#173B57] outline-none focus:border-[#8DB7DF] focus:ring-2 focus:ring-[#D8E6F2]"
                      />
                      <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-[#B9D8EE] bg-white px-4 py-4 text-sm font-medium text-[#2E63C3] transition-colors hover:bg-[#F4FAFF]">
                        <Upload className="h-4 w-4" />
                        Upload supporting documents
                        <input type="file" multiple className="hidden" onChange={handleVerificationDocumentUpload} />
                      </label>
                      {verificationDocuments.length > 0 && (
                        <div className="mt-3 space-y-2">
                          {verificationDocuments.map((document, index) => (
                            <div key={`${document.name}-${index}`} className="rounded-xl bg-white px-3 py-2 text-xs text-[#58728A]">
                              {document.name}
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              ) : pendingEnrollmentCourse.pricing?.price ? (
                <div className="mt-5 rounded-3xl border border-[#D7E8F4] bg-[#F7FBFE] p-4">
                  <div className="mb-3 flex items-center gap-2 text-sm font-medium text-[#183B56]">
                    <FileText className="h-4 w-4 text-[#2E63C3]" />
                    Payment and receipt
                  </div>
                  <Input
                    value={paymentPromotionCode}
                    onChange={(event) => setPaymentPromotionCode(event.target.value)}
                    placeholder="Promotion code"
                    className="h-12 rounded-2xl border-[#D7E8F4]"
                  />
                </div>
              ) : null}
              {enrollmentNotice && (
                <p className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-700">{enrollmentNotice}</p>
              )}
            </div>

            <div className="flex gap-3 border-t border-[#E3ECF4] bg-white px-5 py-4">
              <button
                onClick={() => {
                  setPendingEnrollmentCourse(null);
                  setApprovedVerificationForEnrollment(null);
                  setEnrollmentNotice('');
                }}
                className="flex-1 rounded-2xl border border-[#D7E8F4] bg-white px-4 py-3.5 text-sm font-medium text-[#58728A] transition-colors hover:bg-[#F7FBFE]"
              >
                Cancel
              </button>
              <button
                onClick={confirmEnrollment}
                disabled={enrollmentBusy || verificationCheckBusy || pendingEnrollmentCourse.enrollmentStatus === 'pending_verification'}
                className="flex-1 rounded-2xl bg-[#1FC98A] px-4 py-3.5 text-sm font-semibold text-white shadow-[0_12px_26px_rgba(31,201,138,0.25)] transition-colors hover:bg-[#19B87D] disabled:cursor-not-allowed disabled:opacity-70"
              >
                {enrollmentBusy || verificationCheckBusy
                  ? 'Processing...'
                  : pendingEnrollmentCourse.enrollmentStatus === 'pending_verification'
                  ? 'Pending Review'
                  : approvedVerificationForEnrollment
                  ? 'Unlock Free Access'
                  : 'Confirm Enroll'}
              </button>
            </div>
          </div>
        </div>
      )}

      {activeLearningCourse && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[rgba(23,59,87,0.26)] p-3 backdrop-blur-sm sm:items-center">
          <div className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-[30px] border border-[#D8E6F2] bg-white shadow-[0_28px_80px_rgba(47,81,106,0.25)]">
            <div className="flex items-start justify-between gap-4 border-b border-[#E8F0F7] bg-[linear-gradient(135deg,#F7FBFE_0%,#EFF7FF_58%,#F7FFFB_100%)] px-5 py-5">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#8BA0B3]">Learning Session</p>
                <h2 className="truncate text-2xl font-semibold text-[#173B57]">{activeLearningCourse.title}</h2>
                <p className="mt-1 text-sm text-[#688096]">
                  {activeLessonCount} lessons · {activeLearningCourse.progress}% complete
                </p>
              </div>
              <button onClick={() => setActiveLearningCourse(null)} className="rounded-full p-2 text-[#6A839A] hover:bg-white hover:text-[#173B57]">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid min-h-0 flex-1 lg:grid-cols-[300px_1fr]">
              <aside className="max-h-[72vh] overflow-y-auto border-b border-[#E8F0F7] bg-[#FBFDFF] px-4 py-5 lg:border-b-0 lg:border-r">
                <div className="mb-5 h-2 overflow-hidden rounded-full bg-[#E5EEF5]">
                  <div className="h-full rounded-full bg-[#1FC98A]" style={{ width: `${activeLearningCourse.progress}%` }} />
                </div>
                <div className="space-y-5">
                  {(activeLearningCourse.modules || []).map((module, moduleIndex) => (
                    <section key={module.id} className="space-y-3">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#7890A5]">Module {moduleIndex + 1}</p>
                        <h3 className="text-sm font-semibold text-[#173B57]">{module.title}</h3>
                        {module.description && <p className="mt-1 text-xs leading-5 text-[#688096]">{module.description}</p>}
                      </div>
                      <div className="space-y-2">
                        {(module.lessons || []).map((lesson, lessonIndex) => {
                          const completed = activeCompletedLessonIds.includes(lesson.id);
                          const active = moduleIndex === activeModuleIndex && lessonIndex === activeLessonIndex;
                          return (
                            <button
                              key={lesson.id}
                              onClick={() => {
                                setActiveModuleIndex(moduleIndex);
                                setActiveLessonIndex(lessonIndex);
                                setQuizAnswers({});
                                setAssignmentResponse('');
                                setVideoState('idle');
                              }}
                              className={`w-full rounded-2xl border px-3 py-3 text-left transition-colors ${
                                active
                                  ? 'border-[#2E63C3] bg-[#EEF4FF] shadow-sm'
                                  : completed
                                  ? 'border-emerald-200 bg-emerald-50'
                                  : 'border-[#E1ECF4] bg-white hover:bg-[#F5FAFE]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="line-clamp-2 text-sm font-medium text-[#173B57]">{lesson.title}</span>
                                {completed && <CheckCircle className="h-4 w-4 flex-shrink-0 text-emerald-600" />}
                              </div>
                              <p className="mt-1 text-xs capitalize text-[#688096]">{lesson.type} {lesson.duration ? `· ${lesson.duration}` : ''}</p>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  ))}
                </div>
              </aside>

              <main className="max-h-[72vh] overflow-y-auto px-5 py-5 sm:px-7">
                {activeLesson ? (
                  <div className="mx-auto max-w-3xl">
                    <div className="mb-6 flex flex-wrap items-start justify-between gap-3 border-b border-[#E8F0F7] pb-4">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#7890A5]">
                          {activeModule?.title || 'Course'} · Lesson {activeLessonFlatIndex + 1} of {activeLessonCount}
                        </p>
                        <h3 className="mt-1 text-2xl font-semibold leading-tight text-[#173B57]">{activeLesson.title}</h3>
                      </div>
                      <span className="rounded-full bg-[#F3F7FB] px-3 py-1 text-xs font-medium capitalize text-[#58728A]">
                        {activeLesson.type}
                      </span>
                    </div>

                    {renderActiveLessonContent()}

                    <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-[#E8F0F7] pt-5">
                      <button
                        onClick={() => goToLessonByFlatIndex(activeLessonFlatIndex - 1)}
                        disabled={activeLessonFlatIndex <= 0}
                        className="inline-flex items-center gap-2 rounded-2xl border border-[#D8E6F2] bg-white px-4 py-3 text-sm font-medium text-[#58728A] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <ChevronLeft className="h-4 w-4" />
                        Previous
                      </button>
                      <button
                        onClick={markActiveLessonComplete}
                        className="inline-flex items-center gap-2 rounded-2xl bg-[#1FC98A] px-4 py-3 text-sm font-semibold text-white shadow-[0_12px_26px_rgba(31,201,138,0.22)] hover:bg-[#19B87D]"
                      >
                        <CheckCircle className="h-4 w-4" />
                        {activeLessonCompleted ? 'Completed' : 'Mark Lesson Complete'}
                      </button>
                      <button
                        onClick={() => goToLessonByFlatIndex(activeLessonFlatIndex + 1)}
                        disabled={activeLessonFlatIndex >= activeLessonCount - 1}
                        className="inline-flex items-center gap-2 rounded-2xl border border-[#D8E6F2] bg-white px-4 py-3 text-sm font-medium text-[#58728A] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        Next
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-3xl border border-dashed border-[#D8E6F2] bg-[#F8FBFE] px-6 py-12 text-center">
                    <BookOpen className="mx-auto mb-3 h-10 w-10 text-[#9BB4C8]" />
                    <p className="text-[#173B57]">No lessons were added to this course yet.</p>
                  </div>
                )}
              </main>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
