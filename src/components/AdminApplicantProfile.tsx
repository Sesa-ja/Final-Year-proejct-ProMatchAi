import { useMemo, useState } from 'react';
import {
  Award,
  Briefcase,
  Calendar,
  Check,
  CheckCircle,
  FileText,
  GraduationCap,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Save,
  Sparkles,
  TrendingUp,
  User,
  X,
} from 'lucide-react';
import { ApplicationStatus } from '../App';
import { calculateAIMatchDetails, calculateAIMatchScore } from '../utils/aiMatching';
import { Badge } from './ui/badge';
import { Button } from './ui/button';

interface AdminApplicantProfileProps {
  application: {
    id: string;
    userId: string;
    userName: string;
    userEmail: string;
    jobId: string;
    jobTitle: string;
    company: string;
    location: string;
    status: ApplicationStatus;
    appliedDate: string;
    userSkills?: string[];
    requiredSkills?: string[];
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
    matchScore?: number;
  };
  onClose: () => void;
  onStatusChange: (newStatus: ApplicationStatus, updates?: Partial<AdminApplicantProfileProps['application']>) => void;
}

const statusOptions: Array<{ value: ApplicationStatus; label: string }> = [
  { value: 'submitted', label: 'Submitted' },
  { value: 'under_review', label: 'Under Review' },
  { value: 'shortlisted', label: 'Shortlisted' },
  { value: 'interview_scheduled', label: 'Interview' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'rejected', label: 'Rejected' },
];

const statusStyles: Record<ApplicationStatus, string> = {
  submitted: 'border-amber-200 bg-amber-50 text-amber-700',
  under_review: 'border-blue-200 bg-blue-50 text-blue-700',
  shortlisted: 'border-purple-200 bg-purple-50 text-purple-700',
  interview_scheduled: 'border-teal-200 bg-teal-50 text-teal-700',
  accepted: 'border-emerald-200 bg-gradient-to-r from-emerald-50 to-lime-50 text-emerald-700',
  rejected: 'border-rose-200 bg-rose-50 text-rose-700',
};

const formatDate = (dateString?: string) => {
  const date = dateString ? new Date(dateString) : null;
  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
    : 'Date not available';
};

