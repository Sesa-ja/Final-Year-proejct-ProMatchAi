import type { UserProfile } from '../App';
import type { AdminApplication, AdminCourse, AdminJob } from '../types/admin';

export type AssistantIntent =
  | 'jobs'
  | 'applications'
  | 'courses'
  | 'course_access'
  | 'payments'
  | 'certifications'
  | 'employer'
  | 'interviews'
  | 'skills'
  | 'profile'
  | 'verification'
  | 'navigation'
  | 'support'
  | 'unknown';

export interface AssistantContext {
  profile: UserProfile;
  jobs: AdminJob[];
  courses: AdminCourse[];
  applications: AdminApplication[];
  verifications?: Array<Record<string, any>>;
  enrollments?: Array<Record<string, any>>;
  payments?: Array<Record<string, any>>;
  supportTickets?: Array<Record<string, any>>;
}

export interface AssistantResponse {
  answer: string;
  confidence: number;
  intent: AssistantIntent;
  shouldEscalate: boolean;
  suggestedActions: string[];
  sources: string[];
  model: string;
}

const includesAny = (text: string, words: string[]) => words.some((word) => text.includes(word));

export const detectAssistantIntent = (message: string): AssistantIntent => {
  const text = message.toLowerCase();
  if (
    includesAny(text, ['payment', 'payments', 'pay', 'paid', 'price', 'cost', 'fee', 'checkout', 'billing', 'refund', 'invoice', 'promo', 'promotion', 'charge', 'charged', 'wrong amount', 'failed', 'cannot pay', "can't pay", 'can not pay']) ||
    (includesAny(text, ['charged', 'charge', 'wrong amount', 'refund']) && includesAny(text, ['course', 'courses']))
  ) return 'payments';
  if (
    includesAny(text, ['access', 'who can', 'other people', 'someone else', 'share', 'shared', 'public', 'private', 'permission']) &&
    includesAny(text, ['course', 'courses', 'lesson', 'lessons', 'materials', 'learn'])
  ) return 'course_access';
  if (includesAny(text, ['human', 'agent', 'support', 'ticket', 'complaint', 'problem', 'bug'])) return 'support';
  if (includesAny(text, ['verify', 'verification', 'refugee id', 'document', 'approved', 'rejected'])) return 'verification';
  if (includesAny(text, ['interview', 'schedule', 'meeting', 'invite', 'appointment'])) return 'interviews';
  if (includesAny(text, ['application', 'applied', 'status', 'shortlisted', 'accepted', 'rejected'])) return 'applications';
  if (includesAny(text, ['course', 'learn', 'lesson', 'training', 'study', 'enroll'])) return 'courses';
  if (includesAny(text, ['certificate', 'certification', 'badge', 'completed'])) return 'certifications';
  if (includesAny(text, ['job', 'opportunity', 'apprentice', 'company', 'employer', 'work'])) return 'jobs';
  if (includesAny(text, ['skill', 'language', 'career path', 'recommend', 'guidance'])) return 'skills';
  if (includesAny(text, ['profile', 'cv', 'resume', 'phone', 'email', 'education', 'experience'])) return 'profile';
  if (includesAny(text, ['where', 'how do i', 'tab', 'page', 'find', 'open', 'navigate'])) return 'navigation';
  return 'unknown';
};

const list = (items: string[], fallback = 'none yet') => (items.length ? items.join(', ') : fallback);

const activeApplications = (applications: AdminApplication[]) =>
  applications.filter((application) => !['accepted', 'rejected'].includes(application.status));

const topMatchingJobs = (profile: UserProfile, jobs: AdminJob[]) => {
  const skills = new Set((profile.skills || []).map((skill) => skill.toLowerCase()));
  return jobs
    .filter((job) => !job.status || job.status === 'active')
    .map((job) => {
      const requiredSkills = (job.requiredSkills || []).map((skill) => skill.toLowerCase());
      const matchedSkills = requiredSkills.filter((skill) => skills.has(skill));
      const score = requiredSkills.length ? matchedSkills.length / requiredSkills.length : 0.35;
      return { job, score, matchedSkills };
    })
    .sort((left, right) => right.score - left.score)
    .slice(0, 3);
};

const profileGaps = (profile: UserProfile) => {
  const gaps: string[] = [];
  if (!profile.phone) gaps.push('add a phone number');
  if (!profile.location) gaps.push('add your current location');
  if (!profile.summary && !profile.bio) gaps.push('write a short career summary');
  if (!profile.education?.length) gaps.push('add education history');
  if (!profile.experience?.length) gaps.push('add work or volunteer experience');
  if ((profile.skills || []).length < 5) gaps.push('add at least five skills');
  if (!profile.earnedCertificates?.length && !profile.badges?.length) gaps.push('complete a course to earn a certificate or badge');
  return gaps;
};

