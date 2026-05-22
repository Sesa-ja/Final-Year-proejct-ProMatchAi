import { Hono } from 'npm:hono';
import { cors } from 'npm:hono/cors';
import { logger } from 'npm:hono/logger';
import { createClient } from "jsr:@supabase/supabase-js@2.49.8";
import * as kv from './db_store.ts';
import {
  buildAssistantContextSummary,
  generateLocalAssistantResponse,
  type AssistantContext,
} from '../../../src/utils/aiCareerAssistant.ts';
import {
  DEFAULT_RECOMMENDATION_WEIGHTS,
  normalizeCandidateProfile,
  normalizeOpportunityProfile,
  recommendCandidatesForOpportunity,
  recommendOpportunitiesForCandidate,
} from '../../../src/utils/recommendations.ts';
import { computeProfileAchievements } from '../../../src/utils/profileAchievements.ts';

const app = new Hono();

// Middleware
app.use('*', cors());
app.use('*', logger(console.log));

// Helper function to generate IDs
const generateId = () => `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

const defaultPartnerOrganizations = [
  {
    id: 'unhcr',
    name: 'UNHCR',
    subtitle: 'UN Refugee Agency',
    description: 'The UN Refugee Agency protects people forced to flee their homes due to conflict and persecution. UNHCR provides shelter, food, water, medical care, and protection services.',
    website: 'https://www.unhcr.org',
    icon: 'building',
    accent: 'blue',
  },
  {
    id: 'uca',
    name: 'University of Central Asia',
    subtitle: 'Education & Training',
    description: 'A secular, not-for-profit university serving Central Asia with education and research programs focused on mountain societies and regional development.',
    website: 'https://www.ucentralasia.org',
    icon: 'graduation',
    accent: 'green',
  },
  {
    id: 'can',
    name: 'Central Asia Network',
    subtitle: 'Regional Support',
    description: 'A regional network supporting refugees and displaced people across Central Asia through job placement, skills training, and community services.',
    website: '#',
    icon: 'users',
    accent: 'purple',
  },
];

const authClient = () => createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_ANON_KEY")!,
);

const serviceClient = () => createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

const getAuthContext = async (c: any) => {
  const authorization = c.req.header("Authorization") || "";
  const token = authorization.replace(/^Bearer\s+/i, "");
  if (!token) return { user: null, profile: null };

  const { data, error } = await authClient().auth.getUser(token);
  if (error || !data.user) return { user: null, profile: null };

  const kvProfile = await kv.get(`user:${data.user.id}`);
  let profile = kvProfile;

  if (!profile) {
    try {
      const { data: profileRow } = await serviceClient()
        .from('profiles')
        .select('*')
        .eq('id', data.user.id)
        .maybeSingle();

      if (profileRow) {
        profile = {
          ...(profileRow.data || {}),
          id: profileRow.id,
          email: profileRow.email || data.user.email || '',
          name: profileRow.name || profileRow.data?.name || data.user.email || 'User',
          role: profileRow.role || profileRow.data?.role || 'refugee',
          userType: profileRow.role || profileRow.data?.userType || 'refugee',
        };
      }
    } catch (profileError) {
      console.log('Could not load profile row for auth context:', profileError);
    }
  }

  return { user: data.user, profile };
};

const requireAuth = async (c: any) => {
  const context = await getAuthContext(c);
  if (!context.user) {
    return { error: c.json({ success: false, error: "Authentication required" }, 401), context };
  }
  return { context };
};

const getContextRole = (context: any) =>
  context.profile?.role ||
  context.profile?.userType ||
  context.user?.user_metadata?.role ||
  context.user?.user_metadata?.userType ||
  "refugee";

const hasEmployerSignal = (profile: any) =>
  Boolean(
    profile?.employerOrganizationId ||
    profile?.organizationName ||
    profile?.organization_name ||
    profile?.organizationDescription ||
    profile?.industry ||
    profile?.website,
  );

const requireAdminOrEmployer = async (c: any) => {
  const result = await requireAuth(c);
  if (result.error) return result;

  const role = getContextRole(result.context);
  if (role !== "admin" && role !== "employer" && !hasEmployerSignal(result.context.profile)) {
    return { error: c.json({ success: false, error: "Employer or admin role required" }, 403), context: result.context };
  }
  return result;
};

const requireAdmin = async (c: any) => {
  const result = await requireAuth(c);
  if (result.error) return result;

  if (getContextRole(result.context) !== "admin") {
    return { error: c.json({ success: false, error: "Admin role required" }, 403), context: result.context };
  }
  return result;
};

const assertRequired = (body: any, fields: string[]) => {
  for (const field of fields) {
    if (body[field] === undefined || body[field] === null || String(body[field]).trim() === "") {
      throw new Error(`${field} is required`);
    }
  }
};

const listCourseMediaFiles = async (
  bucket: any,
  prefix: string,
): Promise<Array<{ path: string; updatedAt: string }>> => {
  const cleanPrefix = prefix.replace(/^\/+|\/+$/g, '');
  const { data, error } = await bucket.list(cleanPrefix, {
    limit: 100,
    sortBy: { column: 'updated_at', order: 'desc' },
  });

  if (error || !data) return [];

  const entries = await Promise.all(
    data.map(async (entry: any) => {
      const entryPath = `${cleanPrefix}/${entry.name}`.replace(/^\/+/, '');
      const isFolder = !entry.id && !entry.metadata?.size;
      if (isFolder) return listCourseMediaFiles(bucket, entryPath);
      return [{ path: entryPath, updatedAt: entry.updated_at || entry.created_at || '' }];
    }),
  );

  return entries.flat();
};

const findReplacementCourseMediaPath = async (courseId: string, requestedPath: string, requestedLessonId = '') => {
  const bucket = serviceClient().storage.from('course-media');
  const parts = requestedPath.split('/');
  const lessonId = requestedLessonId || (parts[2] === 'videos' || parts[2] === 'resources' ? parts[3] : '');
  const candidatePrefixes = [
    parts.length > 1 ? parts.slice(0, -1).join('/') : '',
    lessonId ? `courses/${courseId}/videos/${lessonId}` : '',
    lessonId ? `courses/${courseId}/resources/${lessonId}` : '',
    `courses/${courseId}/videos`,
    `courses/${courseId}/resources`,
  ].filter(Boolean);

  const seen = new Set<string>();
  const allFiles: Array<{ path: string; updatedAt: string }> = [];

  for (const prefix of candidatePrefixes) {
    if (seen.has(prefix)) continue;
    seen.add(prefix);
    allFiles.push(...(await listCourseMediaFiles(bucket, prefix)));
  }

  return allFiles
    .filter((file) => /\.(mp4|webm|ogg|ogv|mov|m4v|pdf|docx?|pptx?|xlsx?|csv|txt|png|jpe?g|webp)$/i.test(file.path))
    .sort((left, right) => String(right.updatedAt).localeCompare(String(left.updatedAt)))[0]?.path || '';
};

const getLatestApprovedVerification = async (userId: string) => {
  const { data, error } = await serviceClient()
    .from('refugee_verifications')
    .select('*')
    .eq('user_id', userId)
    .eq('status', 'approved')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
};

const getCourseFromStore = async (courseId: string) => {
  if (!courseId) return null;
  const course = await kv.get(`course:${courseId}`);
  if (course) return course;

  const { data } = await serviceClient()
    .from('courses')
    .select('*')
    .eq('id', courseId)
    .maybeSingle();
  return data;
};

const upsertCourseEnrollment = async ({
  userId,
  courseId,
  status,
  accessType,
  verificationId,
  actorId,
  courseTitle,
}: {
  userId: string;
  courseId: string;
  status: 'pending_verification' | 'pending_payment' | 'active' | 'completed' | 'cancelled';
  accessType: 'free_refugee' | 'paid' | 'admin_grant';
  verificationId?: string | null;
  actorId?: string | null;
  courseTitle?: string | null;
}) => {
  const { data: existing, error: existingError } = await serviceClient()
    .from('course_enrollments')
    .select('*')
    .eq('user_id', userId)
    .eq('course_id', courseId)
    .maybeSingle();
  if (existingError) throw new Error(existingError.message);

  const existingData = existing?.data && typeof existing.data === 'object' ? existing.data : {};
  const nextData = {
    ...existingData,
    courseTitle: courseTitle || existingData.courseTitle || null,
    verificationId: verificationId || existingData.verificationId || null,
    activatedBy: status === 'active' ? actorId || existingData.activatedBy || null : existingData.activatedBy || null,
    activatedAt: status === 'active' ? new Date().toISOString() : existingData.activatedAt || null,
  };

  if (existing) {
    if (existing.status === 'completed' && status !== 'completed') return existing;
    if (existing.status === 'active' && status === 'pending_verification') return existing;

    const { data, error } = await serviceClient()
      .from('course_enrollments')
      .update({
        status,
        access_type: accessType,
        data: nextData,
        enrolled_at: existing.enrolled_at || new Date().toISOString(),
      })
      .eq('id', existing.id)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data;
  }

  const { data, error } = await serviceClient()
    .from('course_enrollments')
    .insert({
      id: generateId(),
      user_id: userId,
      course_id: courseId,
      access_type: accessType,
      status,
      progress: 0,
      data: nextData,
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data;
};

const grantApprovedRefugeeCourseAccess = async (verification: any, actorId?: string | null) => {
  const courseId = String(verification?.data?.courseId || verification?.course_id || '');
  if (!verification?.user_id || !courseId) return null;

  const course = await getCourseFromStore(courseId);
  if (course?.status && course.status !== 'active') return null;

  return upsertCourseEnrollment({
    userId: verification.user_id,
    courseId,
    status: 'active',
    accessType: 'free_refugee',
    verificationId: verification.id,
    actorId,
    courseTitle: verification?.data?.courseTitle || course?.title || null,
  });
};

const insertNotification = async (userId: string | undefined | null, notification: {
  title: string;
  message: string;
  type?: string;
  data?: Record<string, any>;
}) => {
  if (!userId) return;
  try {
    await serviceClient().from('notifications').insert({
      id: generateId(),
      user_id: userId,
      title: notification.title,
      message: notification.message,
      type: notification.type || 'message',
      data: notification.data || {},
    });
  } catch (error) {
    console.log('Could not insert notification:', error);
  }
};

const findSupportAssignee = async () => {
  const { data, error } = await serviceClient()
    .from('profiles')
    .select('id,name,email,role')
    .eq('role', 'admin')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data || null;
};

const getSupportAdmins = async () => {
  const { data, error } = await serviceClient()
    .from('profiles')
    .select('id,name,email,role')
    .eq('role', 'admin')
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return data || [];
};

const toSupportMessageResponse = (row: any, profileById = new Map<string, any>()) => {
  const senderProfile = row.sender_id ? profileById.get(String(row.sender_id)) : null;
  return {
    id: row.id,
    ticketId: row.ticket_id,
    senderId: row.sender_id || row.sender_role || 'system',
    senderName: row.metadata?.senderName || senderProfile?.name || (row.sender_role === 'system' ? 'ProMatchAI Support' : 'Support Agent'),
    senderRole: row.sender_role,
    content: row.content,
    createdAt: row.created_at,
  };
};

const toSupportTicketResponse = (row: any, messages: any[] = [], profileById = new Map<string, any>()) => {
  const userProfile = profileById.get(String(row.user_id));
  const assigneeProfile = row.assigned_to ? profileById.get(String(row.assigned_to)) : null;
  return {
    id: row.id,
    userId: row.user_id,
    userName: row.metadata?.userName || userProfile?.name || 'User',
    userEmail: row.metadata?.userEmail || userProfile?.email || '',
    subject: row.subject,
    status: row.status,
    priority: row.priority,
    category: row.category,
    assignedTo: row.assigned_to,
    assignedToName: row.metadata?.assignedToName || assigneeProfile?.name || null,
    confidence: row.confidence === null || row.confidence === undefined ? undefined : Number(row.confidence),
    source: row.source,
    lastMessageAt: row.last_message_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    closedAt: row.closed_at,
    metadata: row.metadata || {},
    messages: messages.map((message) => toSupportMessageResponse(message, profileById)),
  };
};

const fetchSupportProfiles = async (ids: Array<string | null | undefined>) => {
  const profileIds = Array.from(new Set(ids.filter(Boolean).map(String)));
  if (profileIds.length === 0) return new Map<string, any>();
  const { data, error } = await serviceClient()
    .from('profiles')
    .select('id,name,email,role')
    .in('id', profileIds);
  if (error) throw new Error(error.message);
  return new Map((data || []).map((profile: any) => [String(profile.id), profile]));
};

const fetchSupportMessagesByTicketIds = async (ticketIds: string[]) => {
  if (ticketIds.length === 0) return [];
  const { data, error } = await serviceClient()
    .from('support_messages')
    .select('*')
    .in('ticket_id', ticketIds)
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return data || [];
};

const callProductionAssistantModel = async ({
  message,
  history,
  context,
  confidenceThreshold,
  targetLanguage,
}: {
  message: string;
  history: Array<{ role: string; content: string }>;
  context: AssistantContext;
  confidenceThreshold: number;
  targetLanguage?: string;
}) => {
  const apiKey = Deno.env.get('OPENAI_API_KEY');
  if (!apiKey) return null;

  const model = Deno.env.get('OPENAI_ASSISTANT_MODEL') || 'gpt-5.2';
  const systemPrompt = [
    'You are ProMatchAI Career Assistant, a production support assistant for a refugee employability platform.',
    'Use only the supplied platform context. Do not invent jobs, application statuses, course access, verification decisions, interview times, or employer actions.',
    'For course access questions: active courses may be visible in Learn, but lessons/videos/materials require active or completed enrollment, admin access, or course owner/instructor access. Users cannot access another user’s private enrollment, progress, certificates, or support data.',
    'For course payment questions: explain Learn-tab pricing, free verified-refugee access, verification-gated access, pending_payment, and checkout only when grounded in context. Escalate failed charges, refunds, missing prices, or account-specific payment disputes.',
    'If the answer is not grounded in context or platform rules, return shouldEscalate true.',
    'Respond with concise, compassionate, practical guidance. Personalize by role, profile, skills, applications, courses, verifications, and support tickets.',
    `Respond in this user language when possible: ${targetLanguage || context.profile?.language || 'en'}.`,
    `Confidence must be below ${confidenceThreshold} when the answer is uncertain.`,
    'Return only JSON with: answer, confidence, intent, shouldEscalate, suggestedActions, sources.',
  ].join('\n');

  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      input: [
        {
          role: 'system',
          content: systemPrompt,
        },
        {
          role: 'user',
          content: [
            `Platform context:\n${buildAssistantContextSummary(context)}`,
            `Recent conversation:\n${history.map((item) => `${item.role}: ${item.content}`).join('\n')}`,
            `Current question:\n${message}`,
          ].join('\n\n'),
        },
      ],
      text: {
        format: {
          type: 'json_schema',
          name: 'assistant_response',
          schema: {
            type: 'object',
            additionalProperties: false,
            properties: {
              answer: { type: 'string' },
              confidence: { type: 'number' },
              intent: { type: 'string' },
              shouldEscalate: { type: 'boolean' },
              suggestedActions: { type: 'array', items: { type: 'string' } },
              sources: { type: 'array', items: { type: 'string' } },
            },
            required: ['answer', 'confidence', 'intent', 'shouldEscalate', 'suggestedActions', 'sources'],
          },
        },
      },
    }),
  });

  if (!response.ok) {
    console.log('OpenAI assistant request failed:', await response.text());
    return null;
  }

  const result = await response.json();
  const outputText = result.output_text || result.output?.flatMap((item: any) => item.content || [])?.find((item: any) => item.type === 'output_text')?.text;
  if (!outputText) return null;
  const parsed = JSON.parse(outputText);
  return {
    ...parsed,
    confidence: Math.max(0, Math.min(1, Number(parsed.confidence || 0))),
    shouldEscalate: Boolean(parsed.shouldEscalate) || Number(parsed.confidence || 0) < confidenceThreshold,
    model,
  };
};

// ============= USER ROUTES =============

// Get all users (refugees and employers)
app.get('/make-server-215f50be/users', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const users = await kv.getByPrefix('user:');
    const role = auth.context.profile?.role || auth.context.profile?.userType;
    const jobs = role === 'employer' ? await kv.getByPrefix('job:') : [];
    const employerJobIds = new Set(
      jobs
        .filter((job: any) => job.employerId === auth.context.user?.id || job.employer_id === auth.context.user?.id)
        .map((job: any) => String(job.id)),
    );
    const applications = role === 'employer' ? await kv.getByPrefix('application:') : [];
    const applicantIds = new Set(
      applications
        .filter((application: any) => employerJobIds.has(String(application.jobId)))
        .map((application: any) => String(application.userId)),
    );
    const visibleUsers = role === 'admin'
      ? users
      : role === 'employer'
      ? users.filter((user: any) => applicantIds.has(String(user.id)))
      : users.filter((user: any) => user.id === auth.context.user?.id);

    return c.json({
      success: true,
      data: visibleUsers.map((user: any) => ({
        ...user,
        achievements: computeProfileAchievements(user),
      })),
    });
  } catch (error) {
    console.log('Error fetching users:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Get a specific user
app.get('/make-server-215f50be/users/:id', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const id = c.req.param('id');
    const role = auth.context.profile?.role || auth.context.profile?.userType;
    if (auth.context.user?.id !== id && role !== 'admin') {
      return c.json({ success: false, error: 'You can only view your own profile' }, 403);
    }

    const user = await kv.get(`user:${id}`);
    if (!user) {
      return c.json({ success: false, error: 'User not found' }, 404);
    }
    return c.json({
      success: true,
      data: {
        ...user,
        achievements: computeProfileAchievements(user),
      },
    });
  } catch (error) {
    console.log('Error fetching user:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Create a new user
app.post('/make-server-215f50be/users', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const body = await c.req.json();
    const userId = String(body.id || auth.context.user?.id);
    if (userId !== auth.context.user?.id) {
      return c.json({ success: false, error: 'Profile id must match authenticated user' }, 403);
    }
    assertRequired(body, ['email', 'name']);

    const requestedRole = body.role || body.userType || 'refugee';
    const isAdminRegistration = requestedRole === 'admin';
    const adminCode = body.adminRegistrationCode || body.adminCode;
    const expectedAdminCode = Deno.env.get('ADMIN_REGISTRATION_CODE');
    if (isAdminRegistration && (!expectedAdminCode || adminCode !== expectedAdminCode)) {
      return c.json({ success: false, error: 'Invalid admin registration code' }, 403);
    }

    const user = {
      ...body,
      id: userId,
      role: requestedRole,
      userType: requestedRole === 'admin' ? 'employer' : requestedRole,
      achievements: computeProfileAchievements(body),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await kv.set(`user:${userId}`, user);
    return c.json({ success: true, data: user });
  } catch (error) {
    console.log('Error creating user:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Update a user
app.put('/make-server-215f50be/users/:id', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const id = c.req.param('id');
    const role = auth.context.profile?.role || auth.context.profile?.userType;
    if (auth.context.user?.id !== id && role !== 'admin') {
      return c.json({ success: false, error: 'You can only update your own profile' }, 403);
    }

    const body = await c.req.json();
    const existingUser = await kv.get(`user:${id}`);
    if (!existingUser) {
      return c.json({ success: false, error: 'User not found' }, 404);
    }
    const updatedUser = {
      ...existingUser,
      ...body,
      id,
      achievements: computeProfileAchievements({
        ...existingUser,
        ...body,
        id,
      }),
      updatedAt: new Date().toISOString(),
    };
    await kv.set(`user:${id}`, updatedUser);
    return c.json({ success: true, data: updatedUser });
  } catch (error) {
    console.log('Error updating user:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Delete a user
app.delete('/make-server-215f50be/users/:id', async (c) => {
  try {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;

    const id = c.req.param('id');
    await kv.del(`user:${id}`);
    return c.json({ success: true, message: 'User deleted' });
  } catch (error) {
    console.log('Error deleting user:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// ============= PARTNER ORGANIZATION ROUTES =============

const ensurePartnerOrganizationsSeeded = async () => {
  const initialized = await kv.get('partners:initialized');
  const existingPartners = await kv.getByPrefix('partner:');
  if (!initialized && existingPartners.length === 0) {
    const now = new Date().toISOString();
    await Promise.all(defaultPartnerOrganizations.map((partner) =>
      kv.set(`partner:${partner.id}`, {
        ...partner,
        createdAt: now,
        updatedAt: now,
      }),
    ));
    await kv.set('partners:initialized', true);
    return defaultPartnerOrganizations.map((partner) => ({ ...partner, createdAt: now, updatedAt: now }));
  }
  return existingPartners;
};

app.get('/make-server-215f50be/partners', async (c) => {
  try {
    const partners = await ensurePartnerOrganizationsSeeded();
    return c.json({
      success: true,
      data: partners.sort((left: any, right: any) => String(left.name).localeCompare(String(right.name))),
    });
  } catch (error) {
    console.log('Error fetching partner organizations:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

app.post('/make-server-215f50be/partners', async (c) => {
  try {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;

    const body = await c.req.json();
    assertRequired(body, ['name', 'subtitle']);
    const now = new Date().toISOString();
    const partnerId = String(body.id || generateId());
    const partner = {
      id: partnerId,
      name: String(body.name).trim(),
      subtitle: String(body.subtitle).trim(),
      description: String(body.description || '').trim(),
      website: String(body.website || '#').trim(),
      icon: ['building', 'graduation', 'users'].includes(body.icon) ? body.icon : 'building',
      accent: ['blue', 'green', 'purple'].includes(body.accent) ? body.accent : 'blue',
      createdAt: now,
      updatedAt: now,
    };
    await kv.set('partners:initialized', true);
    await kv.set(`partner:${partnerId}`, partner);
    return c.json({ success: true, data: partner });
  } catch (error) {
    console.log('Error creating partner organization:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

app.delete('/make-server-215f50be/partners/:id', async (c) => {
  try {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;

    const id = c.req.param('id');
    await kv.set('partners:initialized', true);
    await kv.del(`partner:${id}`);
    return c.json({ success: true, message: 'Partner organization deleted' });
  } catch (error) {
    console.log('Error deleting partner organization:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// ============= JOB ROUTES =============

// Get all jobs
app.get('/make-server-215f50be/jobs', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const jobs = await kv.getByPrefix('job:');
    const role = auth.context.profile?.role || auth.context.profile?.userType;
    const visibleJobs = role === 'admin'
      ? jobs
      : role === 'employer'
      ? jobs.filter((job: any) => job.employerId === auth.context.user?.id || job.employer_id === auth.context.user?.id)
      : jobs.filter((job: any) => !job.status || job.status === 'active');
    return c.json({ success: true, data: visibleJobs });
  } catch (error) {
    console.log('Error fetching jobs:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Get a specific job
app.get('/make-server-215f50be/jobs/:id', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const id = c.req.param('id');
    const job = await kv.get(`job:${id}`);
    if (!job) {
      return c.json({ success: false, error: 'Job not found' }, 404);
    }
    const role = auth.context.profile?.role || auth.context.profile?.userType;
    const employerOwnsJob = job.employerId === auth.context.user?.id || job.employer_id === auth.context.user?.id;
    if (role === 'employer' && !employerOwnsJob) {
      return c.json({ success: false, error: 'You can only view your own jobs' }, 403);
    }
    if (role !== 'admin' && role !== 'employer' && job.status && job.status !== 'active') {
      return c.json({ success: false, error: 'This job is not publicly available' }, 403);
    }
    return c.json({ success: true, data: job });
  } catch (error) {
    console.log('Error fetching job:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Create a new job
app.post('/make-server-215f50be/jobs', async (c) => {
  try {
    const auth = await requireAdminOrEmployer(c);
    if (auth.error) return auth.error;

    const body = await c.req.json();
    assertRequired(body, ['title', 'company', 'location', 'description']);
    const jobId = String(body.id || generateId());
    const job = {
      ...body,
      id: jobId,
      employerId: body.employerId || auth.context.user?.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: body.status || 'active',
    };
    await kv.set(`job:${jobId}`, job);
    return c.json({ success: true, data: job });
  } catch (error) {
    console.log('Error creating job:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Update a job
app.put('/make-server-215f50be/jobs/:id', async (c) => {
  try {
    const auth = await requireAdminOrEmployer(c);
    if (auth.error) return auth.error;

    const id = c.req.param('id');
    const body = await c.req.json();
    const existingJob = await kv.get(`job:${id}`);
    if (!existingJob) {
      return c.json({ success: false, error: 'Job not found' }, 404);
    }
    const role = auth.context.profile?.role || auth.context.profile?.userType;
    if (role !== 'admin' && existingJob.employerId && existingJob.employerId !== auth.context.user?.id) {
      return c.json({ success: false, error: 'You can only update your own jobs' }, 403);
    }
    const updatedJob = {
      ...existingJob,
      ...body,
      id,
      updatedAt: new Date().toISOString(),
    };
    await kv.set(`job:${id}`, updatedJob);
    return c.json({ success: true, data: updatedJob });
  } catch (error) {
    console.log('Error updating job:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Delete a job
app.delete('/make-server-215f50be/jobs/:id', async (c) => {
  try {
    const auth = await requireAdminOrEmployer(c);
    if (auth.error) return auth.error;

    const id = c.req.param('id');
    const existingJob = await kv.get(`job:${id}`);
    const role = auth.context.profile?.role || auth.context.profile?.userType;
    if (existingJob && role !== 'admin' && existingJob.employerId && existingJob.employerId !== auth.context.user?.id) {
      return c.json({ success: false, error: 'You can only delete your own jobs' }, 403);
    }
    await kv.del(`job:${id}`);
    return c.json({ success: true, message: 'Job deleted' });
  } catch (error) {
    console.log('Error deleting job:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// ============= COURSE ROUTES =============

// Get all courses
app.get('/make-server-215f50be/courses', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const courses = await kv.getByPrefix('course:');
    const role = auth.context.profile?.role || auth.context.profile?.userType;
    const visibleCourses = role === 'admin'
      ? courses
      : role === 'employer'
      ? courses.filter((course: any) => course.creatorId === auth.context.user?.id || course.instructorId === auth.context.user?.id)
      : courses.filter((course: any) => !course.status || course.status === 'active');
    return c.json({ success: true, data: visibleCourses });
  } catch (error) {
    console.log('Error fetching courses:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Get a specific course
app.get('/make-server-215f50be/courses/:id', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const id = c.req.param('id');
    const course = await kv.get(`course:${id}`);
    if (!course) {
      return c.json({ success: false, error: 'Course not found' }, 404);
    }
    return c.json({ success: true, data: course });
  } catch (error) {
    console.log('Error fetching course:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Create a new course
app.post('/make-server-215f50be/courses', async (c) => {
  try {
    const auth = await requireAdminOrEmployer(c);
    if (auth.error) return auth.error;

    const body = await c.req.json();
    assertRequired(body, ['title', 'description']);
    const courseId = String(body.id || generateId());
    const course = {
      ...body,
      id: courseId,
      creatorId: body.creatorId || auth.context.user?.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: body.status || 'active',
    };
    await kv.set(`course:${courseId}`, course);
    return c.json({ success: true, data: course });
  } catch (error) {
    console.log('Error creating course:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Update a course
app.put('/make-server-215f50be/courses/:id', async (c) => {
  try {
    const auth = await requireAdminOrEmployer(c);
    if (auth.error) return auth.error;

    const id = c.req.param('id');
    const body = await c.req.json();
    const existingCourse = await kv.get(`course:${id}`);
    if (!existingCourse) {
      return c.json({ success: false, error: 'Course not found' }, 404);
    }
    const role = auth.context.profile?.role || auth.context.profile?.userType;
    if (role !== 'admin' && existingCourse.creatorId && existingCourse.creatorId !== auth.context.user?.id) {
      return c.json({ success: false, error: 'You can only update your own courses' }, 403);
    }
    const updatedCourse = {
      ...existingCourse,
      ...body,
      id,
      updatedAt: new Date().toISOString(),
    };
    await kv.set(`course:${id}`, updatedCourse);
    return c.json({ success: true, data: updatedCourse });
  } catch (error) {
    console.log('Error updating course:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Delete a course
app.delete('/make-server-215f50be/courses/:id', async (c) => {
  try {
    const auth = await requireAdminOrEmployer(c);
    if (auth.error) return auth.error;

    const id = c.req.param('id');
    const existingCourse = await kv.get(`course:${id}`);
    const role = auth.context.profile?.role || auth.context.profile?.userType;
    if (existingCourse && role !== 'admin' && existingCourse.creatorId && existingCourse.creatorId !== auth.context.user?.id) {
      return c.json({ success: false, error: 'You can only delete your own courses' }, 403);
    }
    await kv.del(`course:${id}`);
    return c.json({ success: true, message: 'Course deleted' });
  } catch (error) {
    console.log('Error deleting course:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

app.post('/make-server-215f50be/course-media/signed-url', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const body = await c.req.json();
    const path = String(body.path || '').replace(/^\/+/, '');
    const parts = path.split('/');
    const pathCourseId = parts[0] === 'courses' ? parts[1] : '';
    const courseId = String(body.courseId || pathCourseId || '');
    const lessonId = String(body.lessonId || '');

    if (!courseId || !pathCourseId || parts[0] !== 'courses') {
      return c.json({ success: false, error: 'Invalid course media path' }, 400);
    }

    const role = getContextRole(auth.context);
    const userId = auth.context.user?.id;
    const course = await kv.get(`course:${courseId}`);
    const ownsCourse = Boolean(
      course &&
        userId &&
        (String(course.creatorId || course.creator_id || '') === String(userId) ||
          String(course.instructorId || course.instructor_id || '') === String(userId)),
    );

    let hasEnrollment = false;
    if (userId) {
      const { data: enrollment } = await serviceClient()
        .from('course_enrollments')
        .select('id,status')
        .eq('course_id', courseId)
        .eq('user_id', userId)
        .in('status', ['active', 'completed'])
        .maybeSingle();
      hasEnrollment = Boolean(enrollment);

      if (!hasEnrollment) {
        const { data: approvedVerification, error: approvedVerificationError } = await serviceClient()
          .from('refugee_verifications')
          .select('*')
          .eq('user_id', userId)
          .eq('status', 'approved')
          .contains('data', { courseId })
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (approvedVerificationError) {
          console.log('Could not check approved verification before media access:', approvedVerificationError.message);
        } else if (approvedVerification) {
          const enrollment = await grantApprovedRefugeeCourseAccess(approvedVerification, userId);
          hasEnrollment = Boolean(enrollment && ['active', 'completed'].includes(String(enrollment.status)));
        }
      }
    }

    if (role !== 'admin' && !ownsCourse && !hasEnrollment) {
      return c.json({ success: false, error: 'Course enrollment is required to view this media' }, 403);
    }

    const { data, error } = await serviceClient()
      .storage
      .from('course-media')
      .createSignedUrl(path, 60 * 60);

    if (!error && data?.signedUrl) {
      return c.json({ success: true, signedUrl: data.signedUrl, path });
    }

    const replacementPath = await findReplacementCourseMediaPath(courseId, path, lessonId);
    if (replacementPath && replacementPath !== path) {
      const replacement = await serviceClient()
        .storage
        .from('course-media')
        .createSignedUrl(replacementPath, 60 * 60);

      if (!replacement.error && replacement.data?.signedUrl) {
        return c.json({
          success: true,
          signedUrl: replacement.data.signedUrl,
          path: replacementPath,
          recoveredFromMissingPath: path,
        });
      }
    }

    return c.json({ success: false, error: error?.message || 'Could not create signed media URL' }, 404);
  } catch (error) {
    console.log('Error creating course media signed URL:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// ============= LMS ENROLLMENT, VERIFICATION, PAYMENT ROUTES =============

app.get('/make-server-215f50be/refugee-verifications', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const role = auth.context.profile?.role || auth.context.profile?.userType;
    let query = serviceClient().from('refugee_verifications').select('*').order('created_at', { ascending: false });
    if (role !== 'admin') query = query.eq('user_id', auth.context.user?.id);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return c.json({ success: true, data: data || [] });
  } catch (error) {
    console.log('Error fetching refugee verifications:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

app.post('/make-server-215f50be/refugee-verifications', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const body = await c.req.json();
    assertRequired(body, ['refugeeIdNumber']);
    const userId = auth.context.user?.id;
    if (!userId) return c.json({ success: false, error: 'Authentication required' }, 401);
    const courseId = body.courseId ? String(body.courseId) : '';

    if (courseId) {
      const { data: existingEnrollment, error: existingEnrollmentError } = await serviceClient()
        .from('course_enrollments')
        .select('*')
        .eq('user_id', userId)
        .eq('course_id', courseId)
        .in('status', ['active', 'completed', 'pending_verification'])
        .maybeSingle();
      if (existingEnrollmentError) throw new Error(existingEnrollmentError.message);
      if (existingEnrollment?.status === 'active' || existingEnrollment?.status === 'completed') {
        return c.json({ success: false, error: 'You already have access to this course.' }, 409);
      }
      if (existingEnrollment?.status === 'pending_verification') {
        return c.json({ success: false, error: 'A verification request is already pending for this course.' }, 409);
      }

      const { data: existingVerification, error: existingVerificationError } = await serviceClient()
        .from('refugee_verifications')
        .select('*')
        .eq('user_id', userId)
        .in('status', ['submitted', 'under_review', 'additional_info_required', 'approved'])
        .contains('data', { courseId })
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (existingVerificationError) throw new Error(existingVerificationError.message);
      if (existingVerification?.status === 'approved') {
        const enrollment = await grantApprovedRefugeeCourseAccess(existingVerification, userId);
        return c.json({ success: true, data: existingVerification, enrollment });
      }
      if (existingVerification) {
        return c.json({ success: false, error: 'A verification request is already pending for this course.' }, 409);
      }
    }

    const verification = {
      id: String(body.id || generateId()),
      user_id: userId,
      refugee_id_number: body.refugeeIdNumber,
      document_url: body.documentUrl || null,
      document_name: body.documentName || null,
      status: 'submitted',
      data: {
        ...body,
        courseId: courseId || body.courseId || null,
        country: body.country || null,
        organization: body.organization || null,
        history: [
          {
            status: 'submitted',
            note: 'Verification request submitted by user.',
            at: new Date().toISOString(),
            actorId: userId,
          },
        ],
      },
    };
    const { data, error } = await serviceClient().from('refugee_verifications').insert(verification).select('*').single();
    if (error) throw new Error(error.message);

    let enrollment = null;
    if (courseId) {
      enrollment = await upsertCourseEnrollment({
        userId,
        courseId,
        status: 'pending_verification',
        accessType: 'free_refugee',
        verificationId: data.id,
        actorId: userId,
        courseTitle: body.courseTitle || null,
      });
    }

    try {
      const { data: admins } = await serviceClient()
        .from('profiles')
        .select('id')
        .eq('role', 'admin');
      const adminNotifications = (admins || []).map((admin: any) => ({
        id: `notif-verification-${data.id}-${admin.id}`,
        user_id: admin.id,
        title: 'New refugee verification request',
        message: `${auth.context.profile?.name || auth.context.user?.email || 'A refugee user'} submitted a verification request${body.refugeeIdNumber ? ` with ID ${body.refugeeIdNumber}` : ''}. Review it in Admin Portal > Verifications.`,
        type: 'verification',
        data: {
          dedupeKey: `admin-verification-submitted-${data.id}`,
          requestId: data.id,
          actionUrl: 'admin:verifications',
        },
        created_at: new Date().toISOString(),
      }));
      if (adminNotifications.length) {
        await serviceClient().from('notifications').upsert(adminNotifications);
      }
    } catch (notificationError) {
      console.log('Could not notify admins about verification request:', notificationError);
    }

    return c.json({ success: true, data, enrollment });
  } catch (error) {
    console.log('Error creating refugee verification:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

app.put('/make-server-215f50be/refugee-verifications/:id', async (c) => {
  try {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;

    const id = c.req.param('id');
    const body = await c.req.json();
    const status = body.status;
    const allowedStatuses = ['submitted', 'under_review', 'additional_info_required', 'approved', 'rejected'];
    if (status && !allowedStatuses.includes(status)) {
      return c.json({ success: false, error: 'Invalid verification status' }, 400);
    }
    const { data: existing, error: existingError } = await serviceClient()
      .from('refugee_verifications')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (existingError) throw new Error(existingError.message);
    if (!existing) return c.json({ success: false, error: 'Verification request not found' }, 404);

    const history = Array.isArray(existing.data?.history) ? existing.data.history : [];
    const { data, error } = await serviceClient()
      .from('refugee_verifications')
      .update({
        status,
        admin_note: body.adminNote || null,
        reviewed_by: auth.context.user?.id,
        reviewed_at: new Date().toISOString(),
        data: {
          ...(existing.data || {}),
          adminNote: body.adminNote || null,
          requestedDocuments: body.requestedDocuments || existing.data?.requestedDocuments || null,
          history: [
            {
              status,
              note: body.adminNote || '',
              requestedDocuments: body.requestedDocuments || '',
              at: new Date().toISOString(),
              actorId: auth.context.user?.id,
            },
            ...history,
          ],
        },
      })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw new Error(error.message);

    if (status === 'approved') {
      const { data: profile } = await serviceClient()
        .from('profiles')
        .select('data')
        .eq('id', existing.user_id)
        .maybeSingle();
      await serviceClient()
        .from('profiles')
        .update({
          data: {
            ...(profile?.data || {}),
            refugeeVerified: true,
            refugeeVerificationId: id,
            refugeeVerificationStatus: 'approved',
          },
        })
        .eq('id', existing.user_id);

      await grantApprovedRefugeeCourseAccess(data, auth.context.user?.id);
    } else if (status === 'rejected' || status === 'additional_info_required' || status === 'under_review') {
      const { data: profile } = await serviceClient()
        .from('profiles')
        .select('data')
        .eq('id', existing.user_id)
        .maybeSingle();
      await serviceClient()
        .from('profiles')
        .update({
          data: {
            ...(profile?.data || {}),
            refugeeVerified: status === 'approved',
            refugeeVerificationId: id,
            refugeeVerificationStatus: status,
          },
        })
        .eq('id', existing.user_id);
    }

    return c.json({ success: true, data });
  } catch (error) {
    console.log('Error updating refugee verification:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

app.delete('/make-server-215f50be/refugee-verifications/:id', async (c) => {
  try {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;

    const id = c.req.param('id');
    const { error } = await serviceClient()
      .from('refugee_verifications')
      .delete()
      .eq('id', id);

    if (error) throw new Error(error.message);
    return c.json({ success: true, message: 'Verification request deleted' });
  } catch (error) {
    console.log('Error deleting refugee verification:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

app.get('/make-server-215f50be/enrollments', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const role = auth.context.profile?.role || auth.context.profile?.userType;
    let query = serviceClient().from('course_enrollments').select('*').order('created_at', { ascending: false });
    if (role !== 'admin') query = query.eq('user_id', auth.context.user?.id);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return c.json({ success: true, data: data || [] });
  } catch (error) {
    console.log('Error fetching enrollments:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

app.post('/make-server-215f50be/enrollments', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const body = await c.req.json();
    assertRequired(body, ['courseId']);
    const course = await getCourseFromStore(String(body.courseId));
    if (!course || (course.status && course.status !== 'active')) {
      return c.json({ success: false, error: 'Course is not available' }, 404);
    }

    const userId = auth.context.user?.id;
    if (!userId) return c.json({ success: false, error: 'Authentication required' }, 401);

    const { data: existingEnrollment, error: existingEnrollmentError } = await serviceClient()
      .from('course_enrollments')
      .select('*')
      .eq('user_id', userId)
      .eq('course_id', String(body.courseId))
      .maybeSingle();
    if (existingEnrollmentError) throw new Error(existingEnrollmentError.message);
    if (existingEnrollment?.status === 'active' || existingEnrollment?.status === 'completed') {
      return c.json({ success: true, data: existingEnrollment });
    }

    const pricing = course.pricing || { isFreeForRefugees: true, price: 0, currency: 'USD' };
    const role = auth.context.profile?.role || auth.context.profile?.userType;
    const approvedVerification = await getLatestApprovedVerification(userId);
    const isRefugeeFreeEligibleCourse = role === 'refugee' && pricing.isFreeForRefugees;
    const canUseFreeRefugeeAccess = isRefugeeFreeEligibleCourse && approvedVerification;
    const price = Number(pricing.price || 0);

    const enrollment = {
      id: String(body.id || generateId()),
      user_id: userId,
      course_id: String(body.courseId),
      access_type: canUseFreeRefugeeAccess ? 'free_refugee' : price <= 0 ? 'admin_grant' : 'paid',
      status: canUseFreeRefugeeAccess || price <= 0
        ? 'active'
        : isRefugeeFreeEligibleCourse
        ? 'pending_verification'
        : 'pending_payment',
      progress: 0,
      data: {
        courseTitle: course.title,
        verificationId: approvedVerification?.id || null,
        pricing,
      },
    };
    const data = await upsertCourseEnrollment({
      userId,
      courseId: String(body.courseId),
      status: enrollment.status as 'pending_verification' | 'pending_payment' | 'active',
      accessType: enrollment.access_type as 'free_refugee' | 'paid' | 'admin_grant',
      verificationId: approvedVerification?.id || null,
      actorId: userId,
      courseTitle: course.title || null,
    });
    return c.json({ success: true, data });
  } catch (error) {
    console.log('Error creating enrollment:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

app.post('/make-server-215f50be/payments/checkout', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const body = await c.req.json();
    assertRequired(body, ['courseId']);
    const course = await kv.get(`course:${body.courseId}`);
    if (!course) return c.json({ success: false, error: 'Course not found' }, 404);

    const pricing = course.pricing || { price: 0, currency: 'USD', discountPercent: 0 };
    const price = Number(pricing.price || 0);
    const discountPercent = Number(body.promotionCode && pricing.promotionCode === body.promotionCode ? pricing.discountPercent || 0 : 0);
    const discountAmount = Number(((price * discountPercent) / 100).toFixed(2));
    const amount = Math.max(0, Number((price - discountAmount).toFixed(2)));
    const enrollmentId = String(body.enrollmentId || generateId());
    const receiptNumber = `PM-${Date.now()}`;

    const payment = {
      id: String(body.id || generateId()),
      user_id: auth.context.user?.id,
      course_id: String(body.courseId),
      enrollment_id: enrollmentId,
      amount,
      currency: pricing.currency || 'USD',
      discount_amount: discountAmount,
      promotion_code: body.promotionCode || null,
      provider: body.provider || 'demo_gateway',
      provider_reference: body.providerReference || `demo-${Date.now()}`,
      status: body.paymentConfirmed === false ? 'pending' : 'paid',
      receipt_number: receiptNumber,
      data: { courseTitle: course.title, pricing },
    };

    const { data: savedPayment, error } = await serviceClient().from('course_payments').insert(payment).select('*').single();
    if (error) throw new Error(error.message);

    if (savedPayment.status === 'paid') {
      await serviceClient().from('course_enrollments').upsert({
        id: enrollmentId,
        user_id: auth.context.user?.id,
        course_id: String(body.courseId),
        access_type: 'paid',
        status: 'active',
        progress: 0,
        data: { courseTitle: course.title, paymentId: savedPayment.id },
      }, { onConflict: 'user_id,course_id' });
    }

    return c.json({
      success: true,
      data: savedPayment,
      receipt: {
        receiptNumber,
        courseTitle: course.title,
        amount,
        currency: pricing.currency || 'USD',
        status: savedPayment.status,
      },
    });
  } catch (error) {
    console.log('Error creating payment:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

app.get('/make-server-215f50be/payments', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const role = auth.context.profile?.role || auth.context.profile?.userType;
    let query = serviceClient().from('course_payments').select('*').order('created_at', { ascending: false });
    if (role !== 'admin') query = query.eq('user_id', auth.context.user?.id);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return c.json({ success: true, data: data || [] });
  } catch (error) {
    console.log('Error fetching payments:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// ============= APPLICATION ROUTES =============

// Get all applications
app.get('/make-server-215f50be/applications', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const applications = await kv.getByPrefix('application:');
    const role = auth.context.profile?.role || auth.context.profile?.userType;
    const allJobs = await kv.getByPrefix('job:');
    const employerJobIds = new Set(
      allJobs
        .filter((job: any) => job.employerId === auth.context.user?.id || job.employer_id === auth.context.user?.id)
        .map((job: any) => String(job.id)),
    );
    const visibleApplications = role === 'admin'
      ? applications
      : role === 'employer'
      ? applications.filter((application: any) => employerJobIds.has(String(application.jobId)))
      : applications.filter((application: any) => application.userId === auth.context.user?.id);
    return c.json({ success: true, data: visibleApplications });
  } catch (error) {
    console.log('Error fetching applications:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Create a new application
app.post('/make-server-215f50be/applications', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const body = await c.req.json();
    assertRequired(body, ['jobId']);
    if (body.userId && body.userId !== auth.context.user?.id) {
      return c.json({ success: false, error: 'Applications must belong to the authenticated user' }, 403);
    }
    const existingApplications = await kv.getByPrefix('application:');
    const duplicate = existingApplications.find((application: any) =>
      application.userId === auth.context.user?.id && String(application.jobId) === String(body.jobId)
    );
    if (duplicate) {
      return c.json({ success: false, error: 'You have already applied to this job' }, 409);
    }

    const applicationId = String(body.id || generateId());
    const application = {
      ...body,
      id: applicationId,
      userId: auth.context.user?.id,
      createdAt: new Date().toISOString(),
      status: body.status || 'submitted',
    };
    await kv.set(`application:${applicationId}`, application);
    return c.json({ success: true, data: application });
  } catch (error) {
    console.log('Error creating application:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Update application status
app.put('/make-server-215f50be/applications/:id', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const id = c.req.param('id');
    const body = await c.req.json();
    const existingApplication = await kv.get(`application:${id}`);
    if (!existingApplication) {
      return c.json({ success: false, error: 'Application not found' }, 404);
    }
    const role = auth.context.profile?.role || auth.context.profile?.userType;
    const applicationJob = existingApplication.jobId ? await kv.get(`job:${existingApplication.jobId}`) : null;
    const employerOwnsApplicationJob =
      role === 'employer' &&
      applicationJob &&
      (applicationJob.employerId === auth.context.user?.id || applicationJob.employer_id === auth.context.user?.id);
    if (role !== 'admin' && !employerOwnsApplicationJob && existingApplication.userId !== auth.context.user?.id) {
      return c.json({ success: false, error: 'You can only update applications you own or manage' }, 403);
    }
    const allowedStatuses = ['submitted', 'under_review', 'shortlisted', 'interview_scheduled', 'accepted', 'rejected'];
    if (body.status && !allowedStatuses.includes(body.status)) {
      return c.json({ success: false, error: 'Invalid application status' }, 400);
    }
    const updatedApplication = {
      ...existingApplication,
      ...body,
      id,
      updatedAt: new Date().toISOString(),
    };
    await kv.set(`application:${id}`, updatedApplication);
    return c.json({ success: true, data: updatedApplication });
  } catch (error) {
    console.log('Error updating application:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Delete an application
app.delete('/make-server-215f50be/applications/:id', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const id = c.req.param('id');
    const existingApplication = await kv.get(`application:${id}`);
    const role = auth.context.profile?.role || auth.context.profile?.userType;
    const applicationJob = existingApplication?.jobId ? await kv.get(`job:${existingApplication.jobId}`) : null;
    const employerOwnsApplicationJob =
      role === 'employer' &&
      applicationJob &&
      (applicationJob.employerId === auth.context.user?.id || applicationJob.employer_id === auth.context.user?.id);
    if (existingApplication && role !== 'admin' && !employerOwnsApplicationJob && existingApplication.userId !== auth.context.user?.id) {
      return c.json({ success: false, error: 'You can only delete applications you own or manage' }, 403);
    }
    await kv.del(`application:${id}`);
    return c.json({ success: true, message: 'Application deleted' });
  } catch (error) {
    console.log('Error deleting application:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// ============= RECOMMENDATION ROUTES =============

app.get('/make-server-215f50be/recommendations/opportunities/:candidateId', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const candidateId = c.req.param('candidateId');
    const role = auth.context.profile?.role || auth.context.profile?.userType;
    if (candidateId !== auth.context.user?.id && role !== 'admin') {
      return c.json({ success: false, error: 'You can only request your own recommendations' }, 403);
    }
    const topK = Number(c.req.query('topK') || 5);
    const candidate = await kv.get(`user:${candidateId}`);

    if (!candidate) {
      return c.json({ success: false, error: 'Candidate not found' }, 404);
    }

    const allOpportunities = await kv.getByPrefix('job:');
    const recommendations = recommendOpportunitiesForCandidate(
      normalizeCandidateProfile(candidate),
      allOpportunities,
      DEFAULT_RECOMMENDATION_WEIGHTS,
      topK,
    );

    return c.json({
      success: true,
      data: recommendations.map((recommendation) => ({
        opportunity: recommendation.item,
        score: recommendation.score,
        breakdown: recommendation.breakdown,
      })),
      weights: DEFAULT_RECOMMENDATION_WEIGHTS,
    });
  } catch (error) {
    console.log('Error generating opportunity recommendations:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

app.get('/make-server-215f50be/recommendations/candidates/:opportunityId', async (c) => {
  try {
    const auth = await requireAdminOrEmployer(c);
    if (auth.error) return auth.error;

    const opportunityId = c.req.param('opportunityId');
    const topK = Number(c.req.query('topK') || 8);
    const opportunity = await kv.get(`job:${opportunityId}`);

    if (!opportunity) {
      return c.json({ success: false, error: 'Opportunity not found' }, 404);
    }
    const role = auth.context.profile?.role || auth.context.profile?.userType;
    if (
      role !== 'admin' &&
      opportunity.employerId !== auth.context.user?.id &&
      opportunity.employer_id !== auth.context.user?.id
    ) {
      return c.json({ success: false, error: 'You can only request candidates for your own opportunities' }, 403);
    }

    const allUsers = await kv.getByPrefix('user:');
    const candidates = allUsers.filter((user: any) => {
      const role = user.role || user.userType || 'refugee';
      const hasEmployerSignal = Boolean(
        user.employerOrganizationId ||
        user.organizationName ||
        user.organizationDescription ||
        user.industry ||
        user.website ||
        user.hiringAreas,
      );
      return role === 'refugee' && !hasEmployerSignal;
    });
    const recommendations = recommendCandidatesForOpportunity(
      normalizeOpportunityProfile(opportunity),
      candidates,
      DEFAULT_RECOMMENDATION_WEIGHTS,
      topK,
    );

    return c.json({
      success: true,
      data: recommendations.map((recommendation) => ({
        candidate: recommendation.item,
        score: recommendation.score,
        breakdown: recommendation.breakdown,
      })),
      weights: DEFAULT_RECOMMENDATION_WEIGHTS,
    });
  } catch (error) {
    console.log('Error generating candidate recommendations:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Saved candidates are stored as shortlist records in the KV store.
app.get('/make-server-215f50be/shortlists/opportunity/:opportunityId', async (c) => {
  try {
    const auth = await requireAdminOrEmployer(c);
    if (auth.error) return auth.error;

    const opportunityId = c.req.param('opportunityId');
    const role = auth.context.profile?.role || auth.context.profile?.userType;
    const opportunity = await kv.get(`job:${opportunityId}`);
    if (
      opportunity &&
      role !== 'admin' &&
      opportunity.employerId !== auth.context.user?.id &&
      opportunity.employer_id !== auth.context.user?.id
    ) {
      return c.json({ success: false, error: 'You can only view shortlists for your own opportunities' }, 403);
    }
    const shortlistRecords = await kv.getByPrefix('shortlist:');
    const matches = shortlistRecords.filter((record: any) => record.opportunityId === opportunityId);
    return c.json({ success: true, data: matches });
  } catch (error) {
    console.log('Error fetching shortlist:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

app.post('/make-server-215f50be/shortlists', async (c) => {
  try {
    const auth = await requireAdminOrEmployer(c);
    if (auth.error) return auth.error;

    const body = await c.req.json();
    assertRequired(body, ['opportunityId', 'candidateId']);
    const role = auth.context.profile?.role || auth.context.profile?.userType;
    const opportunity = await kv.get(`job:${body.opportunityId}`);
    if (
      opportunity &&
      role !== 'admin' &&
      opportunity.employerId !== auth.context.user?.id &&
      opportunity.employer_id !== auth.context.user?.id
    ) {
      return c.json({ success: false, error: 'You can only shortlist candidates for your own opportunities' }, 403);
    }
    const shortlistId = String(body.id || generateId());
    const shortlistRecord = {
      ...body,
      id: shortlistId,
      companyId: body.companyId || body.companyName || body.opportunityId,
      companyName: body.companyName || '',
      opportunityId: body.opportunityId,
      opportunityTitle: body.opportunityTitle || '',
      candidateId: body.candidateId,
      candidateName: body.candidateName || '',
      candidateEmail: body.candidateEmail || '',
      note: body.note || '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await kv.set(`shortlist:${shortlistId}`, shortlistRecord);
    return c.json({ success: true, data: shortlistRecord });
  } catch (error) {
    console.log('Error saving shortlist:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

app.put('/make-server-215f50be/shortlists/:id', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const id = c.req.param('id');
    const body = await c.req.json();
    const existingRecord = await kv.get(`shortlist:${id}`);

    if (!existingRecord) {
      return c.json({ success: false, error: 'Shortlist record not found' }, 404);
    }

    const role = auth.context.profile?.role || auth.context.profile?.userType;
    const opportunity = existingRecord.opportunityId ? await kv.get(`job:${existingRecord.opportunityId}`) : null;
    const employerOwnsShortlist =
      role === 'employer' &&
      opportunity &&
      (opportunity.employerId === auth.context.user?.id || opportunity.employer_id === auth.context.user?.id);
    const candidateOwnsShortlist = String(existingRecord.candidateId) === String(auth.context.user?.id);

    if (role !== 'admin' && !employerOwnsShortlist && !candidateOwnsShortlist) {
      return c.json({ success: false, error: 'You can only update shortlists you own or manage' }, 403);
    }

    const candidateAllowedFields = [
      'interviewAgreementStatus',
      'interviewRequestedAt',
      'interviewChangeMessage',
      'updatedAt',
    ];
    const updatePayload = candidateOwnsShortlist && !employerOwnsShortlist && role !== 'admin'
      ? Object.fromEntries(Object.entries(body).filter(([key]) => candidateAllowedFields.includes(key)))
      : body;

    const updatedRecord = {
      ...existingRecord,
      ...updatePayload,
      id,
      updatedAt: new Date().toISOString(),
    };

    await kv.set(`shortlist:${id}`, updatedRecord);
    return c.json({ success: true, data: updatedRecord });
  } catch (error) {
    console.log('Error updating shortlist:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

app.delete('/make-server-215f50be/shortlists/:id', async (c) => {
  try {
    const auth = await requireAdminOrEmployer(c);
    if (auth.error) return auth.error;

    const id = c.req.param('id');
    await kv.del(`shortlist:${id}`);
    return c.json({ success: true, message: 'Shortlist removed' });
  } catch (error) {
    console.log('Error removing shortlist:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// ============= AI ASSISTANT + HUMAN SUPPORT ROUTES =============

const dynamicLanguageLabels: Record<string, string> = {
  en: 'English',
  ar: 'Arabic',
  ru: 'Russian',
  fa: 'Persian/Dari',
  ps: 'Pashto',
  ur: 'Urdu',
  tr: 'Turkish',
  ky: 'Kyrgyz',
  fr: 'French',
  de: 'German',
  uk: 'Ukrainian',
  es: 'Spanish',
  it: 'Italian',
};

app.post('/make-server-215f50be/translate', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const body = await c.req.json();
    const text = String(body.text || '').trim();
    const targetLanguage = String(body.targetLanguage || body.language || 'en');
    const languageName = dynamicLanguageLabels[targetLanguage] || targetLanguage;
    const contextLabel = String(body.context || 'platform content');

    if (!text || targetLanguage === 'en') {
      return c.json({ success: true, data: { text, provider: 'none' } });
    }

    const apiKey = Deno.env.get('OPENAI_API_KEY');
    if (!apiKey) {
      return c.json({ success: true, data: { text, provider: 'source', warning: 'Translation model is not configured.' } });
    }

    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: Deno.env.get('OPENAI_TRANSLATION_MODEL') || Deno.env.get('OPENAI_ASSISTANT_MODEL') || 'gpt-5.2',
        input: [
          {
            role: 'system',
            content: [
              'You translate ProMatchAI platform content for refugees, employers, and support staff.',
              'Translate naturally and preserve meaning, names, email addresses, URLs, course codes, prices, dates, placeholders, and JSON-like tokens.',
              'Return only the translated text. Do not add explanations.',
            ].join('\n'),
          },
          {
            role: 'user',
            content: `Context: ${contextLabel}\nTarget language: ${languageName}\n\nText:\n${text}`,
          },
        ],
      }),
    });

    if (!response.ok) {
      console.log('OpenAI translation request failed:', await response.text());
      return c.json({ success: true, data: { text, provider: 'source' } });
    }

    const result = await response.json();
    const translated =
      result.output_text ||
      result.output?.flatMap((item: any) => item.content || [])?.find((item: any) => item.type === 'output_text')?.text ||
      text;

    return c.json({ success: true, data: { text: translated, provider: 'openai' } });
  } catch (error) {
    console.log('Error translating content:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

app.post('/make-server-215f50be/assistant/chat', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const body = await c.req.json();
    assertRequired(body, ['message']);
    const confidenceThreshold = Number(body.confidenceThreshold || 0.58);
    const context = {
      profile: {
        ...(body.context?.profile || {}),
        id: auth.context.user?.id,
      },
      jobs: body.context?.jobs || [],
      courses: body.context?.courses || [],
      applications: body.context?.applications || [],
      verifications: body.context?.verifications || [],
      enrollments: body.context?.enrollments || [],
      payments: body.context?.payments || [],
      supportTickets: body.context?.supportTickets || [],
    } as AssistantContext;
    const history = Array.isArray(body.history) ? body.history.slice(-10) : [];

    const response =
      await callProductionAssistantModel({
        message: body.message,
        history,
        context,
        confidenceThreshold,
        targetLanguage: body.language || context.profile?.language || 'en',
      }) ||
      generateLocalAssistantResponse(body.message, context, history);

    const shouldEscalate = Boolean(response.shouldEscalate) || Number(response.confidence || 0) < confidenceThreshold;
    if (shouldEscalate) {
      const { error: unansweredError } = await serviceClient().from('ai_unanswered_questions').insert({
        id: generateId(),
        user_id: auth.context.user?.id,
        question: body.message,
        confidence: response.confidence,
        intent: response.intent,
        model: response.model,
        context: {
          history,
          sources: response.sources || [],
          suggestedActions: response.suggestedActions || [],
        },
      });
      if (unansweredError) throw new Error(unansweredError.message);
    }

    return c.json({
      success: true,
      data: {
        ...response,
        shouldEscalate,
      },
    });
  } catch (error) {
    console.log('Error generating assistant response:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

app.get('/make-server-215f50be/support/tickets', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const role = getContextRole(auth.context);
    let query = serviceClient()
      .from('support_tickets')
      .select('*')
      .order('last_message_at', { ascending: false });
    if (role !== 'admin') {
      query = query.or(`user_id.eq.${auth.context.user?.id},assigned_to.eq.${auth.context.user?.id}`);
    }

    const { data: tickets, error } = await query;
    if (error) throw new Error(error.message);
    const ticketRows = tickets || [];
    const messages = await fetchSupportMessagesByTicketIds(ticketRows.map((ticket: any) => ticket.id));
    const profileById = await fetchSupportProfiles([
      ...ticketRows.flatMap((ticket: any) => [ticket.user_id, ticket.assigned_to]),
      ...messages.map((message: any) => message.sender_id),
    ]);
    const messagesByTicket = new Map<string, any[]>();
    messages.forEach((message: any) => {
      const current = messagesByTicket.get(String(message.ticket_id)) || [];
      current.push(message);
      messagesByTicket.set(String(message.ticket_id), current);
    });

    const userInactivityCloseMs = 10 * 60 * 1000;
    const nowMs = Date.now();
    const inactiveTicketIds = ticketRows
      .filter((ticket: any) => !['resolved', 'closed'].includes(String(ticket.status)))
      .filter((ticket: any) => {
        const ticketMessages = messagesByTicket.get(String(ticket.id)) || [];
        const hasHumanReply = ticketMessages.some((message: any) => ['support', 'admin'].includes(String(message.sender_role)));
        if (!hasHumanReply) return false;
        const latestUserMessage = [...ticketMessages]
          .reverse()
          .find((message: any) => String(message.sender_role) === 'user');
        if (!latestUserMessage?.created_at) return false;
        return nowMs - new Date(latestUserMessage.created_at).getTime() >= userInactivityCloseMs;
      })
      .map((ticket: any) => ticket.id);

    if (inactiveTicketIds.length) {
      const closedAt = new Date().toISOString();
      const { error: closeError } = await serviceClient()
        .from('support_tickets')
        .update({ status: 'closed', closed_at: closedAt, updated_at: closedAt })
        .in('id', inactiveTicketIds);
      if (closeError) throw new Error(closeError.message);
      ticketRows.forEach((ticket: any) => {
        if (inactiveTicketIds.includes(ticket.id)) {
          ticket.status = 'closed';
          ticket.closed_at = closedAt;
          ticket.updated_at = closedAt;
        }
      });
    }

    const hydrated = ticketRows.map((ticket: any) =>
      toSupportTicketResponse(ticket, messagesByTicket.get(String(ticket.id)) || [], profileById),
    );

    return c.json({ success: true, data: hydrated });
  } catch (error) {
    console.log('Error fetching support tickets:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

app.post('/make-server-215f50be/support/tickets', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const body = await c.req.json();
    assertRequired(body, ['subject', 'message']);
    const assignee = await findSupportAssignee();
    const now = new Date().toISOString();
    const ticketId = String(body.id || generateId());
    const userName = auth.context.profile?.name || auth.context.user?.email || 'User';
    const userEmail = auth.context.profile?.email || auth.context.user?.email || '';
    const { data: ticket, error: ticketError } = await serviceClient()
      .from('support_tickets')
      .insert({
        id: ticketId,
        user_id: auth.context.user?.id,
        subject: String(body.subject).slice(0, 180),
        status: 'open',
        priority: body.priority || 'normal',
        category: body.category || 'general',
        assigned_to: assignee?.id || null,
        confidence: body.confidence ?? null,
        source: body.source || 'manual',
        last_message_at: now,
        metadata: {
          ...(body.metadata || {}),
          userName,
          userEmail,
          assignedToName: assignee?.name || null,
        },
      })
      .select('*')
      .single();
    if (ticketError) throw new Error(ticketError.message);

    const userMessage = {
      id: ticketId,
      ticket_id: ticketId,
      sender_id: auth.context.user?.id,
      sender_role: 'user',
      content: String(body.message),
      metadata: { senderName: userName },
      created_at: now,
    };
    const systemMessage = {
      id: generateId(),
      ticket_id: ticketId,
      sender_id: null,
      sender_role: 'system',
      content: 'Support request created. You are waiting for a support specialist to join.',
      metadata: { senderName: 'ProMatchAI Support' },
      created_at: now,
    };

    const { data: messages, error: messageError } = await serviceClient()
      .from('support_messages')
      .insert([userMessage, systemMessage])
      .select('*');
    if (messageError) throw new Error(messageError.message);

    const profileById = await fetchSupportProfiles([ticket.user_id, ticket.assigned_to, auth.context.user?.id]);
    const hydrated = toSupportTicketResponse(ticket, messages || [], profileById);

    await insertNotification(ticket.user_id, {
      title: 'Support case created',
      message: `Your support request is waiting for a support specialist.`,
      type: 'message',
      data: { ticketId: ticket.id },
    });
    const supportAdmins = await getSupportAdmins();
    await Promise.all(supportAdmins.map((admin: any) =>
      insertNotification(admin.id, {
        title: 'Human support requested',
        message: `${userName} requested ${body.category || 'general'} support at ${new Date(now).toLocaleString()}. Preview: ${String(body.message).slice(0, 120)}`,
        type: 'message',
        data: {
          ticketId: ticket.id,
          actionUrl: 'admin:support',
          dedupeKey: `support-ticket-created-${ticket.id}-${admin.id}`,
          requestType: body.category || 'general',
          requestedAt: now,
          studentName: userName,
          preview: String(body.message).slice(0, 180),
        },
      }),
    ));

    return c.json({ success: true, data: hydrated });
  } catch (error) {
    console.log('Error creating support ticket:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

app.put('/make-server-215f50be/support/tickets/:id', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const id = c.req.param('id');
    const body = await c.req.json();
    const { data: ticket, error: ticketError } = await serviceClient()
      .from('support_tickets')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (ticketError) throw new Error(ticketError.message);
    if (!ticket) return c.json({ success: false, error: 'Support ticket not found' }, 404);

    const role = getContextRole(auth.context);
    const ownsTicket = String(ticket.user_id) === String(auth.context.user?.id);
    const assignedTicket = String(ticket.assigned_to || '') === String(auth.context.user?.id);
    if (role !== 'admin' && !assignedTicket && !ownsTicket) {
      return c.json({ success: false, error: 'You can only update support cases you own or manage' }, 403);
    }

    const status = body.status || ticket.status;
    const assignedTo = role === 'admin' ? body.assignedTo ?? ticket.assigned_to : ticket.assigned_to;
    const { data: nextTicket, error: updateError } = await serviceClient()
      .from('support_tickets')
      .update({
        status,
        priority: body.priority || ticket.priority,
        assigned_to: assignedTo,
        closed_at: ['resolved', 'closed'].includes(status) ? new Date().toISOString() : null,
        metadata: {
          ...(ticket.metadata || {}),
          assignedToName: body.assignedToName ?? ticket.metadata?.assignedToName ?? null,
        },
      })
      .eq('id', id)
      .select('*')
      .single();
    if (updateError) throw new Error(updateError.message);

    const messages = await fetchSupportMessagesByTicketIds([id]);
    const profileById = await fetchSupportProfiles([
      nextTicket.user_id,
      nextTicket.assigned_to,
      ...messages.map((message: any) => message.sender_id),
    ]);
    const hydrated = toSupportTicketResponse(nextTicket, messages, profileById);

    await insertNotification(ticket.user_id, {
      title: 'Support case updated',
      message: `Support case ${ticket.id} is now ${String(status).replace(/_/g, ' ')}.`,
      type: 'message',
      data: { ticketId: ticket.id },
    });

    return c.json({ success: true, data: hydrated });
  } catch (error) {
    console.log('Error updating support ticket:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

app.delete('/make-server-215f50be/support/tickets/:id', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const id = c.req.param('id');
    const { data: ticket, error: ticketError } = await serviceClient()
      .from('support_tickets')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (ticketError) throw new Error(ticketError.message);
    if (!ticket) return c.json({ success: true });

    const role = getContextRole(auth.context);
    const ownsTicket = String(ticket.user_id) === String(auth.context.user?.id);
    const assignedTicket = String(ticket.assigned_to || '') === String(auth.context.user?.id);
    if (role !== 'admin' && !assignedTicket && !ownsTicket) {
      return c.json({ success: false, error: 'You can only delete support cases you own or manage' }, 403);
    }

    const { error: deleteError } = await serviceClient()
      .from('support_tickets')
      .delete()
      .eq('id', id);
    if (deleteError) throw new Error(deleteError.message);

    return c.json({ success: true });
  } catch (error) {
    console.log('Error deleting support ticket:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

app.post('/make-server-215f50be/support/tickets/:id/messages', async (c) => {
  try {
    const auth = await requireAuth(c);
    if (auth.error) return auth.error;

    const id = c.req.param('id');
    const body = await c.req.json();
    assertRequired(body, ['content']);
    const { data: ticket, error: ticketError } = await serviceClient()
      .from('support_tickets')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (ticketError) throw new Error(ticketError.message);
    if (!ticket) return c.json({ success: false, error: 'Support ticket not found' }, 404);

    const role = getContextRole(auth.context);
    const ownsTicket = String(ticket.user_id) === String(auth.context.user?.id);
    const assignedTicket = String(ticket.assigned_to || '') === String(auth.context.user?.id);
    if (role !== 'admin' && !assignedTicket && !ownsTicket) {
      return c.json({ success: false, error: 'You can only message support cases you own or manage' }, 403);
    }

    const now = new Date().toISOString();
    const senderRole = role === 'admin' || assignedTicket ? 'support' : 'user';
    const senderName = auth.context.profile?.name || auth.context.user?.email || 'User';
    const { count: previousSupportMessageCount, error: countError } = await serviceClient()
      .from('support_messages')
      .select('id', { count: 'exact', head: true })
      .eq('ticket_id', id)
      .eq('sender_role', 'support');
    if (countError) throw new Error(countError.message);

    const messagesToInsert: any[] = [];
    if (senderRole === 'support' && Number(previousSupportMessageCount || 0) === 0) {
      messagesToInsert.push({
        id: generateId(),
        ticket_id: id,
        sender_id: null,
        sender_role: 'system',
        content: `${senderName} from Support has joined your conversation.`,
        metadata: {
          senderName: 'ProMatchAI Support',
          event: 'support_connected',
          supportAgentName: senderName,
        },
        created_at: now,
      });
    }
    messagesToInsert.push({
      id: generateId(),
      ticket_id: id,
      sender_id: auth.context.user?.id,
      sender_role: senderRole,
      content: String(body.content),
      metadata: { senderName },
      created_at: now,
    });

    const { error: messageError } = await serviceClient()
      .from('support_messages')
      .insert(messagesToInsert);
    if (messageError) throw new Error(messageError.message);

    const nextStatus = ticket.status === 'closed'
      ? 'reopened'
      : senderRole === 'support' && (ticket.status === 'open' || ticket.status === 'waiting_on_user')
      ? 'assigned'
      : ticket.status;
    const { data: nextTicket, error: updateError } = await serviceClient()
      .from('support_tickets')
      .update({
        status: nextStatus,
        last_message_at: now,
        closed_at: nextStatus === 'reopened' ? null : ticket.closed_at,
      })
      .eq('id', id)
      .select('*')
      .single();
    if (updateError) throw new Error(updateError.message);

    const messages = await fetchSupportMessagesByTicketIds([id]);
    const profileById = await fetchSupportProfiles([
      nextTicket.user_id,
      nextTicket.assigned_to,
      ...messages.map((message: any) => message.sender_id),
    ]);
    const hydrated = toSupportTicketResponse(nextTicket, messages, profileById);

    const notifyUserId = senderRole === 'user' ? ticket.assigned_to : ticket.user_id;
    await insertNotification(notifyUserId, {
      title: senderRole === 'support' && Number(previousSupportMessageCount || 0) === 0
        ? 'Human support connected'
        : 'New support message',
      message: senderRole === 'support' && Number(previousSupportMessageCount || 0) === 0
        ? `${senderName} from Support has joined your conversation.`
        : `${senderName}: ${String(body.content).slice(0, 120)}`,
      type: 'message',
      data: { ticketId: id },
    });

    return c.json({ success: true, data: hydrated });
  } catch (error) {
    console.log('Error adding support message:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// ============= ANALYTICS ROUTES =============

// Get analytics data for admin dashboard
app.get('/make-server-215f50be/analytics', async (c) => {
  try {
    const auth = await requireAdminOrEmployer(c);
    if (auth.error) return auth.error;

    const users = await kv.getByPrefix('user:');
    const allJobs = await kv.getByPrefix('job:');
    const courses = await kv.getByPrefix('course:');
    const allApplications = await kv.getByPrefix('application:');
    const role = auth.context.profile?.role || auth.context.profile?.userType;
    const jobs = role === 'admin'
      ? allJobs
      : allJobs.filter((job: any) => job.employerId === auth.context.user?.id || job.employer_id === auth.context.user?.id);
    const jobIds = new Set(jobs.map((job: any) => String(job.id)));
    const applications = role === 'admin'
      ? allApplications
      : allApplications.filter((application: any) => jobIds.has(String(application.jobId)));

    const refugees = users.filter((u: any) => u.userType === 'refugee');
    const employers = users.filter((u: any) => u.userType === 'employer');
    const activeJobs = jobs.filter((j: any) => j.status === 'active');
    const activeCourses = courses.filter((c: any) => c.status === 'active');
    const pendingApplications = applications.filter((a: any) => a.status === 'pending');

    return c.json({
      success: true,
      data: {
        totalUsers: users.length,
        totalRefugees: refugees.length,
        totalEmployers: employers.length,
        totalJobs: jobs.length,
        activeJobs: activeJobs.length,
        totalCourses: courses.length,
        activeCourses: activeCourses.length,
        totalApplications: applications.length,
        pendingApplications: pendingApplications.length,
      },
    });
  } catch (error) {
    console.log('Error fetching analytics:', error);
    return c.json({ success: false, error: String(error) }, 500);
  }
});

// Health check
app.get('/make-server-215f50be/health', (c) => {
  return c.json({ success: true, message: 'Server is running' });
});

Deno.serve(app.fetch);