const SectionCard = ({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: typeof User;
  children: React.ReactNode;
}) => (
  <section className="rounded-2xl border border-[#D8E6F2] bg-white/95 p-4 shadow-sm sm:p-5">
    <div className="mb-4 flex items-center gap-2">
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[linear-gradient(135deg,#EEF4FF_0%,#F7ECFF_100%)] text-[#2E63C3] shadow-sm">
        <Icon className="h-4 w-4" />
      </div>
      <h3 className="font-semibold text-[#173B57]">{title}</h3>
    </div>
    {children}
  </section>
);

export default function AdminApplicantProfile({ application, onClose, onStatusChange }: AdminApplicantProfileProps) {
  const [status, setStatus] = useState<ApplicationStatus>(application.status);
  const [notes, setNotes] = useState('');
  const initialInterviewDate = application.interviewProposedAt && !Number.isNaN(new Date(application.interviewProposedAt).getTime())
    ? new Date(application.interviewProposedAt).toISOString().slice(0, 10)
    : '';
  const initialInterviewTime = application.interviewProposedAt && !Number.isNaN(new Date(application.interviewProposedAt).getTime())
    ? new Date(application.interviewProposedAt).toTimeString().slice(0, 5)
    : '';
  const [interviewDate, setInterviewDate] = useState(initialInterviewDate);
  const [interviewTime, setInterviewTime] = useState(initialInterviewTime);
  const [interviewMode, setInterviewMode] = useState<'video' | 'phone' | 'in_person'>(application.interviewMode || 'video');
  const [interviewLocation, setInterviewLocation] = useState(application.interviewLocation || '');
  const [recruiterMessage, setRecruiterMessage] = useState(application.interviewNote || '');

  const applicantProfile = useMemo(() => {
    try {
      const storedUsers = localStorage.getItem('promatchai_users');
      const users = storedUsers ? JSON.parse(storedUsers) : [];
      return users.find((user: { id?: string }) => String(user.id) === String(application.userId)) || null;
    } catch (error) {
      console.error('Could not load applicant profile:', error);
      return null;
    }
  }, [application.userId]);

  const userSkills = applicantProfile?.skills || application.userSkills || [];
  const requiredSkills = application.requiredSkills || [];
  const education = applicantProfile?.education || [];
  const experience = applicantProfile?.experience || [];
  const allApplications = applicantProfile?.applications || [];

  const fallbackMatchScore = calculateAIMatchScore(userSkills, requiredSkills);
  const matchScore = Number.isFinite(application.matchScore as number)
    ? Math.max(0, Math.min(100, Math.round(Number(application.matchScore))))
    : fallbackMatchScore;
  const clampedMatchScore = Math.max(0, Math.min(matchScore, 100));
  const matchDetails = calculateAIMatchDetails(userSkills, requiredSkills, 'en');

  const matchingSkills = userSkills.filter((skill: string) =>
    requiredSkills.some((reqSkill) =>
      reqSkill.toLowerCase().includes(skill.toLowerCase()) ||
      skill.toLowerCase().includes(reqSkill.toLowerCase()),
    ),
  );
  const missingSkills = requiredSkills.filter((reqSkill) =>
    !userSkills.some((skill: string) =>
      reqSkill.toLowerCase().includes(skill.toLowerCase()) ||
      skill.toLowerCase().includes(reqSkill.toLowerCase()),
    ),
  );

  const activeStatusIndex = Math.max(0, statusOptions.findIndex((option) => option.value === status));

  const handleSave = () => {
    const interviewProposedAt = interviewDate && interviewTime
      ? new Date(`${interviewDate}T${interviewTime}`).toISOString()
      : application.interviewProposedAt;
    const hasInterviewUpdate = status === 'interview_scheduled' && Boolean(interviewProposedAt);

    onStatusChange(status, hasInterviewUpdate ? {
      interviewNote: recruiterMessage.trim() || `We would like to invite you to an interview for ${application.jobTitle}.`,
      interviewReason: application.interviewReason || 'Your profile and application show strong alignment with this opportunity.',
      interviewProposedAt,
      interviewMode,
      interviewLocation: interviewLocation.trim() || (interviewMode === 'in_person' ? 'Address to be shared by the employer' : 'Contact details to be shared by the employer'),
      interviewAgreementStatus: 'pending',
      interviewRequestedAt: undefined,
      interviewRequestedMode: undefined,
      interviewRequestedLocation: undefined,
      interviewChangeMessage: undefined,
    } : undefined);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-[linear-gradient(180deg,#F7FBFE_0%,#EEF9FF_52%,#FFF7FC_100%)] shadow-2xl">
        <header className="border-b border-[#D8E6F2] bg-[linear-gradient(135deg,#FFFFFF_0%,#F1F6FF_55%,#FFF4EC_100%)] px-4 py-4 sm:px-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-xl font-semibold text-[#173B57]">Applicant Profile</h2>
              <p className="mt-1 truncate text-sm text-slate-600">
                {application.jobTitle} at {application.company}
              </p>
            </div>
            <button
              onClick={onClose}
              className="rounded-full p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close applicant profile"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="space-y-5">
              <SectionCard title="Personal Details" icon={User}>
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,#2E63C3_0%,#9A3FF2_100%)] text-2xl font-semibold text-white">
                    {application.userName.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-xl font-semibold text-slate-900">{application.userName}</h3>
                      <Badge className={statusStyles[status]}>{statusOptions.find((option) => option.value === status)?.label}</Badge>
                    </div>
                    <div className="mt-3 grid gap-2 text-sm text-slate-600 sm:grid-cols-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <Mail className="h-4 w-4 shrink-0 text-slate-400" />
                        <span className="truncate">{application.userEmail || 'No email provided'}</span>
                      </div>
                      <div className="flex min-w-0 items-center gap-2">
                        <MapPin className="h-4 w-4 shrink-0 text-slate-400" />
                        <span className="truncate">{applicantProfile?.location || application.location || 'Location not listed'}</span>
                      </div>
                      <div className="flex min-w-0 items-center gap-2">
                        <Calendar className="h-4 w-4 shrink-0 text-slate-400" />
                        <span>Applied {formatDate(application.appliedDate)}</span>
                      </div>
                      {applicantProfile?.phone && (
                        <div className="flex min-w-0 items-center gap-2">
                          <Phone className="h-4 w-4 shrink-0 text-slate-400" />
                          <span className="truncate">{applicantProfile.phone}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </SectionCard>

              <SectionCard title="AI Match Analysis" icon={Sparkles}>
                <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_220px]">
                  <div>
                    <div className="mb-3 flex items-end justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium text-slate-700">Overall Match Score</p>
                        <p className="text-xs text-slate-500">Skill alignment with this opportunity</p>
                      </div>
                      <span className="text-3xl font-semibold text-slate-900">{matchScore}%</span>
                    </div>
                    <div className="h-3 overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full rounded-full ${
                          matchScore >= 80
                            ? 'bg-[linear-gradient(90deg,#16A06D_0%,#00A6D6_100%)]'
                            : matchScore >= 60
                              ? 'bg-[linear-gradient(90deg,#D48A1F_0%,#E05A73_100%)]'
                              : 'bg-[linear-gradient(90deg,#E05A73_0%,#D43D3D_100%)]'
                        }`}
                        style={{ width: `${clampedMatchScore}%` }}
                      />
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Badge variant={matchDetails.confidence === 'high' ? 'default' : 'secondary'}>
                        {matchDetails.confidenceLabel}
                      </Badge>
                      {matchScore >= 80 && (
                        <Badge className="bg-purple-100 text-purple-700">
                          <Award className="mr-1 h-3 w-3" />
                          Top Candidate
                        </Badge>
                      )}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-green-200 bg-green-50 p-3">
                    <div className="mb-2 flex items-center gap-2 text-sm font-medium text-green-900">
                      <CheckCircle className="h-4 w-4 text-green-600" />
                      Matching Skills ({matchingSkills.length})
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {matchingSkills.length > 0 ? matchingSkills.map((skill: string) => (
                        <span key={skill} className="rounded-full bg-green-100 px-2.5 py-1 text-xs text-green-800">
                          {skill}
                        </span>
                      )) : (
                        <span className="text-sm text-green-800">No exact skill matches yet</span>
                      )}
                    </div>
                  </div>
                </div>

                {missingSkills.length > 0 && (
                  <div className="mt-4 rounded-2xl border border-orange-200 bg-orange-50 p-3">
                    <div className="mb-2 flex items-center gap-2 text-sm font-medium text-orange-900">
                      <TrendingUp className="h-4 w-4 text-orange-600" />
                      Skills to Develop ({missingSkills.length})
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {missingSkills.map((skill) => (
                        <span key={skill} className="rounded-full bg-orange-100 px-2.5 py-1 text-xs text-orange-800">
                          {skill}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </SectionCard>

              {application.introduction && (
                <SectionCard title="Applicant Introduction" icon={MessageSquare}>
                  <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">{application.introduction}</p>
                </SectionCard>
              )}

              <div className="grid gap-5 md:grid-cols-2">
                <SectionCard title="Education" icon={GraduationCap}>
                  {education.length > 0 ? (
                    <div className="space-y-3">
                      {education.map((entry: any, index: number) => (
                        <div key={entry.id || index} className="border-l-4 border-purple-400 pl-3">
                          <p className="font-medium text-slate-900">{entry.degree || entry.field || 'Education entry'}</p>
                          <p className="text-sm text-slate-600">{entry.school || 'Institution not listed'}</p>
                          <p className="text-xs text-slate-500">{[entry.startYear, entry.endYear].filter(Boolean).join(' - ')}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-slate-500">No education details added yet.</p>
                  )}
                </SectionCard>

                <SectionCard title="Experience" icon={Briefcase}>
                  {experience.length > 0 ? (
                    <div className="space-y-3">
                      {experience.map((entry: any, index: number) => (
                        <div key={entry.id || index} className="border-l-4 border-blue-400 pl-3">
                          <p className="font-medium text-slate-900">{entry.position || 'Experience entry'}</p>
                          <p className="text-sm text-slate-600">{entry.company || 'Company not listed'}</p>
                          <p className="text-xs text-slate-500">{[entry.startDate, entry.endDate].filter(Boolean).join(' - ')}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-slate-500">No experience details added yet.</p>
                  )}
                </SectionCard>
              </div>

              <SectionCard title="Applied Jobs" icon={FileText}>
                {allApplications.length > 0 ? (
                  <div className="space-y-2">
                    {allApplications.slice(0, 4).map((entry: any) => (
                      <div key={entry.id} className="flex items-center justify-between gap-3 rounded-xl border border-[#E2ECF5] bg-[#FBFDFF] px-3 py-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">{entry.jobTitle || 'Untitled opportunity'}</p>
                          <p className="truncate text-xs text-slate-500">{entry.company || 'Company not listed'}</p>
                        </div>
                        <Badge className={statusStyles[(entry.status || 'submitted') as ApplicationStatus] || statusStyles.submitted}>
                          {statusOptions.find((option) => option.value === entry.status)?.label || 'Submitted'}
                        </Badge>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">This is the applicant's first recorded application.</p>
                )}
              </SectionCard>
            </div>

            <aside className="space-y-5">
              <SectionCard title="Application Status" icon={CheckCircle}>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ApplicationStatus)}
                  className={`w-full rounded-xl border px-3 py-3 text-sm font-medium outline-none focus:ring-2 focus:ring-blue-200 ${statusStyles[status]}`}
                >
                  {statusOptions.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
                {application.interviewAgreementStatus && (
                  <div className="mt-3 rounded-2xl border border-[#D8E6F2] bg-[linear-gradient(135deg,#F7FBFE_0%,#F7ECFF_100%)] p-3 text-sm text-[#173B57]">
                    <p className="font-semibold">Candidate response</p>
                    <p className="mt-1 capitalize">{application.interviewAgreementStatus.replace(/_/g, ' ')}</p>
                    {application.interviewRequestedAt && (
                      <p className="mt-2 text-[#4C667D]">Requested time: {new Date(application.interviewRequestedAt).toLocaleString()}</p>
                    )}
                    {application.interviewRequestedMode && (
                      <p className="mt-1 text-[#4C667D]">Preferred format: {application.interviewRequestedMode.replace(/_/g, ' ')}</p>
                    )}
                    {application.interviewRequestedLocation && (
                      <p className="mt-1 text-[#4C667D]">Student details: {application.interviewRequestedLocation}</p>
                    )}
                    {application.interviewChangeMessage && (
                      <p className="mt-1 text-[#4C667D]">Message: {application.interviewChangeMessage}</p>
                    )}
                  </div>
                )}

                <div className="mt-4 space-y-3">
                  {statusOptions.slice(0, status === 'rejected' ? 2 : 5).map((option, index) => {
                    const isActive = index <= activeStatusIndex;
                    return (
                      <div key={option.value} className="flex items-center gap-3">
                        <div className={`flex h-7 w-7 items-center justify-center rounded-full border ${
                          isActive ? 'border-blue-500 bg-blue-500 text-white' : 'border-slate-200 bg-white text-slate-400'
                        }`}>
                          {isActive ? <Check className="h-3.5 w-3.5" /> : <span className="h-2 w-2 rounded-full bg-current" />}
                        </div>
                        <span className={`text-sm ${isActive ? 'font-medium text-slate-800' : 'text-slate-500'}`}>{option.label}</span>
                      </div>
                    );
                  })}
                </div>

                {status === 'interview_scheduled' && (
                  <div className="mt-4">
                    <p className="text-sm font-medium text-slate-700">Interview Date & Time</p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <label className="block">
                        <span className="sr-only">Interview date</span>
                        <input
                          type="date"
                          value={interviewDate}
                          onChange={(e) => setInterviewDate(e.target.value)}
                          className="h-11 w-full min-w-0 rounded-xl border border-[#D8E6F2] bg-white px-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                        />
                      </label>
                      <label className="block">
                        <span className="sr-only">Interview time</span>
                        <input
                          type="time"
                          value={interviewTime}
                          onChange={(e) => setInterviewTime(e.target.value)}
                          className="h-11 w-full min-w-0 rounded-xl border border-[#D8E6F2] bg-white px-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                        />
                      </label>
                    </div>
                    <p className="mt-2 text-xs leading-5 text-slate-500">
                      Choose a proposed slot. The separate date and time fields keep the scheduler usable on small screens.
                    </p>
                    <div className="mt-4 space-y-3">
                      <div>
                        <label className="mb-2 block text-sm font-medium text-slate-700">Interview format</label>
                        <select
                          value={interviewMode}
                          onChange={(e) => setInterviewMode(e.target.value as 'video' | 'phone' | 'in_person')}
                          className="h-11 w-full rounded-xl border border-[#D8E6F2] bg-white px-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                        >
                          <option value="video">Video call</option>
                          <option value="phone">Call</option>
                          <option value="in_person">Face to face</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-2 block text-sm font-medium text-slate-700">
                          {interviewMode === 'in_person' ? 'Meeting location / address' : 'Platform, phone number, or meeting link'}
                        </label>
                        <input
                          value={interviewLocation}
                          onChange={(e) => setInterviewLocation(e.target.value)}
                          placeholder={
                            interviewMode === 'video'
                              ? 'Google Meet, Teams, Zoom, WhatsApp video link...'
                              : interviewMode === 'phone'
                              ? 'WhatsApp, Teams call, Google Voice, phone number...'
                              : 'Office address, room, building, map link...'
                          }
                          className="h-11 w-full min-w-0 rounded-xl border border-[#D8E6F2] bg-white px-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </SectionCard>

              <SectionCard title="Message to Applicant" icon={Mail}>
                <textarea
                  value={recruiterMessage}
                  onChange={(e) => setRecruiterMessage(e.target.value)}
                  placeholder="Write a clear update or next step..."
                  rows={4}
                  className="w-full resize-none rounded-xl border border-[#D8E6F2] px-3 py-2 text-sm outline-none focus:border-blue-500"
                />
                <Button
                  type="button"
                  onClick={handleSave}
                  className="mt-3 w-full rounded-xl border-[#CFE0F3] bg-[#F7FBFE] text-[#173B57] hover:bg-[#EEF4FF]"
                  variant="outline"
                  size="sm"
                >
                  <Mail className="mr-2 h-4 w-4" />
                  Save Message With Update
                </Button>
              </SectionCard>

              <SectionCard title="Internal Notes" icon={FileText}>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Private notes for your team..."
                  rows={5}
                  className="w-full resize-none rounded-xl border border-[#D8E6F2] px-3 py-2 text-sm outline-none focus:border-blue-500"
                />
                <p className="mt-2 text-xs text-slate-500">These notes are only visible inside the employer/admin portal.</p>
              </SectionCard>
            </aside>
          </div>
        </div>

        <footer className="border-t border-[#D8E6F2] bg-white px-4 py-3 sm:px-6">
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={onClose} className="rounded-xl sm:min-w-40">
              Cancel
            </Button>
            <Button onClick={handleSave} className="rounded-xl bg-[linear-gradient(135deg,#2563EB_0%,#A21CF0_100%)] sm:min-w-44">
              <Save className="mr-2 h-4 w-4" />
              Save Changes
            </Button>
          </div>
        </footer>
      </div>
    </div>
  );
}