const formatCoursePrice = (course: AdminCourse) => {
  const pricing = course.pricing;
  if (!pricing) return `${course.title}: price is not published in the course data`;
  if (Number(pricing.price || 0) <= 0) return `${course.title}: free`;
  const refugeeCopy = pricing.isFreeForRefugees ? ', free for verified refugees' : '';
  return `${course.title}: ${pricing.currency || 'USD'} ${pricing.price}${refugeeCopy}`;
};

const latestEnrollmentSummary = (context: AssistantContext) => {
  const enrollments = context.enrollments || [];
  if (!enrollments.length) return 'I do not see an existing course enrollment record for you yet.';
  return enrollments
    .slice(0, 3)
    .map((enrollment) => {
      const status = String(enrollment.status || 'unknown').replace(/_/g, ' ');
      const accessType = String(enrollment.access_type || enrollment.accessType || 'unknown').replace(/_/g, ' ');
      const title = enrollment.data?.courseTitle || enrollment.courseTitle || enrollment.course_id || enrollment.courseId || 'Course';
      return `- ${title}: ${status}, access type ${accessType}`;
    })
    .join('\n');
};

const courseAccessSummary = (context: AssistantContext) => {
  const activeCourses = context.courses.filter((course) => !course.status || course.status === 'active');
  const enrolledCourseIds = new Set(
    (context.enrollments || [])
      .filter((enrollment) => ['active', 'completed'].includes(String(enrollment.status)))
      .map((enrollment) => String(enrollment.course_id || enrollment.courseId)),
  );
  const unlocked = activeCourses.filter((course) => enrolledCourseIds.has(String(course.id)));
  return {
    activeCourseCount: activeCourses.length,
    unlockedCourseTitles: unlocked.map((course) => course.title).slice(0, 5),
  };
};

export const buildAssistantContextSummary = (context: AssistantContext) => {
  const profile = context.profile;
  const latestVerification = (context.verifications || [])[0];
  return [
    `User: ${profile.name || 'User'} (${profile.userType || 'refugee'})`,
    `Location: ${profile.location || 'not set'}`,
    `Skills: ${list(profile.skills || [])}`,
    `Languages: ${list(profile.languages || [])}`,
    `Education entries: ${profile.education?.length || 0}`,
    `Experience entries: ${profile.experience?.length || 0}`,
    `Completed courses: ${profile.completedCourses || 0}`,
    `Certificates: ${list((profile.earnedCertificates || []).map((certificate) => certificate.certificateName || certificate.courseTitle))}`,
    `Applications: ${context.applications.length}`,
    `Active applications: ${activeApplications(context.applications).length}`,
    `Available jobs: ${context.jobs.filter((job) => !job.status || job.status === 'active').length}`,
    `Available courses: ${context.courses.filter((course) => !course.status || course.status === 'active').length}`,
    `Course pricing: ${context.courses.filter((course) => !course.status || course.status === 'active').slice(0, 5).map(formatCoursePrice).join('; ') || 'none loaded'}`,
    `Course enrollments: ${context.enrollments?.length || 0}`,
    `Course payments: ${context.payments?.length || 0}`,
    `Latest verification: ${latestVerification?.status || 'none found'}`,
  ].join('\n');
};

