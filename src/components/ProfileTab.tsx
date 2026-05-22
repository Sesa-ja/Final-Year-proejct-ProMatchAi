import { useEffect, useState, useRef } from 'react';
import { UserProfile, Education, Experience, EarnedCertificate, Application, ApplicationStatus } from '../App';
import { User, Mail, Phone, MapPin, Edit2, Check, X, Plus, Trash2, Download, Camera, LogOut, Sparkles, Share2, Wand2, FileText, Briefcase, Calendar, CheckCircle, GraduationCap, Award, Star, Globe, Edit, Info } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from './ui/dialog';
import { apiFetch } from '../utils/supabase/api';
import jsPDF from 'jspdf';
import AICVEnhancer from './AICVEnhancer';
import AIEthicsInfo from './AIEthicsInfo';
import { getTranslation } from '../utils/translations';
import AIInfoTooltip from './AIInfoTooltip';
import { computeProfileAchievements } from '../utils/profileAchievements';
import { addInterviewResponseNotification, queueEmailNotification } from '../utils/notifications';

// Counters to ensure unique IDs
let educationCounter = 0;
let experienceCounter = 0;

type StoredApplication = Application & {
  userId?: string;
  createdAt?: string;
  updatedAt?: string;
  appliedAt?: string;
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
};

const STATUS_STEPS: Array<{ key: ApplicationStatus; label: string }> = [
  { key: 'submitted', label: 'Submitted' },
  { key: 'under_review', label: 'Under Review' },
  { key: 'interview_scheduled', label: 'Interview' },
  { key: 'accepted', label: 'Accepted' },
];

const normalizeApplicationStatus = (status?: string): ApplicationStatus => {
  if (status === 'pending') return 'submitted';
  if (
    status === 'submitted' ||
    status === 'under_review' ||
    status === 'shortlisted' ||
    status === 'interview_scheduled' ||
    status === 'accepted' ||
    status === 'rejected'
  ) {
    return status;
  }
  return 'submitted';
};

const getCompactStatusMeta = (status: ApplicationStatus) => {
  const config: Record<ApplicationStatus, { label: string; className: string }> = {
    submitted: {
      label: 'Submitted',
      className: 'border-amber-200 bg-amber-50 text-amber-700',
    },
    under_review: {
      label: 'Under Review',
      className: 'border-blue-200 bg-blue-50 text-blue-700',
    },
    shortlisted: {
      label: 'Shortlisted',
      className: 'border-purple-200 bg-purple-50 text-purple-700',
    },
    interview_scheduled: {
      label: 'Interview',
      className: 'border-teal-200 bg-teal-50 text-teal-700',
    },
    accepted: {
      label: 'Accepted',
      className: 'border-emerald-200 bg-gradient-to-r from-emerald-50 to-lime-50 text-emerald-700 shadow-sm',
    },
    rejected: {
      label: 'Rejected',
      className: 'border-rose-200 bg-rose-50 text-rose-700',
    },
  };

  return config[status] || config.submitted;
};

interface ProfileTabProps {
  userProfile: UserProfile;
  onLogout?: () => void;
  onUpdateProfile: (profile: UserProfile) => void;
}

const mockBadges = [
  { name: 'First Course', icon: '🎓', earned: true },
  { name: 'Quick Learner', icon: '⚡', earned: true },
  { name: 'Team Player', icon: '🤝', earned: false },
  { name: 'Tech Savvy', icon: '💻', earned: false },
  { name: 'Language Pro', icon: '🗣️', earned: false },
  { name: 'Top Performer', icon: '⭐', earned: false },
];

const badgeColors = [
  'bg-gradient-to-br from-blue-400 to-blue-600 text-white',
  'bg-gradient-to-br from-green-400 to-green-600 text-white',
  'bg-gradient-to-br from-purple-400 to-purple-600 text-white',
  'bg-gradient-to-br from-yellow-400 to-yellow-600 text-white',
  'bg-gradient-to-br from-pink-400 to-pink-600 text-white',
  'bg-gradient-to-br from-indigo-400 to-indigo-600 text-white',
];

const achievementStyles = {
  gold: {
    medal: 'bg-amber-100 text-amber-600',
    bar: 'bg-amber-400',
  },
  silver: {
    medal: 'bg-slate-100 text-slate-500',
    bar: 'bg-slate-400',
  },
  green: {
    medal: 'bg-emerald-100 text-emerald-600',
    bar: 'bg-emerald-400',
  },
  purple: {
    medal: 'bg-violet-100 text-violet-600',
    bar: 'bg-violet-400',
  },
} as const;

const skillTagStyles = [
  {
    dot: 'bg-[#2E63C3]',
    chip: 'border-[#D6E5F8] bg-[#EEF5FF] text-[#214B8D]',
  },
  {
    dot: 'bg-[#2F7A5D]',
    chip: 'border-[#D8EEE4] bg-[#EEF9F3] text-[#235D48]',
  },
  {
    dot: 'bg-[#C97A1B]',
    chip: 'border-[#F3E2CB] bg-[#FFF6EB] text-[#9A5C12]',
  },
  {
    dot: 'bg-[#8A52CC]',
    chip: 'border-[#E8DBF8] bg-[#F7F1FF] text-[#6F3FB0]',
  },
];

