import { createClient } from "jsr:@supabase/supabase-js@2.49.8";

type StoreKind = "user" | "job" | "course" | "application" | "shortlist";

const client = () => createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

const getKind = (key: string): StoreKind => {
  const [prefix] = key.split(":");
  if (["user", "job", "course", "application", "shortlist"].includes(prefix)) {
    return prefix as StoreKind;
  }
  throw new Error(`Unsupported store key: ${key}`);
};

const getId = (key: string) => key.split(":").slice(1).join(":");

const toSnakeProfile = (value: any) => ({
  id: value.id,
  email: value.email || "",
  name: value.name || "Unnamed user",
  role: value.role || value.userType || "refugee",
  phone: value.phone || null,
  location: value.location || null,
  language: value.language || "en",
  languages: value.languages || ["English"],
  skills: value.skills || [],
  learning: value.learning || [],
  education: value.education || [],
  experience: value.experience || [],
  completed_courses: value.completedCourses || value.completed_courses || 0,
  badges: value.badges || [],
  earned_certificates: value.earnedCertificates || value.earned_certificates || [],
  interests: value.interests || [],
  preferred_sectors: value.preferredSectors || value.preferred_sectors || [],
  preferred_opportunity_types: value.preferredOpportunityTypes || value.preferred_opportunity_types || [],
  bio: value.bio || null,
  summary: value.summary || null,
  work_mode_preference: value.workModePreference || value.work_mode_preference || "flexible",
  organization_name: value.organizationName || value.organization_name || null,
  organization_description: value.organizationDescription || value.organization_description || null,
  organization_logo: value.organizationLogo || value.organization_logo || null,
  profile_picture: value.profilePicture || value.profile_picture || null,
  data: value,
});