export const generateLocalAssistantResponse = (
  message: string,
  context: AssistantContext,
  previousMessages: Array<{ role: string; content: string }> = [],
): AssistantResponse => {
  const intent = detectAssistantIntent(message);
  const profile = context.profile;
  const lastAssistantTopic = previousMessages
    .slice()
    .reverse()
    .find((item) => item.role === 'assistant')?.content || '';
  const effectiveIntent = intent === 'unknown' && lastAssistantTopic ? detectAssistantIntent(lastAssistantTopic) : intent;
  const gaps = profileGaps(profile);
  const matches = topMatchingJobs(profile, context.jobs);
  const courses = context.courses.filter((course) => !course.status || course.status === 'active').slice(0, 3);
  const applications = context.applications.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const latestVerification = (context.verifications || [])[0];
  const latestVerificationStatus = String(latestVerification?.status || '').replace(/_/g, ' ');
  const accessSummary = courseAccessSummary(context);

  if (effectiveIntent === 'jobs') {
    const matchText = matches.length
      ? matches.map(({ job, matchedSkills }) => `- ${job.title} at ${job.company}${matchedSkills.length ? `, matching ${matchedSkills.join(', ')}` : ''}`).join('\n')
      : 'I do not see active jobs loaded yet.';
    return {
      answer: `Based on your profile, your strongest skills are ${list((profile.skills || []).slice(0, 5))}.\n\nGood opportunities to review:\n${matchText}\n\nGo to the Jobs tab to compare matches and apply. If a job asks for missing skills, use the Learn tab before applying.`,
      confidence: matches.length ? 0.84 : 0.62,
      intent: 'jobs',
      shouldEscalate: false,
      suggestedActions: ['Open Jobs tab', 'Update skills', 'Review matching courses'],
      sources: ['profile.skills', 'jobs'],
      model: 'local-platform-engine',
    };
  }

  if (effectiveIntent === 'applications') {
    const appText = applications.length
      ? applications.slice(0, 4).map((application) => `- ${application.jobTitle || 'Opportunity'} at ${application.company || 'Employer'}: ${application.status.replace(/_/g, ' ')}`).join('\n')
      : 'You have not submitted any applications yet.';
    return {
      answer: `${appText}\n\nYou can track details in Profile > My Applications. Interview proposals and status changes also appear in Notifications.`,
      confidence: 0.87,
      intent: 'applications',
      shouldEscalate: false,
      suggestedActions: ['Open Profile tab', 'Check Notifications', 'Apply to recommended jobs'],
      sources: ['applications'],
      model: 'local-platform-engine',
    };
  }

  if (effectiveIntent === 'payments') {
    const activeCourses = context.courses.filter((course) => !course.status || course.status === 'active');
    const pricingLines = activeCourses.slice(0, 5).map((course) => `- ${formatCoursePrice(course)}`);
    const hasPricingData = activeCourses.some((course) => Boolean(course.pricing));
    const mentionsFailure = includesAny(message.toLowerCase(), ['failed', 'error', 'stuck', 'charged', 'refund', 'wrong amount', 'cannot pay', "can't pay", 'can not pay']);

    if (mentionsFailure) {
      return {
        answer: `For course payment problems, I can explain the normal flow, but I should not guess about failed charges, refunds, or account-specific payment errors.\n\nNormal flow: open Learn, choose the course, then either request refugee verification for free refugee access when the course allows it, or continue through checkout for paid access. Your visible enrollment records:\n${latestEnrollmentSummary(context)}`,
        confidence: 0.46,
        intent: 'payments',
        shouldEscalate: true,
        suggestedActions: ['Connect with Human Support', 'Open Learn tab', 'Check payment status'],
        sources: ['course_pricing', 'course_enrollments'],
        model: 'local-platform-engine',
      };
    }

    if (!activeCourses.length || !hasPricingData) {
      return {
        answer: `I do not have enough reliable course pricing data loaded to answer this precisely. In the platform, course payment details should be checked from the Learn tab on the selected course. If a course is marked free for verified refugees, submit refugee verification; otherwise paid courses use checkout before access is activated.`,
        confidence: 0.48,
        intent: 'payments',
        shouldEscalate: true,
        suggestedActions: ['Connect with Human Support', 'Open Learn tab'],
        sources: ['course_payment_rules'],
        model: 'local-platform-engine',
      };
    }

    return {
      answer: `Course payments are handled from the Learn tab.\n\nHow access works:\n1. If the course is free, you can enroll directly.\n2. If it is free for verified refugees, submit refugee verification first. Your latest verification status is ${latestVerificationStatus || 'not submitted'}.\n3. If the course has a price and is not covered by refugee access, checkout creates a paid enrollment after payment is confirmed.\n\nVisible course prices:\n${pricingLines.join('\n')}\n\nYour enrollment records:\n${latestEnrollmentSummary(context)}`,
      confidence: 0.84,
      intent: 'payments',
      shouldEscalate: false,
      suggestedActions: ['Open Learn tab', 'Check verification status', 'Continue checkout'],
      sources: ['courses.pricing', 'course_enrollments', 'refugee_verifications'],
      model: 'local-platform-engine',
    };
  }

  if (effectiveIntent === 'course_access') {
    const unlockedText = accessSummary.unlockedCourseTitles.length
      ? accessSummary.unlockedCourseTitles.join(', ')
      : 'none found in your current enrollment records';

    return {
      answer: `Other users can access courses only through their own account and eligibility. They do not get access to your personal enrollment, progress, certificates, or private course materials.\n\nHow course access works on ProMatchAI:\n1. Active courses can appear in the Learn tab for eligible users.\n2. Lessons, videos, and materials require that user to have active or completed enrollment.\n3. A verified refugee may unlock eligible free-refugee courses after approval.\n4. Paid courses require checkout/payment confirmation before access becomes active.\n5. Admins and the course owner/instructor can manage or review course content.\n\nYour currently unlocked course access from enrollment records: ${unlockedText}.`,
      confidence: 0.86,
      intent: 'course_access',
      shouldEscalate: false,
      suggestedActions: ['Open Learn tab', 'Check enrollments', 'Review verification status'],
      sources: ['course_access_rules', 'course_enrollments', 'course_media_permissions'],
      model: 'local-platform-engine',
    };
  }

  if (effectiveIntent === 'courses' || effectiveIntent === 'certifications') {
    const courseText = courses.length
      ? courses.map((course) => `- ${course.title}${course.certificateName ? `, certificate: ${course.certificateName}` : ''}`).join('\n')
      : 'No active courses are loaded yet.';
    return {
      answer: `Use the Learn tab to enroll, watch lessons, access materials, and earn certificates when available.\n\nRecommended courses:\n${courseText}\n\nYour completed courses: ${profile.completedCourses || 0}. Your certificates: ${list((profile.earnedCertificates || []).map((certificate) => certificate.certificateName || certificate.courseTitle))}.`,
      confidence: courses.length ? 0.86 : 0.64,
      intent: effectiveIntent,
      shouldEscalate: false,
      suggestedActions: ['Open Learn tab', 'Review certificates in Profile', 'Request refugee verification if free access is needed'],
      sources: ['courses', 'profile.earnedCertificates', 'profile.completedCourses'],
      model: 'local-platform-engine',
    };
  }

  if (effectiveIntent === 'verification') {
    const status = latestVerification?.status ? String(latestVerification.status).replace(/_/g, ' ') : 'not submitted';
    return {
      answer: `Your latest refugee verification status is: ${status}.\n\nVerification is used for eligibility checks such as free refugee course access. If more information is required, review the admin note, update the requested documents, and watch Notifications for changes.`,
      confidence: latestVerification ? 0.88 : 0.72,
      intent: 'verification',
      shouldEscalate: false,
      suggestedActions: ['Open Learn tab', 'Check Notifications', 'Submit updated documents'],
      sources: ['refugee_verifications'],
      model: 'local-platform-engine',
    };
  }

  if (effectiveIntent === 'interviews') {
    const interviewApps = applications.filter((application) => application.status === 'interview_scheduled' || application.interviewProposedAt);
    const interviewText = interviewApps.length
      ? interviewApps.map((application) => `- ${application.jobTitle || 'Opportunity'}: ${application.interviewProposedAt ? new Date(application.interviewProposedAt).toLocaleString() : 'time pending'} (${application.interviewMode || 'mode pending'})`).join('\n')
      : 'I do not see any scheduled interviews yet.';
    return {
      answer: `${interviewText}\n\nWhen an employer sends an interview invitation, you can accept, decline, or request a change from your application details. Notifications will show new interview updates.`,
      confidence: 0.82,
      intent: 'interviews',
      shouldEscalate: false,
      suggestedActions: ['Open Profile > My Applications', 'Check Notifications', 'Prepare your CV'],
      sources: ['applications', 'shortlists'],
      model: 'local-platform-engine',
    };
  }

  if (effectiveIntent === 'skills' || effectiveIntent === 'profile') {
    const gapText = gaps.length ? gaps.map((gap, index) => `${index + 1}. ${gap}`).join('\n') : 'Your core profile fields look complete.';
    return {
      answer: `Your current strengths are ${list((profile.skills || []).slice(0, 6))}.\n\nProfile improvements that can help employers understand you better:\n${gapText}\n\nAfter updating your profile, revisit Jobs to see better matches and use Learn to close skill gaps.`,
      confidence: 0.9,
      intent: effectiveIntent,
      shouldEscalate: false,
      suggestedActions: ['Open Profile tab', 'Add skills', 'Download or update CV'],
      sources: ['profile'],
      model: 'local-platform-engine',
    };
  }

  if (effectiveIntent === 'navigation') {
    return {
      answer: 'Use Home for your overview, Jobs for opportunities and applications, Learn for courses and certificates, Profile for your CV, applications, verification, and account details, and Notifications for status updates from employers, admins, and support.',
      confidence: 0.82,
      intent: 'navigation',
      shouldEscalate: false,
      suggestedActions: ['Open Home', 'Open Jobs', 'Open Learn', 'Open Profile'],
      sources: ['platform_navigation'],
      model: 'local-platform-engine',
    };
  }

  if (effectiveIntent === 'support') {
    return {
      answer: 'I will try to help first. If this needs a person, I can prepare a Human Support request with this conversation history, but I will only create the ticket after you confirm.',
      confidence: 0.78,
      intent: 'support',
      shouldEscalate: true,
      suggestedActions: ['Confirm human support', 'Add more details'],
      sources: ['support_workflow'],
      model: 'local-platform-engine',
    };
  }

  return {
    answer: 'I could not fully assist with your request. Would you like to connect with Human Support for more detailed help?',
    confidence: 0.35,
    intent: 'unknown',
    shouldEscalate: true,
    suggestedActions: ['Confirm human support'],
    sources: ['fallback'],
    model: 'local-platform-engine',
  };
};