export default function ProfileTab({ userProfile, onLogout, onUpdateProfile }: ProfileTabProps) {
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [selectedCertificate, setSelectedCertificate] = useState<EarnedCertificate | null>(null);
  const [editingContact, setEditingContact] = useState(false);
  const [editingSkills, setEditingSkills] = useState(false);
  const [editingEducation, setEditingEducation] = useState(false);
  const [editingExperience, setEditingExperience] = useState(false);
  const [showAICVEnhancer, setShowAICVEnhancer] = useState(false);
  const [showAIEthics, setShowAIEthics] = useState(false);
  const [currentExperienceIndex, setCurrentExperienceIndex] = useState<number | null>(null);
  const [rescheduleApplication, setRescheduleApplication] = useState<StoredApplication | null>(null);
  const [rescheduleDateTime, setRescheduleDateTime] = useState('');
  const [rescheduleMode, setRescheduleMode] = useState<'video' | 'phone' | 'in_person'>('video');
  const [rescheduleLocation, setRescheduleLocation] = useState('');
  const [rescheduleMessage, setRescheduleMessage] = useState('');
  const [contactData, setContactData] = useState({
    email: userProfile.email || '',
    phone: userProfile.phone || '',
    location: userProfile.location || '',
  });
  const [skillsData, setSkillsData] = useState(userProfile.skills || []);
  const [newSkill, setNewSkill] = useState('');
  const [educationData, setEducationData] = useState<Education[]>(userProfile.education || []);
  const [experienceData, setExperienceData] = useState<Experience[]>(userProfile.experience || []);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const t = getTranslation(userProfile.language);
  
  const formatDate = (dateString?: string) => {
    if (!dateString) return 'Date not available';
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return 'Date not available';
    return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  };
  
  const loadApplications = (): StoredApplication[] => {
    const profileApplications = (userProfile.applications || []).map((application) => ({
      ...application,
      status: normalizeApplicationStatus(application.status),
    }));

    try {
      const storedApplications = localStorage.getItem('promatchai_applications');
      const globalApplications: StoredApplication[] = storedApplications ? JSON.parse(storedApplications) : [];
      const userApplications = globalApplications
        .filter((application) => String(application.userId) === String(userProfile.id))
        .map((application) => ({
          ...application,
          status: normalizeApplicationStatus(application.status),
          appliedDate: application.appliedDate || application.appliedAt || application.createdAt || new Date().toISOString(),
        }));

      const byId = new Map<string, StoredApplication>();
      profileApplications.forEach((application) => byId.set(String(application.id), application));
      userApplications.forEach((application) => byId.set(String(application.id), application));

      return Array.from(byId.values()).sort((a, b) => {
        const aTime = new Date(a.updatedAt || a.appliedDate || a.createdAt || 0).getTime();
        const bTime = new Date(b.updatedAt || b.appliedDate || b.createdAt || 0).getTime();
        return (Number.isNaN(bTime) ? 0 : bTime) - (Number.isNaN(aTime) ? 0 : aTime);
      });
    } catch (error) {
      console.error('Error loading profile applications:', error);
      return profileApplications;
    }
  };

  const [applications, setApplications] = useState<StoredApplication[]>(loadApplications);

  useEffect(() => {
    setApplications(loadApplications());

    const handleApplicationsUpdated = () => setApplications(loadApplications());
    window.addEventListener('storage', handleApplicationsUpdated);
    window.addEventListener('focus', handleApplicationsUpdated);
    window.addEventListener('promatchai-applications-updated', handleApplicationsUpdated);

    return () => {
      window.removeEventListener('storage', handleApplicationsUpdated);
      window.removeEventListener('focus', handleApplicationsUpdated);
      window.removeEventListener('promatchai-applications-updated', handleApplicationsUpdated);
    };
  }, [userProfile.id, userProfile.applications]);

  const getApplicationTimeline = (status: ApplicationStatus) => {
    if (status === 'rejected') {
      return [
        { key: 'submitted', label: 'Submitted' },
        { key: 'under_review', label: 'Under Review' },
        { key: 'rejected', label: 'Rejected' },
      ];
    }

    if (status === 'shortlisted') {
      return [
        { key: 'submitted', label: 'Submitted' },
        { key: 'under_review', label: 'Under Review' },
        { key: 'shortlisted', label: 'Shortlisted' },
        { key: 'interview_scheduled', label: 'Interview' },
        { key: 'accepted', label: 'Accepted' },
      ];
    }

    return STATUS_STEPS;
  };

  const getActiveTimelineIndex = (status: ApplicationStatus, timeline: Array<{ key: string; label: string }>) => {
    const index = timeline.findIndex((step) => step.key === status);
    return index >= 0 ? index : 0;
  };

  const findEmployerForApplication = (application: StoredApplication) => {
    try {
      const storedShortlists = localStorage.getItem('promatchai_shortlists');
      const shortlists = storedShortlists ? JSON.parse(storedShortlists) : [];
      const shortlist = shortlists.find((record: any) =>
        String(record.candidateId) === String(userProfile.id) &&
        String(record.opportunityId) === String(application.jobId),
      );

      const storedJobs = localStorage.getItem('promatchai_jobs');
      const jobs = storedJobs ? JSON.parse(storedJobs) : [];
      const job = jobs.find((entry: any) => String(entry.id) === String(application.jobId));

      const storedUsers = localStorage.getItem('promatchai_users');
      const users = storedUsers ? JSON.parse(storedUsers) : [];
      const employer = users.find((user: any) =>
        String(user.id) === String(shortlist?.employerId || job?.employerId || job?.employer_id) ||
        (
          (user.userType === 'employer' || user.role === 'employer') &&
          user.organizationName &&
          application.company &&
          String(user.organizationName).toLowerCase() === String(application.company).toLowerCase()
        ),
      );

      return { shortlist, employer };
    } catch (error) {
      console.error('Error resolving employer for interview response:', error);
      return { shortlist: null, employer: null };
    }
  };

  const updateInterviewAgreement = (
    applicationId: string,
    interviewAgreementStatus: 'accepted' | 'rejected' | 'change_requested',
    changeRequest?: {
      requestedAt: string;
      message: string;
      mode?: 'video' | 'phone' | 'in_person';
      location?: string;
    },
  ) => {
    const updatedAt = new Date().toISOString();
    const targetApplication = applications.find((application) => String(application.id) === String(applicationId));
    const updateApplication = (application: StoredApplication) =>
      String(application.id) === String(applicationId)
        ? {
            ...application,
            interviewAgreementStatus,
            interviewRequestedAt: changeRequest?.requestedAt,
            interviewRequestedMode: changeRequest?.mode,
            interviewRequestedLocation: changeRequest?.location,
            interviewChangeMessage: changeRequest?.message,
            updatedAt,
          }
        : application;

    const nextApplications = applications.map(updateApplication);
    setApplications(nextApplications);

    try {
      const storedApplications = localStorage.getItem('promatchai_applications');
        if (storedApplications) {
          const globalApplications: StoredApplication[] = JSON.parse(storedApplications);
          localStorage.setItem('promatchai_applications', JSON.stringify(globalApplications.map(updateApplication)));
        }

      if (targetApplication) {
        const { shortlist, employer } = findEmployerForApplication(targetApplication);
        const storedShortlists = localStorage.getItem('promatchai_shortlists');
        if (storedShortlists) {
          const shortlists = JSON.parse(storedShortlists);
          const updatedShortlists = shortlists.map((record: any) =>
            String(record.candidateId) === String(userProfile.id) &&
            String(record.opportunityId) === String(targetApplication.jobId)
              ? {
                  ...record,
                  interviewAgreementStatus,
                  interviewRequestedAt: changeRequest?.requestedAt,
                  interviewRequestedMode: changeRequest?.mode,
                  interviewRequestedLocation: changeRequest?.location,
                  interviewChangeMessage: changeRequest?.message,
                  updatedAt,
                }
              : record,
          );
          localStorage.setItem('promatchai_shortlists', JSON.stringify(updatedShortlists));
        }

        addInterviewResponseNotification(
          employer?.id || shortlist?.employerId,
          userProfile.name || 'Candidate',
          targetApplication.jobTitle || 'the interview',
          interviewAgreementStatus,
          changeRequest,
        );
        queueEmailNotification(
          employer?.email,
          interviewAgreementStatus === 'accepted'
            ? `Interview accepted: ${targetApplication.jobTitle}`
            : interviewAgreementStatus === 'rejected'
            ? `Interview declined: ${targetApplication.jobTitle}`
            : `Interview change requested: ${targetApplication.jobTitle}`,
          interviewAgreementStatus === 'accepted'
            ? `${userProfile.name} accepted the proposed interview time for ${targetApplication.jobTitle}.`
            : interviewAgreementStatus === 'rejected'
            ? `${userProfile.name} declined the proposed interview time for ${targetApplication.jobTitle}.`
            : `${userProfile.name} requested a new interview time for ${targetApplication.jobTitle}.\n\nRequested time: ${new Date(changeRequest?.requestedAt || '').toLocaleString()}\nPreferred format: ${changeRequest?.mode?.replace(/_/g, ' ') || 'Not specified'}\nDetails: ${changeRequest?.location || 'Not provided'}\nReason: ${changeRequest?.message || ''}`,
        );

        apiFetch(`/applications/${targetApplication.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            interviewAgreementStatus,
            interviewRequestedAt: changeRequest?.requestedAt,
            interviewRequestedMode: changeRequest?.mode,
            interviewRequestedLocation: changeRequest?.location,
            interviewChangeMessage: changeRequest?.message,
            updatedAt,
          }),
        }).catch(() => {
          console.log('Application interview response sync unavailable, updated locally only');
        });

        if (shortlist?.id) {
          apiFetch(`/shortlists/${shortlist.id}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              interviewAgreementStatus,
              interviewRequestedAt: changeRequest?.requestedAt,
              interviewRequestedMode: changeRequest?.mode,
              interviewRequestedLocation: changeRequest?.location,
              interviewChangeMessage: changeRequest?.message,
              updatedAt,
            }),
          }).catch(() => {
            console.log('Shortlist interview response sync unavailable, updated locally only');
          });
        }
      }

      const storedUsers = localStorage.getItem('promatchai_users');
      if (storedUsers) {
        const users = JSON.parse(storedUsers);
        const nextUsers = users.map((user: UserProfile) =>
          String(user.id) === String(userProfile.id)
            ? {
                ...user,
                applications: (user.applications || []).map(updateApplication),
              }
            : user,
        );
        localStorage.setItem('promatchai_users', JSON.stringify(nextUsers));
      }

      const nextProfile = {
        ...userProfile,
        applications: (userProfile.applications || []).map(updateApplication),
      };
      localStorage.setItem('promatchai_current_user', JSON.stringify(nextProfile));
      onUpdateProfile(nextProfile);
      window.dispatchEvent(new CustomEvent('promatchai-applications-updated', { detail: { userId: userProfile.id } }));
      window.dispatchEvent(new CustomEvent('promatchai-interviews-updated'));
    } catch (error) {
      console.error('Error updating interview response:', error);
    }
  };

  const openRescheduleDialog = (application: StoredApplication) => {
    setRescheduleApplication(application);
    setRescheduleDateTime(application.interviewRequestedAt || '');
    setRescheduleMode(application.interviewRequestedMode || application.interviewMode || 'video');
    setRescheduleLocation(application.interviewRequestedLocation || '');
    setRescheduleMessage(application.interviewChangeMessage || '');
  };

  const submitRescheduleRequest = () => {
    if (!rescheduleApplication || !rescheduleDateTime || !rescheduleMessage.trim()) return;
    updateInterviewAgreement(rescheduleApplication.id, 'change_requested', {
      requestedAt: rescheduleDateTime,
      mode: rescheduleMode,
      location: rescheduleLocation.trim(),
      message: rescheduleMessage.trim(),
    });
    setRescheduleApplication(null);
    setRescheduleDateTime('');
    setRescheduleMode('video');
    setRescheduleLocation('');
    setRescheduleMessage('');
  };

  const profileHeadline =
    userProfile.summary ||
    userProfile.preferredSectors?.[0] ||
    userProfile.interests?.[0] ||
    userProfile.skills?.[0] ||
    'Career Profile';
  const achievements = userProfile.achievements || computeProfileAchievements(userProfile);
  const earnedCertificates: EarnedCertificate[] =
    userProfile.earnedCertificates && userProfile.earnedCertificates.length > 0
      ? userProfile.earnedCertificates
      : (userProfile.badges || [])
          .filter((badge): badge is string => typeof badge === 'string' && badge.trim().length > 0)
          .map((badge, index) => {
            const cleanedTitle = badge.trim();
            const looksGeneric = /^course completed$/i.test(cleanedTitle) || /^certificate$/i.test(cleanedTitle);

            return {
              id: `${cleanedTitle}-${index}`,
              courseTitle: looksGeneric ? `Completed Course ${index + 1}` : cleanedTitle,
              certificateName: looksGeneric ? `Course Certificate ${index + 1}` : `${cleanedTitle} Certificate`,
              issuer: 'ProMatchAI Learning Center',
              completedAt: new Date().toISOString(),
            };
          });

  const handleProfilePictureClick = () => {
    fileInputRef.current?.click();
  };

  const handleProfilePictureChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        const updatedProfile = { ...userProfile, profilePicture: reader.result as string };
        onUpdateProfile(updatedProfile);
        updateBackend(updatedProfile);
        updateLocalStorage(updatedProfile); // Save to localStorage
      };
      reader.readAsDataURL(file);
    }
  };

  const updateLocalStorage = (profile: UserProfile) => {
    if (profile.id) {
      try {
        const storedUsers = localStorage.getItem('promatchai_users');
        if (storedUsers) {
          const users = JSON.parse(storedUsers);
          const userIndex = users.findIndex((u: any) => u.id === profile.id);
          if (userIndex !== -1) {
            users[userIndex] = profile;
            localStorage.setItem('promatchai_users', JSON.stringify(users));
          }
        }
      } catch (error) {
        console.error('Error updating localStorage:', error);
      }
    }
  };

  const updateBackend = async (profile: UserProfile) => {
    if (profile.id) {
      try {
        await apiFetch(`/users/${profile.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(profile),
        });
      } catch (error) {
        console.error('Error updating profile:', error);
      }
    }
  };

  const handleSaveContact = () => {
    const updatedProfile = { ...userProfile, ...contactData };
    onUpdateProfile(updatedProfile);
    updateBackend(updatedProfile);
    updateLocalStorage(updatedProfile); // Save to localStorage
    setEditingContact(false);
  };

  const handleSaveSkills = () => {
    const updatedProfile = { ...userProfile, skills: skillsData };
    onUpdateProfile(updatedProfile);
    updateBackend(updatedProfile);
    updateLocalStorage(updatedProfile); // Save to localStorage
    setEditingSkills(false);
  };

  const handleAddSkill = () => {
    if (newSkill.trim() && !skillsData.includes(newSkill.trim())) {
      setSkillsData([...skillsData, newSkill.trim()]);
      setNewSkill('');
    }
  };

  const handleRemoveSkill = (skill: string) => {
    setSkillsData(skillsData.filter(s => s !== skill));
  };

  const handleSaveEducation = () => {
    const updatedProfile = { ...userProfile, education: educationData };
    onUpdateProfile(updatedProfile);
    updateBackend(updatedProfile);
    updateLocalStorage(updatedProfile); // Save to localStorage
    setEditingEducation(false);
  };

  const handleAddEducation = () => {
    setEducationData([...educationData, {
      id: (educationCounter++).toString(),
      school: '',
      degree: '',
      field: '',
      startYear: '',
      endYear: '',
    }]);
  };

  const handleUpdateEducation = (index: number, field: keyof Education, value: string) => {
    const updated = [...educationData];
    updated[index] = { ...updated[index], [field]: value };
    setEducationData(updated);
  };

  const handleRemoveEducation = (index: number) => {
    setEducationData(educationData.filter((_, i) => i !== index));
  };

  const handleSaveExperience = () => {
    const updatedProfile = { ...userProfile, experience: experienceData };
    onUpdateProfile(updatedProfile);
    updateBackend(updatedProfile);
    updateLocalStorage(updatedProfile); // Save to localStorage
    setEditingExperience(false);
  };

  const handleAddExperience = () => {
    setExperienceData([...experienceData, {
      id: (experienceCounter++).toString(),
      company: '',
      position: '',
      location: '',
      startDate: '',
      endDate: '',
      description: '',
    }]);
  };

  const handleUpdateExperience = (index: number, field: keyof Experience, value: string) => {
    const updated = [...experienceData];
    updated[index] = { ...updated[index], [field]: value };
    setExperienceData(updated);
  };

  const handleRemoveExperience = (index: number) => {
    setExperienceData(experienceData.filter((_, i) => i !== index));
  };

  const handleGeneratePDF = () => {
    const doc = new jsPDF();
    let yPos = 20;

    // Header
    doc.setFontSize(24);
    doc.setTextColor(37, 99, 235); // Blue
    doc.text(userProfile.name, 20, yPos);
    yPos += 10;

    // Contact Info
    doc.setFontSize(10);
    doc.setTextColor(100, 100, 100);
    if (userProfile.email) doc.text(userProfile.email, 20, yPos);
    yPos += 5;
    if (userProfile.phone) doc.text(userProfile.phone, 20, yPos);
    yPos += 5;
    if (userProfile.location) doc.text(userProfile.location, 20, yPos);
    yPos += 15;

    // Skills
    if (userProfile.skills && userProfile.skills.length > 0) {
      doc.setFontSize(14);
      doc.setTextColor(0, 0, 0);
      doc.text('Skills', 20, yPos);
      yPos += 7;
      doc.setFontSize(10);
      doc.setTextColor(60, 60, 60);
      doc.text(userProfile.skills.join(', '), 20, yPos, { maxWidth: 170 });
      yPos += 15;
    }

    // Experience
    if (userProfile.experience && userProfile.experience.length > 0) {
      doc.setFontSize(14);
      doc.setTextColor(0, 0, 0);
      doc.text('Experience', 20, yPos);
      yPos += 7;
      userProfile.experience.forEach((exp) => {
        if (yPos > 270) {
          doc.addPage();
          yPos = 20;
        }
        doc.setFontSize(12);
        doc.setTextColor(0, 0, 0);
        doc.text(exp.position, 20, yPos);
        yPos += 5;
        doc.setFontSize(10);
        doc.setTextColor(60, 60, 60);
        doc.text(`${exp.company} - ${exp.location}`, 20, yPos);
        yPos += 5;
        doc.text(`${exp.startDate} - ${exp.endDate}`, 20, yPos);
        yPos += 5;
        if (exp.description) {
          doc.text(exp.description, 20, yPos, { maxWidth: 170 });
          yPos += 10;
        }
        yPos += 5;
      });
      yPos += 5;
    }

    // Education
    if (userProfile.education && userProfile.education.length > 0) {
      if (yPos > 250) {
        doc.addPage();
        yPos = 20;
      }
      doc.setFontSize(14);
      doc.setTextColor(0, 0, 0);
      doc.text('Education', 20, yPos);
      yPos += 7;
      userProfile.education.forEach((edu) => {
        if (yPos > 270) {
          doc.addPage();
          yPos = 20;
        }
        doc.setFontSize(12);
        doc.setTextColor(0, 0, 0);
        doc.text(`${edu.degree} in ${edu.field}`, 20, yPos);
        yPos += 5;
        doc.setFontSize(10);
        doc.setTextColor(60, 60, 60);
        doc.text(edu.school, 20, yPos);
        yPos += 5;
        doc.text(`${edu.startYear} - ${edu.endYear}`, 20, yPos);
        yPos += 10;
      });
    }

    // Certificates
    if (earnedCertificates.length > 0) {
      if (yPos > 250) {
        doc.addPage();
        yPos = 20;
      }
      doc.setFontSize(14);
      doc.setTextColor(0, 0, 0);
      doc.text('Certificates', 20, yPos);
      yPos += 7;
      doc.setFontSize(10);
      doc.setTextColor(60, 60, 60);
      earnedCertificates.forEach((certificate) => {
        if (yPos > 270) {
          doc.addPage();
          yPos = 20;
        }
        doc.text(`• ${badge}`, 20, yPos);
        yPos += 5;
      });
    }

    doc.save(`${userProfile.name}_CV.pdf`);
  };

  const handleDownloadCV = () => {
    handleGeneratePDF();
  };

  const handleShare = () => {
    alert('Share profile functionality would be implemented here. Users could share their digital CV via link or QR code.');
  };

  const handleEnhanceCV = () => {
    setShowAICVEnhancer(true);
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#E8F4F8] to-[#D1E9F6] pb-4">
      <div className="max-w-4xl mx-auto px-6 py-6 space-y-6">
        {/* Profile Card */}
        <div className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-sky-500 via-blue-600 to-cyan-500 p-6 text-white shadow-lg">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(255,255,255,0.14),transparent_34%),radial-gradient(circle_at_bottom_right,rgba(255,255,255,0.10),transparent_30%)]" />
          <div className="relative flex flex-col items-center text-center">
            <div className="absolute right-0 top-0 flex items-center gap-2">
              <button
                onClick={handleEnhanceCV}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/16 backdrop-blur-sm transition-colors hover:bg-white/22"
                title={t.enhanceWithAI}
              >
                <Wand2 className="w-4 h-4" />
              </button>
              <button
                onClick={() => setShowAIEthics(true)}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/16 backdrop-blur-sm transition-colors hover:bg-white/22"
                title="Learn about AI ethics"
              >
                <Info className="w-4 h-4" />
              </button>
            </div>

            <div className="relative mb-4 mt-2">
              <div className="absolute inset-0 scale-110 rounded-full bg-[radial-gradient(circle,rgba(255,232,122,0.82)_0%,rgba(255,214,84,0.42)_38%,rgba(255,255,255,0)_72%)] blur-[2px]" />
              <div className="relative flex h-28 w-28 items-center justify-center overflow-hidden rounded-full bg-white/18 shadow-[0_18px_40px_rgba(15,23,42,0.22)]">
                {userProfile.profilePicture ? (
                  <img
                    src={userProfile.profilePicture}
                    alt="Profile"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-white/12">
                    <User className="w-12 h-12 text-white" />
                  </div>
                )}
              </div>
              <button
                onClick={handleProfilePictureClick}
                className="absolute bottom-1 right-1 rounded-full bg-white px-2.5 py-2 text-[#3A69C9] shadow-md transition-colors hover:bg-[#F6FAFF]"
              >
                <Camera className="w-4 h-4" />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleProfilePictureChange}
                className="hidden"
              />
            </div>
            <h2 className="mb-1 text-[30px] leading-tight text-white">{userProfile.name}</h2>
            <p className="mb-6 text-sm text-white/85">
              {typeof profileHeadline === 'string' && profileHeadline.length > 32
                ? `${profileHeadline.slice(0, 32)}...`
                : profileHeadline}
            </p>

            <div className="grid w-full grid-cols-3 border-t border-white/20 pt-4">
              <div className="text-center">
                <div className="text-xs font-medium uppercase tracking-[0.14em] text-white/75">{t.skills}</div>
                <div className="mt-2 text-2xl text-white">{userProfile.skills?.length || 0}</div>
              </div>
              <div className="text-center">
                <div className="text-xs font-medium uppercase tracking-[0.14em] text-white/75">Courses Completed</div>
                <div className="mt-2 text-2xl text-white">{userProfile.completedCourses}</div>
              </div>
              <div className="text-center">
                <div className="text-xs font-medium uppercase tracking-[0.14em] text-white/75">{t.applied}</div>
                <div className="mt-2 text-2xl text-white">{applications.length}</div>
              </div>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-4">
          <button
            onClick={handleGeneratePDF}
            className="bg-white text-green-600 py-3 px-4 rounded-xl shadow-md hover:shadow-lg transition-all transform hover:scale-105 active:scale-95 flex items-center justify-center gap-2 border-2 border-green-500"
          >
            <Download className="w-5 h-5" />
            <span>{t.downloadCV}</span>
          </button>
          <button
            onClick={handleShare}
            className="bg-white text-purple-600 py-3 px-4 rounded-xl shadow-md hover:shadow-lg transition-all transform hover:scale-105 active:scale-95 flex items-center justify-center gap-2 border-2 border-purple-500"
          >
            <Share2 className="w-5 h-5" />
            <span>{t.shareProfile}</span>
          </button>
        </div>

        {/* Achievements */}
        <div>
          <div className="mb-3 flex items-center justify-between px-1">
            <h2 className="text-lg font-medium text-[#173B57]">Achievements</h2>
            <Info className="w-4 h-4 text-gray-400" />
          </div>
          <div className="bg-white rounded-xl shadow-md p-6 hover:shadow-lg transition-shadow">
          <p className="text-sm text-gray-600 mb-5">
            Achievement progress is synced with your profile activity and stored with your account.
          </p>

          <div className="space-y-5">
            {achievements.map((achievement) => {
              const style = achievementStyles[achievement.color];
              const progress = achievement.target > 0
                ? Math.min(100, (achievement.current / achievement.target) * 100)
                : 0;

              return (
                <div key={achievement.id} className="flex items-start gap-4">
                  <div className={`flex h-12 w-12 items-center justify-center rounded-2xl ${style.medal}`}>
                    <Award className="w-6 h-6" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="mb-2 flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-sm text-gray-900">{achievement.title}</h3>
                        <p className="text-xs text-gray-500">{achievement.description}</p>
                      </div>
                      <span className="text-sm font-semibold text-gray-700">
                        {achievement.current}/{achievement.target}
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-gray-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${style.bar}`}
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        </div>

        {/* My Applications */}
        <div>
          <div className="mb-3 flex items-center justify-between px-1">
            <h2 className="flex items-center gap-2 text-lg font-medium text-[#173B57]">
              <FileText className="w-5 h-5 text-blue-600" />
              {t.myApplications}
            </h2>
            <div className="flex items-center gap-1 text-xs text-blue-600 bg-blue-50 px-2 py-1 rounded-full">
              <Briefcase className="w-3 h-3" />
              <span>{applications.length} {applications.length === 1 ? 'application' : 'applications'}</span>
            </div>
          </div>
          <div className="rounded-2xl border border-[#D8E6F2] bg-white p-3 shadow-sm sm:p-4">
          {applications.length > 0 ? (
            <div className="space-y-3">
              {applications.map((app) => {
                const status = normalizeApplicationStatus(app.status);
                const timeline = getApplicationTimeline(status);
                const activeIndex = getActiveTimelineIndex(status, timeline);
                const appliedAt = app.appliedDate || app.appliedAt || app.createdAt;
                const statusMeta = getCompactStatusMeta(status);

                return (
                  <div
                    key={app.id}
                    className="overflow-hidden rounded-[22px] border border-[#D8E6F2] bg-[#FBFDFF] shadow-sm"
                  >
                    <div className="p-4 sm:p-5">
                      <div className="mb-4">
                        <div className="flex items-start gap-3">
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#EEF4FF] text-blue-600">
                            <Briefcase className="h-5 w-5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <h4 className="whitespace-normal break-words text-[17px] font-semibold leading-snug text-[#173B57]">
                              {app.jobTitle || 'Untitled opportunity'}
                            </h4>
                            <p className="mt-1 text-sm font-medium text-slate-600">
                              {app.company || 'Company not listed'}
                            </p>

                            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-none ${statusMeta.className}`}>
                                <span className="h-1.5 w-1.5 rounded-full bg-current" />
                                {statusMeta.label}
                              </span>
                              {app.location && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 ring-1 ring-[#E2ECF5]">
                                <MapPin className="h-3.5 w-3.5" />
                                  {app.location}
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 ring-1 ring-[#E2ECF5]">
                                <Calendar className="h-3.5 w-3.5" />
                                {t.appliedOn} {formatDate(appliedAt)}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className={`rounded-2xl border p-3 sm:p-4 ${
                        status === 'accepted'
                          ? 'border-emerald-200 bg-[linear-gradient(135deg,#ECFDF5_0%,#F7FEE7_100%)] shadow-sm'
                          : status === 'rejected'
                          ? 'border-rose-200 bg-rose-50'
                          : 'border-[#E2ECF5] bg-white'
                      }`}>
                        <div className="mb-3 flex items-center justify-between">
                          <span className={`text-xs font-semibold uppercase tracking-[0.18em] ${
                            status === 'accepted' ? 'text-emerald-700' : status === 'rejected' ? 'text-rose-700' : 'text-slate-500'
                          }`}>Progress</span>
                          {app.updatedAt && (
                            <span className="text-xs text-slate-500">Updated {formatDate(app.updatedAt)}</span>
                          )}
                        </div>
                        <div className="flex items-start justify-between gap-1">
                          {timeline.map((step, index) => {
                            const isComplete = index <= activeIndex;
                            return (
                              <div key={step.key} className="flex min-w-0 flex-1 flex-col items-center gap-2">
                                <div className="flex w-full items-center">
                                  {index > 0 && (
                                    <div className={`h-0.5 flex-1 ${index <= activeIndex ? (status === 'accepted' ? 'bg-emerald-500' : status === 'rejected' ? 'bg-rose-400' : 'bg-blue-500') : 'bg-slate-200'}`} />
                                  )}
                                  <div
                                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${
                                      isComplete
                                        ? status === 'rejected' && step.key === 'rejected'
                                          ? 'border-rose-500 bg-rose-500 text-white'
                                          : status === 'accepted'
                                          ? 'border-emerald-500 bg-emerald-500 text-white shadow-sm shadow-emerald-200'
                                          : 'border-blue-500 bg-blue-500 text-white'
                                        : 'border-slate-200 bg-white text-slate-400'
                                    }`}
                                  >
                                    {isComplete ? <Check className="h-3.5 w-3.5" /> : <span className="h-2 w-2 rounded-full bg-current" />}
                                  </div>
                                  {index < timeline.length - 1 && (
                                    <div className={`h-0.5 flex-1 ${index < activeIndex ? (status === 'accepted' ? 'bg-emerald-500' : status === 'rejected' ? 'bg-rose-400' : 'bg-blue-500') : 'bg-slate-200'}`} />
                                  )}
                                </div>
                                <span className={`text-center text-[11px] leading-tight ${isComplete ? 'font-medium text-slate-700' : 'text-slate-400'}`}>
                                  {step.label}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {status === 'accepted' && (
                        <div className="mt-3 overflow-hidden rounded-2xl border border-emerald-200 bg-[linear-gradient(135deg,#ECFDF5_0%,#F7FEE7_48%,#FFF7ED_100%)] p-4 text-emerald-950 shadow-sm">
                          <div className="flex items-start gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-500 text-white shadow-md shadow-emerald-200">
                              <Award className="h-5 w-5" />
                            </div>
                            <div>
                              <p className="font-semibold text-emerald-900">Congratulations, you were selected!</p>
                              <p className="mt-1 text-sm leading-6 text-emerald-800">
                                This is the final positive outcome for this application. Review any employer message for offer, onboarding, or next-step details.
                              </p>
                            </div>
                          </div>
                        </div>
                      )}

                      {status === 'rejected' && (
                        <div className="mt-3 rounded-2xl border border-rose-200 bg-white p-4 text-rose-950 shadow-sm">
                          <p className="font-semibold text-rose-800">This application was not selected</p>
                          <p className="mt-1 text-sm leading-6 text-slate-600">
                            Keep going. Your profile can still match other roles, and every application helps you sharpen your next opportunity.
                          </p>
                        </div>
                      )}

                      {app.interviewNote && (
                        <div className="mt-3 rounded-2xl border border-teal-100 bg-[linear-gradient(135deg,#ECFDF5_0%,#EAF9FF_100%)] p-3 text-sm text-teal-950 shadow-sm">
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <p className="font-semibold text-[#173B57]">Interview Scheduling</p>
                            <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-teal-700 ring-1 ring-teal-100">
                              {app.interviewAgreementStatus === 'accepted'
                                ? 'Confirmed'
                                : app.interviewAgreementStatus === 'rejected'
                                ? 'Declined'
                                : app.interviewAgreementStatus === 'change_requested'
                                ? 'Awaiting employer'
                                : 'Action needed'}
                            </span>
                          </div>
                          <p className="mt-1">{app.interviewNote}</p>
                          {app.interviewReason && (
                            <p className="mt-2"><span className="font-medium">Why you were invited:</span> {app.interviewReason}</p>
                          )}
                          <div className="mt-3 grid gap-2 rounded-xl bg-white/70 p-3 text-teal-950">
                            {app.interviewProposedAt && (
                              <div><span className="font-medium">Proposed time:</span> {formatDate(app.interviewProposedAt)} at {new Date(app.interviewProposedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                            )}
                            {app.interviewMode && (
                              <div><span className="font-medium">Format:</span> {app.interviewMode.replace(/_/g, ' ')}</div>
                            )}
                            {app.interviewLocation && (
                              <div><span className="font-medium">Location/link:</span> {app.interviewLocation}</div>
                            )}
                            <div>
                              <span className="font-medium">Your response:</span>{' '}
                              {app.interviewAgreementStatus === 'accepted'
                                ? 'Accepted'
                                : app.interviewAgreementStatus === 'rejected'
                                ? 'Declined'
                                : app.interviewAgreementStatus === 'change_requested'
                                ? 'Change requested'
                                : 'Pending'}
                            </div>
                          </div>
                          {(!app.interviewAgreementStatus || app.interviewAgreementStatus === 'pending') && (
                            <div className="mt-3 grid gap-2 sm:grid-cols-3">
                              <button
                                type="button"
                                onClick={() => updateInterviewAgreement(app.id, 'accepted')}
                                className="rounded-xl bg-teal-600 px-3 py-2 text-sm font-medium text-white hover:bg-teal-700"
                              >
                                Accept proposed time
                              </button>
                              <button
                                type="button"
                                onClick={() => updateInterviewAgreement(app.id, 'rejected')}
                                className="rounded-xl border border-red-200 bg-white px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
                              >
                                Reject proposal
                              </button>
                              <button
                                type="button"
                                onClick={() => openRescheduleDialog(app)}
                                className="rounded-xl border border-teal-200 bg-white px-3 py-2 text-sm font-medium text-teal-700 hover:bg-teal-50"
                              >
                                Request another time
                              </button>
                            </div>
                          )}
                          {app.interviewAgreementStatus === 'change_requested' && (
                            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900">
                              <p className="font-medium">Awaiting employer response</p>
                              {app.interviewRequestedAt && (
                                <p className="mt-1">Requested time: {new Date(app.interviewRequestedAt).toLocaleString()}</p>
                              )}
                              {app.interviewRequestedMode && (
                                <p className="mt-1">Preferred format: {app.interviewRequestedMode.replace(/_/g, ' ')}</p>
                              )}
                              {app.interviewRequestedLocation && (
                                <p className="mt-1">Your details: {app.interviewRequestedLocation}</p>
                              )}
                              {app.interviewChangeMessage && (
                                <p className="mt-1">Reason: {app.interviewChangeMessage}</p>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {app.introduction && (
                        <div className="mt-3 rounded-2xl border border-slate-200 bg-white p-3">
                          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">Your introduction</p>
                          <p className="mt-2 text-sm leading-6 text-slate-600">&ldquo;{app.introduction}&rdquo;</p>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-8 text-gray-500">
              <Briefcase className="w-12 h-12 mx-auto mb-2 text-gray-400" />
              <p>{t.noApplications}</p>
              <p className="text-sm">{t.startApplying}</p>
            </div>
          )}
        </div>
        </div>

        {/* Contact Information */}
        <div>
          <div className="mb-3 flex items-center justify-between px-1">
            <h2 className="text-lg font-medium text-[#173B57]">{t.contactInfo}</h2>
            <button
              onClick={() => {
                setContactData({
                  email: userProfile.email || '',
                  phone: userProfile.phone || '',
                  location: userProfile.location || '',
                });
                setEditingContact(true);
              }}
              className="text-blue-600 hover:text-blue-700 flex items-center gap-1 bg-blue-50 hover:bg-blue-100 px-3 py-1 rounded-lg transition-all"
            >
              <Edit className="w-4 h-4" />
              <span className="text-sm">{t.edit}</span>
            </button>
          </div>
          <div className="bg-white rounded-xl shadow-md p-6 hover:shadow-lg transition-shadow">
          <div className="space-y-3">
            <div className="flex items-center gap-3 text-gray-600">
              <Mail className="w-5 h-5 text-blue-500" />
              <span>{userProfile.email || 'No email provided'}</span>
            </div>
            <div className="flex items-center gap-3 text-gray-600">
              <Phone className="w-5 h-5 text-green-500" />
              <span>{userProfile.phone || 'No phone provided'}</span>
            </div>
            <div className="flex items-center gap-3 text-gray-600">
              <MapPin className="w-5 h-5 text-red-500" />
              <span>{userProfile.location || 'No location provided'}</span>
            </div>
            <div className="flex items-center gap-3 text-gray-600">
              <Globe className="w-5 h-5 text-purple-500" />
              <span>{userProfile.language?.toUpperCase() || 'EN'}</span>
            </div>
          </div>
        </div>
        </div>

        {/* Skills */}
        <div>
          <div className="mb-3 flex items-center justify-between px-1">
            <h2 className="text-lg font-medium text-[#173B57]">{t.skills}</h2>
            <button
              onClick={() => {
                setSkillsData(userProfile.skills || []);
                setEditingSkills(true);
              }}
              className="text-blue-600 hover:text-blue-700 flex items-center gap-1 bg-blue-50 hover:bg-blue-100 px-3 py-1 rounded-lg transition-all"
            >
              <Edit className="w-4 h-4" />
              <span className="text-sm">{t.edit}</span>
            </button>
          </div>
          <div className="bg-white rounded-xl shadow-md p-6 hover:shadow-lg transition-shadow">
          <div className="flex flex-wrap gap-3">
            {(userProfile.skills || []).map((skill, index) => (
              <div
                key={index}
                className={`flex items-center gap-2 rounded-full border px-4 py-2 text-sm shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md ${skillTagStyles[index % skillTagStyles.length].chip}`}
              >
                <span
                  className={`h-2.5 w-2.5 rounded-full ${skillTagStyles[index % skillTagStyles.length].dot}`}
                />
                <span>{skill}</span>
              </div>
            ))}
            {(!userProfile.skills || userProfile.skills.length === 0) && (
              <p className="text-gray-500">No skills added yet</p>
            )}
          </div>
        </div>
        </div>

        {/* Experience */}
        <div>
          <div className="mb-3 flex items-center justify-between px-1">
            <h2 className="flex items-center gap-2 text-lg font-medium text-[#173B57]">
              <Briefcase className="w-5 h-5 text-blue-600" />
              {t.experience}
            </h2>
            <button
              onClick={() => {
                setExperienceData(userProfile.experience || []);
                setEditingExperience(true);
              }}
              className="text-blue-600 hover:text-blue-700 flex items-center gap-1 bg-blue-50 hover:bg-blue-100 px-3 py-1 rounded-lg transition-all"
            >
              <Edit className="w-4 h-4" />
              <span className="text-sm">{t.edit}</span>
            </button>
          </div>
          <div className="bg-white rounded-xl shadow-md p-6 hover:shadow-lg transition-shadow">
          <div className="space-y-4">
            {(userProfile.experience || []).map((exp, index) => (
              <div key={index} className="border-l-4 border-blue-500 pl-4 py-2 hover:bg-blue-50 rounded-r-lg transition-colors">
                <h3 className="text-gray-900">{exp.position}</h3>
                <p className="text-sm text-gray-600">{exp.company} - {exp.location}</p>
                <p className="text-sm text-gray-500">{exp.startDate} - {exp.endDate}</p>
                {exp.description && <p className="text-sm text-gray-600 mt-2">{exp.description}</p>}
              </div>
            ))}
            {(!userProfile.experience || userProfile.experience.length === 0) && (
              <p className="text-gray-500">No work experience added yet</p>
            )}
          </div>
        </div>
        </div>

        {/* Education */}
        <div>
          <div className="mb-3 flex items-center justify-between px-1">
            <h2 className="flex items-center gap-2 text-lg font-medium text-[#173B57]">
              <GraduationCap className="w-5 h-5 text-purple-600" />
              {t.education}
            </h2>
            <button
              onClick={() => {
                setEducationData(userProfile.education || []);
                setEditingEducation(true);
              }}
              className="text-blue-600 hover:text-blue-700 flex items-center gap-1 bg-blue-50 hover:bg-blue-100 px-3 py-1 rounded-lg transition-all"
            >
              <Edit className="w-4 h-4" />
              <span className="text-sm">{t.edit}</span>
            </button>
          </div>
          <div className="bg-white rounded-xl shadow-md p-6 hover:shadow-lg transition-shadow">
          <div className="space-y-4">
            {(userProfile.education || []).map((edu, index) => (
              <div key={index} className="border-l-4 border-purple-500 pl-4 py-2 hover:bg-purple-50 rounded-r-lg transition-colors">
                <h3 className="text-gray-900">{edu.degree} in {edu.field}</h3>
                <p className="text-sm text-gray-600">{edu.school}</p>
                <p className="text-sm text-gray-500">{edu.startYear} - {edu.endYear}</p>
              </div>
            ))}
            {(!userProfile.education || userProfile.education.length === 0) && (
              <p className="text-gray-500">No education added yet</p>
            )}
          </div>
        </div>
        </div>

        {/* Certificates */}
        <div>
          <div className="mb-3 px-1">
            <h2 className="text-lg font-medium text-[#173B57]">Certificates & Achievements</h2>
          </div>
          <div className="bg-white rounded-xl shadow-md p-6 hover:shadow-lg transition-shadow">
          {earnedCertificates.length > 0 ? (
            <div className="space-y-3">
              {earnedCertificates.map((certificate) => (
                <div
                  key={certificate.id}
                  className="flex items-center gap-4 rounded-lg bg-gradient-to-r from-blue-50 via-purple-50 to-transparent p-4 transition-all hover:shadow-md"
                >
                  <div className="w-12 h-12 bg-gradient-to-br from-blue-600 to-purple-600 rounded-full flex items-center justify-center text-white shadow-md">
                    <Award className="w-6 h-6" />
                  </div>
                  <div className="flex-1">
                    <h4 className="text-gray-900">{certificate.certificateName}</h4>
                    <p className="text-sm text-gray-600">{certificate.courseTitle}</p>
                    <p className="text-xs text-gray-500">Issued by {certificate.issuer}</p>
                  </div>
                  <button
                    onClick={() => setSelectedCertificate(certificate)}
                    className="text-blue-600 hover:text-blue-700 hover:underline text-sm bg-blue-50 hover:bg-blue-100 px-3 py-1 rounded-lg transition-all"
                  >
                    View
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-8 text-gray-500">
              <Award className="w-12 h-12 mx-auto mb-2 text-gray-400" />
              <p>No certificates earned yet</p>
              <p className="text-sm">Complete courses to earn certificates</p>
            </div>
          )}
        </div>
        </div>

        {/* Logout Button */}
        {onLogout && (
          <button
            onClick={() => setLogoutConfirmOpen(true)}
            className="group flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-white px-4 py-3 text-rose-700 shadow-sm transition-all hover:-translate-y-0.5 hover:bg-rose-50 hover:shadow-md active:translate-y-0"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-100 text-rose-600 transition-colors group-hover:bg-rose-600 group-hover:text-white">
              <LogOut className="h-4 w-4" />
            </span>
            <span className="font-medium">{t.logout}</span>
          </button>
        )}
      </div>

      <Dialog open={logoutConfirmOpen} onOpenChange={setLogoutConfirmOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Log Out</DialogTitle>
            <DialogDescription>
              Are you sure you want to log out of your account?
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-3 pt-2">
            <Button
              variant="outline"
              onClick={() => setLogoutConfirmOpen(false)}
              className="flex-1 rounded-xl"
            >
              Cancel
            </Button>
            <Button
              onClick={() => {
                setLogoutConfirmOpen(false);
                onLogout?.();
              }}
              className="flex-1 rounded-xl bg-gradient-to-r from-red-500 to-red-600 text-white hover:from-red-600 hover:to-red-700"
            >
              Confirm Logout
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Contact Modal */}
      <Dialog open={editingContact} onOpenChange={setEditingContact}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Contact Information</DialogTitle>
            <DialogDescription>
              Update your email, phone number, and location
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <label className="block text-sm mb-2">Email</label>
              <Input
                type="email"
                value={contactData.email}
                onChange={(e) => setContactData({ ...contactData, email: e.target.value })}
                placeholder="your.email@example.com"
              />
            </div>
            <div>
              <label className="block text-sm mb-2">Phone</label>
              <Input
                type="tel"
                value={contactData.phone}
                onChange={(e) => setContactData({ ...contactData, phone: e.target.value })}
                placeholder="+49 123 456 7890"
              />
            </div>
            <div>
              <label className="block text-sm mb-2">Location</label>
              <Input
                value={contactData.location}
                onChange={(e) => setContactData({ ...contactData, location: e.target.value })}
                placeholder="Berlin, Germany"
              />
            </div>
          </div>
          <div className="flex gap-2">
            <Button onClick={() => setEditingContact(false)} variant="outline" className="flex-1">
              Cancel
            </Button>
            <Button onClick={handleSaveContact} className="flex-1 bg-blue-600 hover:bg-blue-700">
              Save Changes
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(rescheduleApplication)} onOpenChange={(open) => !open && setRescheduleApplication(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Request Interview Changes</DialogTitle>
            <DialogDescription>
              Suggest a better time and explain why the current proposal does not work.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="rounded-xl border border-[#D8E6F2] bg-[#F7FBFE] p-3 text-sm text-slate-600">
              <p className="font-medium text-slate-800">{rescheduleApplication?.jobTitle}</p>
              {rescheduleApplication?.interviewProposedAt && (
                <p className="mt-1">Current proposal: {new Date(rescheduleApplication.interviewProposedAt).toLocaleString()}</p>
              )}
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Suggested date and time</label>
              <Input
                type="datetime-local"
                value={rescheduleDateTime}
                onChange={(event) => setRescheduleDateTime(event.target.value)}
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Preferred interview format</label>
              <select
                value={rescheduleMode}
                onChange={(event) => setRescheduleMode(event.target.value as 'video' | 'phone' | 'in_person')}
                className="flex h-10 w-full rounded-md border border-input bg-input-background px-3 py-2 text-sm outline-none focus:border-ring focus:ring-ring/50 focus:ring-[3px]"
              >
                <option value="video">Video call</option>
                <option value="phone">Call</option>
                <option value="in_person">Face to face</option>
              </select>
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">
                {rescheduleMode === 'in_person' ? 'Suggested location / address' : 'Platform, number, or link'}
              </label>
              <Input
                value={rescheduleLocation}
                onChange={(event) => setRescheduleLocation(event.target.value)}
                placeholder={
                  rescheduleMode === 'video'
                    ? 'Google Meet, Teams, Zoom, WhatsApp video link...'
                    : rescheduleMode === 'phone'
                    ? 'WhatsApp number, Teams call link, phone number...'
                    : 'Preferred address, campus, office, or map link...'
                }
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Reason or message</label>
              <Textarea
                rows={4}
                value={rescheduleMessage}
                onChange={(event) => setRescheduleMessage(event.target.value)}
                placeholder="Example: I have a class at that time. I am available later the same day."
              />
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setRescheduleApplication(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                onClick={submitRescheduleRequest}
                disabled={!rescheduleDateTime || !rescheduleMessage.trim()}
                className="bg-teal-600 hover:bg-teal-700"
              >
                Submit Request
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Skills Modal */}
      <Dialog open={editingSkills} onOpenChange={setEditingSkills}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Skills</DialogTitle>
            <DialogDescription>
              Add or remove skills from your profile
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="flex gap-2">
              <Input
                value={newSkill}
                onChange={(e) => setNewSkill(e.target.value)}
                placeholder="Add a skill"
                onKeyPress={(e) => e.key === 'Enter' && handleAddSkill()}
              />
              <Button onClick={handleAddSkill} className="bg-green-600 hover:bg-green-700">
                <Plus className="w-4 h-4" />
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {skillsData.map((skill, index) => (
                <div
                  key={index}
                  className="bg-blue-100 text-blue-800 px-3 py-1 rounded-full text-sm flex items-center gap-2"
                >
                  <span>{skill}</span>
                  <button
                    onClick={() => handleRemoveSkill(skill)}
                    className="text-red-600 hover:text-red-700"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
          <div className="flex gap-2">
            <Button onClick={() => setEditingSkills(false)} variant="outline" className="flex-1">
              Cancel
            </Button>
            <Button onClick={handleSaveSkills} className="flex-1 bg-blue-600 hover:bg-blue-700">
              Save Changes
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Education Modal */}
      <Dialog open={editingEducation} onOpenChange={setEditingEducation}>
        <DialogContent className="sm:max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Education</DialogTitle>
            <DialogDescription>
              Add or edit your educational background
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <Button onClick={handleAddEducation} className="w-full bg-purple-600 hover:bg-purple-700">
              <Plus className="w-4 h-4 mr-2" />
              Add Education
            </Button>
            {educationData.map((edu, index) => (
              <div key={edu.id} className="border rounded-lg p-4 space-y-3 relative">
                <button
                  onClick={() => handleRemoveEducation(index)}
                  className="absolute top-2 right-2 text-red-600 hover:text-red-700"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm mb-1">School/University</label>
                    <Input
                      value={edu.school}
                      onChange={(e) => handleUpdateEducation(index, 'school', e.target.value)}
                      placeholder="University Name"
                    />
                  </div>
                  <div>
                    <label className="block text-sm mb-1">Degree</label>
                    <Input
                      value={edu.degree}
                      onChange={(e) => handleUpdateEducation(index, 'degree', e.target.value)}
                      placeholder="Bachelor's, Master's, etc."
                    />
                  </div>
                  <div>
                    <label className="block text-sm mb-1">Field of Study</label>
                    <Input
                      value={edu.field}
                      onChange={(e) => handleUpdateEducation(index, 'field', e.target.value)}
                      placeholder="Computer Science, etc."
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-sm mb-1">Start Year</label>
                      <Input
                        value={edu.startYear}
                        onChange={(e) => handleUpdateEducation(index, 'startYear', e.target.value)}
                        placeholder="2018"
                      />
                    </div>
                    <div>
                      <label className="block text-sm mb-1">End Year</label>
                      <Input
                        value={edu.endYear}
                        onChange={(e) => handleUpdateEducation(index, 'endYear', e.target.value)}
                        placeholder="2022"
                      />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <Button onClick={() => setEditingEducation(false)} variant="outline" className="flex-1">
              Cancel
            </Button>
            <Button onClick={handleSaveEducation} className="flex-1 bg-purple-600 hover:bg-purple-700">
              Save Changes
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Experience Modal */}
      <Dialog open={editingExperience} onOpenChange={setEditingExperience}>
        <DialogContent className="sm:max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Work Experience</DialogTitle>
            <DialogDescription>
              Add or edit your professional work history
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <Button onClick={handleAddExperience} className="w-full bg-blue-600 hover:bg-blue-700">
              <Plus className="w-4 h-4 mr-2" />
              Add Experience
            </Button>
            {experienceData.map((exp, index) => (
              <div key={exp.id} className="border rounded-lg p-4 space-y-3 relative">
                <button
                  onClick={() => handleRemoveExperience(index)}
                  className="absolute top-2 right-2 text-red-600 hover:text-red-700"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm mb-1">Company</label>
                    <Input
                      value={exp.company}
                      onChange={(e) => handleUpdateExperience(index, 'company', e.target.value)}
                      placeholder="Company Name"
                    />
                  </div>
                  <div>
                    <label className="block text-sm mb-1">Position</label>
                    <Input
                      value={exp.position}
                      onChange={(e) => handleUpdateExperience(index, 'position', e.target.value)}
                      placeholder="Job Title"
                    />
                  </div>
                  <div>
                    <label className="block text-sm mb-1">Location</label>
                    <Input
                      value={exp.location}
                      onChange={(e) => handleUpdateExperience(index, 'location', e.target.value)}
                      placeholder="City, Country"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-sm mb-1">Start Date</label>
                      <Input
                        value={exp.startDate}
                        onChange={(e) => handleUpdateExperience(index, 'startDate', e.target.value)}
                        placeholder="Jan 2020"
                      />
                    </div>
                    <div>
                      <label className="block text-sm mb-1">End Date</label>
                      <Input
                        value={exp.endDate}
                        onChange={(e) => handleUpdateExperience(index, 'endDate', e.target.value)}
                        placeholder="Present"
                      />
                    </div>
                  </div>
                  <div className="col-span-2">
                    <label className="block text-sm mb-1">Description</label>
                    <Textarea
                      value={exp.description}
                      onChange={(e) => handleUpdateExperience(index, 'description', e.target.value)}
                      placeholder="Describe your responsibilities and achievements..."
                      rows={3}
                    />
                    <button
                      onClick={() => {
                        setCurrentExperienceIndex(index);
                        setShowAICVEnhancer(true);
                      }}
                      className="mt-2 flex items-center gap-2 text-sm text-purple-600 hover:text-purple-700 bg-purple-50 hover:bg-purple-100 px-3 py-2 rounded-lg transition-all"
                    >
                      <Wand2 className="w-4 h-4" />
                      <span>Enhance with AI</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <Button onClick={() => setEditingExperience(false)} variant="outline" className="flex-1">
              Cancel
            </Button>
            <Button onClick={handleSaveExperience} className="flex-1 bg-blue-600 hover:bg-blue-700">
              Save Changes
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(selectedCertificate)} onOpenChange={(open) => !open && setSelectedCertificate(null)}>
        <DialogContent className="sm:max-w-2xl overflow-hidden rounded-[30px] border border-[#D9E6F2] bg-[#FCFDFE] p-0 shadow-[0_28px_80px_rgba(15,23,42,0.18)]">
          <div className="border-b border-[#E3EDF6] bg-[linear-gradient(135deg,#F7FBFF_0%,#EEF6FF_52%,#FDFEFF_100%)] px-7 py-7">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-[0.28em] text-[#5D86B3]">Professional Certificate</p>
                <DialogTitle className="mt-3 text-left text-[28px] leading-tight text-[#163B63]">
                  {selectedCertificate?.certificateName || 'Certificate of Completion'}
                </DialogTitle>
                <DialogDescription className="mt-2 text-left text-base text-[#58708D]">
                  {selectedCertificate?.issuer || 'ProMatchAI Learning Center'}
                </DialogDescription>
              </div>
              <div className="flex h-16 w-16 items-center justify-center rounded-[20px] border border-[#D7E6F5] bg-white text-[#2E63C3] shadow-sm">
                <Award className="h-8 w-8" />
              </div>
            </div>
          </div>

          <div className="space-y-5 px-7 py-6">
            <div className="rounded-[24px] border border-[#E4ECF5] bg-white px-6 py-6 shadow-sm">
              <p className="text-center text-xs uppercase tracking-[0.26em] text-[#7290AF]">Awarded To</p>
              <p className="mt-3 text-center text-[30px] leading-tight text-[#193A5A]">{userProfile.name}</p>
              <div className="mx-auto mt-5 h-px w-24 bg-[#D9E7F4]" />
              <p className="mt-5 text-center text-sm leading-7 text-[#5D728B]">
                This certifies successful completion of
              </p>
              <p className="mt-2 text-center text-2xl leading-tight text-[#20476F]">
                {selectedCertificate?.courseTitle || 'Course Title'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-[20px] border border-[#E4ECF5] bg-[#F9FBFD] p-4">
                <p className="text-[11px] uppercase tracking-[0.22em] text-[#7290AF]">Issued By</p>
                <p className="mt-2 text-sm leading-6 text-[#24496E]">
                  {selectedCertificate?.issuer || 'ProMatchAI Learning Center'}
                </p>
              </div>
              <div className="rounded-[20px] border border-[#E4ECF5] bg-[#F9FBFD] p-4">
                <p className="text-[11px] uppercase tracking-[0.22em] text-[#7290AF]">Completed On</p>
                <p className="mt-2 text-sm leading-6 text-[#24496E]">
                  {selectedCertificate?.completedAt ? formatDate(selectedCertificate.completedAt) : 'Recently completed'}
                </p>
              </div>
            </div>

            <div className="rounded-[20px] border border-dashed border-[#C9DAEC] bg-[#F8FBFF] px-5 py-4">
              <p className="text-[11px] uppercase tracking-[0.22em] text-[#7290AF]">Certificate Note</p>
              <p className="mt-2 text-sm leading-7 text-[#55708D]">
                This achievement verifies that the learner has completed the required course materials and earned the
                certificate shown above.
              </p>
            </div>

            <div className="flex justify-end">
              <Button
                onClick={() => setSelectedCertificate(null)}
                className="rounded-full bg-[#2E63C3] px-5 text-white hover:bg-[#2454AA]"
              >
                Close
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* AI CV Enhancer */}
      <AICVEnhancer
        open={showAICVEnhancer}
        onClose={() => {
          setShowAICVEnhancer(false);
          setCurrentExperienceIndex(null);
        }}
        onApply={(education, experience) => {
          // Add the generated education and experience to the profile
          const updatedProfile = {
            ...userProfile,
            education: [...(userProfile.education || []), ...education],
            experience: [...(userProfile.experience || []), ...experience]
          };
          
          onUpdateProfile(updatedProfile);
          updateBackend(updatedProfile);
          updateLocalStorage(updatedProfile);
          
          // Show success message
          alert(`Successfully added ${education.length} education ${education.length === 1 ? 'entry' : 'entries'} and ${experience.length} experience ${experience.length === 1 ? 'entry' : 'entries'} to your profile!`);
        }}
      />

      {/* AI Ethics Info */}
      <AIEthicsInfo />
    </div>
  );
}