const fromProfile = (row: any) => ({
  ...(row.data || {}),
  id: row.id,
  email: row.email,
  name: row.name,
  role: row.role,
  userType: row.role,
  phone: row.phone,
  location: row.location,
  language: row.language,
  languages: row.languages || [],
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
  bio: row.bio,
  summary: row.summary,
  workModePreference: row.work_mode_preference,
  organizationName: row.organization_name,
  organizationDescription: row.organization_description,
  organizationLogo: row.organization_logo,
  profilePicture: row.profile_picture,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const toSnakeJob = (value: any) => ({
  id: value.id,
  employer_id: value.employerId || value.employer_id || null,
  title: value.title || "",
  company: value.company || "",
  location: value.location || "",
  description: value.description || "",
  type: value.type || "Full-time",
  status: value.status || "active",
  salary: value.salary || null,
  logo: value.logo || null,
  required_skills: value.requiredSkills || value.required_skills || value.skills || [],
  preferred_skills: value.preferredSkills || value.preferred_skills || [],
  required_languages: value.requiredLanguages || value.required_languages || [],
  category: value.category || [],
  work_mode: value.workMode || value.work_mode || "onsite",
  minimum_experience: value.minimumExperience || value.minimum_experience || 0,
  training_requirements: value.trainingRequirements || value.training_requirements || [],
  preferred_badges: value.preferredBadges || value.preferred_badges || [],
  location_is_mandatory: Boolean(value.locationIsMandatory || value.location_is_mandatory),
  data: value,
});

const fromJob = (row: any) => ({
  ...(row.data || {}),
  id: row.id,
  employerId: row.employer_id,
  title: row.title,
  company: row.company,
  location: row.location,
  description: row.description,
  type: row.type,
  status: row.status,
  salary: row.salary,
  logo: row.logo,
  requiredSkills: row.required_skills || [],
  preferredSkills: row.preferred_skills || [],
  requiredLanguages: row.required_languages || [],
  category: row.category || [],
  workMode: row.work_mode,
  minimumExperience: row.minimum_experience,
  trainingRequirements: row.training_requirements || [],
  preferredBadges: row.preferred_badges || [],
  locationIsMandatory: row.location_is_mandatory,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const toSnakeCourse = (value: any) => ({
  id: value.id,
  creator_id: value.creatorId || value.creator_id || null,
  title: value.title || "",
  description: value.description || "",
  category: value.category || "General",
  level: value.level || "beginner",
  duration: value.duration || null,
  issuer: value.issuer || "ProMatchAI Learning Center",
  certificate_name: value.certificateName || value.certificate_name || null,
  thumbnail_url: value.thumbnailUrl || value.thumbnail_url || null,
  instructor: value.instructor || {},
  prerequisites: value.prerequisites || [],
  learning_objectives: value.learningObjectives || value.learning_objectives || [],
  modules: value.modules || [],
  pricing: value.pricing || { isFreeForRefugees: true, price: 0, currency: "USD" },
  discussion_enabled: value.discussionEnabled ?? value.discussion_enabled ?? true,
  certificate_enabled: value.certificateEnabled ?? value.certificate_enabled ?? true,
  status: value.status || "active",
  offline_available: Boolean(value.offlineAvailable || value.offline_available),
  video_url: value.videoUrl || value.video_url || null,
  materials: value.materials || [],
  data: value,
});

const fromCourse = (row: any) => ({
  ...(row.data || {}),
  id: row.id,
  creatorId: row.creator_id || row.data?.creatorId || null,
  title: row.title,
  description: row.description,
  category: row.category || row.data?.category || "General",
  level: row.level || row.data?.level || "beginner",
  duration: row.duration,
  issuer: row.issuer,
  certificateName: row.certificate_name,
  thumbnailUrl: row.thumbnail_url || row.data?.thumbnailUrl,
  instructor: row.instructor || row.data?.instructor || {},
  prerequisites: row.prerequisites || row.data?.prerequisites || [],
  learningObjectives: row.learning_objectives || row.data?.learningObjectives || [],
  modules: row.modules || row.data?.modules || [],
  pricing: row.pricing || row.data?.pricing || { isFreeForRefugees: true, price: 0, currency: "USD" },
  discussionEnabled: row.discussion_enabled ?? row.data?.discussionEnabled ?? true,
  certificateEnabled: row.certificate_enabled ?? row.data?.certificateEnabled ?? true,
  status: row.status,
  offlineAvailable: row.offline_available,
  videoUrl: row.video_url,
  materials: row.materials || [],
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const toSnakeApplication = (value: any) => ({
  id: value.id,
  user_id: value.userId || value.user_id,
  job_id: value.jobId || value.job_id,
  status: value.status || "submitted",
  introduction: value.introduction || null,
  cover_letter: value.coverLetter || value.cover_letter || null,
  cv_url: value.cv || value.cvUrl || value.cv_url || null,
  data: value,
});

const fromApplication = (row: any) => ({
  ...(row.data || {}),
  id: row.id,
  userId: row.user_id,
  jobId: row.job_id,
  status: row.status,
  introduction: row.introduction,
  coverLetter: row.cover_letter,
  cv: row.cv_url,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const toSnakeShortlist = (value: any) => ({
  id: value.id,
  opportunity_id: value.opportunityId || value.opportunity_id,
  candidate_id: value.candidateId || value.candidate_id,
  company_id: value.companyId || value.company_id || null,
  note: value.note || null,
  invitation_status: value.invitationStatus || value.invitation_status || null,
  invitation_note: value.invitationNote || value.invitation_note || null,
  invited_at: value.invitedAt || value.invited_at || null,
  data: value,
});

const fromShortlist = (row: any) => ({
  ...(row.data || {}),
  id: row.id,
  opportunityId: row.opportunity_id,
  candidateId: row.candidate_id,
  companyId: row.company_id,
  note: row.note,
  invitationStatus: row.invitation_status,
  invitationNote: row.invitation_note,
  invitedAt: row.invited_at,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const isMissingColumnError = (error: any) => {
  const message = String(error?.message || error || "").toLowerCase();
  return message.includes("column") && (message.includes("does not exist") || message.includes("schema cache"));
};

const toLegacyCourse = (value: any) => ({
  id: value.id,
  title: value.title || "",
  description: value.description || "",
  duration: value.duration || null,
  issuer: value.issuer || "ProMatchAI Learning Center",
  certificate_name: value.certificateName || value.certificate_name || null,
  status: value.status || "active",
  offline_available: Boolean(value.offlineAvailable || value.offline_available),
  video_url: value.videoUrl || value.video_url || null,
  materials: value.materials || [],
  data: value,
});

const tableByKind: Record<StoreKind, string> = {
  user: "profiles",
  job: "jobs",
  course: "courses",
  application: "applications",
  shortlist: "shortlists",
};

const toRow = (kind: StoreKind, value: any) => {
  if (kind === "user") return toSnakeProfile(value);
  if (kind === "job") return toSnakeJob(value);
  if (kind === "course") return toSnakeCourse(value);
  if (kind === "application") return toSnakeApplication(value);
  return toSnakeShortlist(value);
};

const fromRow = (kind: StoreKind, row: any) => {
  if (kind === "user") return fromProfile(row);
  if (kind === "job") return fromJob(row);
  if (kind === "course") return fromCourse(row);
  if (kind === "application") return fromApplication(row);
  return fromShortlist(row);
};

export const set = async (key: string, value: any): Promise<void> => {
  const kind = getKind(key);
  const supabase = client();
  const row = toRow(kind, { ...value, id: getId(key) });
  let { error } = await supabase.from(tableByKind[kind]).upsert(row);
  if (error && kind === "course" && isMissingColumnError(error)) {
    const fallbackRow = toLegacyCourse({ ...value, id: getId(key) });
    const fallback = await supabase.from(tableByKind[kind]).upsert(fallbackRow);
    error = fallback.error;
  }
  if (error) throw new Error(error.message);

  if (kind === "user" && (value.role === "employer" || value.userType === "employer") && value.organizationName) {
    const { error: employerError } = await supabase.from("employers").upsert({
      id: `org-${getId(key)}`,
      owner_id: getId(key),
      organization_name: value.organizationName,
      description: value.organizationDescription || null,
      logo_url: value.organizationLogo || null,
      data: {
        ...value,
        organizationRole: value.organizationRole || "owner",
        createdFrom: value.createdFrom || "organization_profile",
      },
    });
    if (employerError) throw new Error(employerError.message);
  }
};

export const get = async (key: string): Promise<any> => {
  const kind = getKind(key);
  const { data, error } = await client().from(tableByKind[kind]).select("*").eq("id", getId(key)).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? fromRow(kind, data) : null;
};

export const del = async (key: string): Promise<void> => {
  const kind = getKind(key);
  const { error } = await client().from(tableByKind[kind]).delete().eq("id", getId(key));
  if (error) throw new Error(error.message);
};

export const getByPrefix = async (prefix: string): Promise<any[]> => {
  const kind = getKind(prefix);
  const { data, error } = await client().from(tableByKind[kind]).select("*").order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data || []).map((row) => fromRow(kind, row));
};
