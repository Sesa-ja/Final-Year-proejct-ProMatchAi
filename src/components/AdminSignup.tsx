import { useState } from 'react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { toast } from './ui/toast';
import { ArrowLeft, Building2, Eye, EyeOff, Mail, Lock, User, Globe, MapPin, Phone, Upload, Briefcase, Check } from 'lucide-react';

interface AdminSignupProps {
  onSignup: (
    email: string,
    password: string,
    name: string,
    organizationName: string,
    organizationProfile?: OrganizationSignupProfile,
  ) => void;
  onSocialAuth: (
    provider: 'google' | 'facebook' | 'twitter' | 'linkedin_oidc' | 'apple',
    organizationName: string,
    name?: string,
  ) => Promise<void> | void;
  onBackToLogin: () => void;
}

interface OrganizationSignupProfile {
  organizationLogo?: string;
  organizationBanner?: string;
  industry?: string;
  companySize?: string;
  foundedYear?: string;
  website?: string;
  phone?: string;
  location?: string;
  organizationDescription?: string;
  mission?: string;
  linkedinUrl?: string;
  opportunityTypes?: string[];
  workModes?: string[];
  hiringAreas?: string;
  preferredSkills?: string;
  companyCulture?: string;
}

const GoogleIcon = () => (
  <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
  </svg>
);

export default function AdminSignup({ onSignup, onSocialAuth, onBackToLogin }: AdminSignupProps) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [industry, setIndustry] = useState('');
  const [companySize, setCompanySize] = useState('');
  const [foundedYear, setFoundedYear] = useState('');
  const [website, setWebsite] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('');
  const [organizationDescription, setOrganizationDescription] = useState('');
  const [mission, setMission] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [opportunityTypes, setOpportunityTypes] = useState<string[]>(['Internships']);
  const [workModes, setWorkModes] = useState<string[]>(['Remote']);
  const [hiringAreas, setHiringAreas] = useState('');
  const [preferredSkills, setPreferredSkills] = useState('');
  const [companyCulture, setCompanyCulture] = useState('');
  const [organizationLogo, setOrganizationLogo] = useState('');
  const [organizationBanner, setOrganizationBanner] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [socialLoading, setSocialLoading] = useState<string | null>(null);
  const steps = ['Organization', 'Trust', 'Hiring', 'Account'];
  const progress = Math.round(((step + 1) / steps.length) * 100);

  const profilePayload: OrganizationSignupProfile = {
    organizationLogo,
    organizationBanner,
    industry,
    companySize,
    foundedYear,
    website,
    phone,
    location,
    organizationDescription,
    mission,
    linkedinUrl,
    opportunityTypes,
    workModes,
    hiringAreas,
    preferredSkills,
    companyCulture,
  };

  const toggleItem = (value: string, items: string[], setter: (next: string[]) => void) => {
    setter(items.includes(value) ? items.filter((item) => item !== value) : [...items, value]);
  };

  const handleImageUpload = (
    event: React.ChangeEvent<HTMLInputElement>,
    setter: (value: string) => void,
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => setter(reader.result as string);
    reader.readAsDataURL(file);
  };

  const validateCurrentStep = () => {
    setError('');
    if (step === 0 && !organizationName.trim()) {
      setError('Please enter your organization name.');
      return false;
    }
    if (step === 3) {
      if (!name.trim() || !email.trim()) {
        setError('Please enter owner name and email.');
        return false;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match');
        return false;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters');
        return false;
      }
    }
    return true;
  };

  const goNext = () => {
    if (!validateCurrentStep()) return;
    toast.success(`${steps[step]} step saved. Continue to ${steps[Math.min(step + 1, steps.length - 1)]}.`, 'Progress Saved');
    setStep((value) => Math.min(value + 1, steps.length - 1));
  };

  const saveDraft = () => {
    localStorage.setItem('promatchai_employer_signup_draft', JSON.stringify({
      name,
      email,
      organizationName,
      ...profilePayload,
    }));
    setError('');
    toast.success('Organization onboarding draft saved on this device.', 'Draft Saved');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!validateCurrentStep()) return;

    setLoading(true);
    try {
      await onSignup(email, password, name, organizationName, profilePayload);
    } finally {
      setLoading(false);
    }
  };

  const handleSocialAuth = async (provider: 'google' | 'facebook' | 'twitter' | 'linkedin_oidc' | 'apple') => {
    setError('');
    if (!organizationName.trim()) {
      setError('Please enter your organization name before continuing with social sign up.');
      return;
    }

    setSocialLoading(provider);
    try {
      await onSocialAuth(provider, organizationName.trim(), name.trim() || undefined);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not start social sign up.');
      setSocialLoading(null);
    }
  };

  return (
    <div className="min-h-screen bg-[linear-gradient(180deg,#ffffff_0%,#f4f8ff_52%,#eef6ff_100%)] flex flex-col">
      <div className="p-4">
        <button
          onClick={onBackToLogin}
          className="inline-flex items-center gap-2 rounded-full border border-blue-100 bg-white/85 px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:border-blue-200 hover:text-blue-700"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[linear-gradient(135deg,#60a5fa_0%,#8b5cf6_100%)] text-white">
            <ArrowLeft className="h-4 w-4" />
          </span>
          <span>Back</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto grid w-full max-w-6xl gap-6 px-6 py-8 pb-20 lg:grid-cols-[1fr_360px]">
          <div className="w-full max-w-2xl justify-self-center">
          <div className="mb-8 text-center">
            <div className="relative mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-[28px] bg-[linear-gradient(135deg,#3b82f6_0%,#7c3aed_100%)] shadow-[0_18px_40px_rgba(59,130,246,0.22)]">
              <Building2 className="h-9 w-9 text-white" />
              <div className="absolute -bottom-1 -right-1 h-6 w-6 rounded-full border-4 border-white bg-emerald-400" />
            </div>
            <h1 className="mt-4 text-[2rem] font-semibold tracking-tight text-slate-700">Create your account</h1>
            <p className="mt-2 text-sm text-slate-500">Set up a trusted organization profile to post opportunities</p>
          </div>

          <div className="mb-6 rounded-[24px] border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between text-sm">
              <span className="font-medium text-slate-700">Organization onboarding</span>
              <span className="text-slate-500">{progress}%</span>
            </div>
            <div className="h-2 rounded-full bg-slate-100">
              <div
                className="h-2 rounded-full bg-[linear-gradient(135deg,#ef5b2f_0%,#db2777_100%)] transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="mt-4 grid grid-cols-4 gap-2">
              {steps.map((item, index) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => index <= step && setStep(index)}
                  className={`rounded-2xl px-2 py-2 text-xs transition ${
                    index === step
                      ? 'bg-violet-100 text-violet-700'
                      : index < step
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-slate-50 text-slate-400'
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-3">
                <p className="text-sm text-red-600">{error}</p>
              </div>
            )}

            {step === 0 && (
              <div className="space-y-4 rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm">
                <div>
                  <h2 className="text-lg font-semibold text-slate-800">Basic organization information</h2>
                  <p className="mt-1 text-sm text-slate-500">This becomes the first public trust signal applicants see.</p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="mb-2 block text-sm font-medium text-slate-700">Organization Name</label>
                    <div className="relative">
                      <Building2 className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                      <Input type="text" value={organizationName} onChange={(e) => setOrganizationName(e.target.value)} placeholder="Your organization name" className="h-12 rounded-2xl border-slate-200 bg-slate-50/80 pl-10 shadow-none focus-visible:ring-blue-200" required />
                    </div>
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">Industry / Category</label>
                    <Input value={industry} onChange={(e) => setIndustry(e.target.value)} placeholder="Technology, Education, Health..." className="h-12 rounded-2xl border-slate-200 bg-slate-50/80 shadow-none" />
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">Company Size</label>
                    <Input value={companySize} onChange={(e) => setCompanySize(e.target.value)} placeholder="1-10, 11-50, 51-200..." className="h-12 rounded-2xl border-slate-200 bg-slate-50/80 shadow-none" />
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">Founded Year</label>
                    <Input value={foundedYear} onChange={(e) => setFoundedYear(e.target.value)} placeholder="2020" className="h-12 rounded-2xl border-slate-200 bg-slate-50/80 shadow-none" />
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">Website URL</label>
                    <div className="relative">
                      <Globe className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                      <Input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://company.com" className="h-12 rounded-2xl border-slate-200 bg-slate-50/80 pl-10 shadow-none" />
                    </div>
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">Phone Number</label>
                    <div className="relative">
                      <Phone className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                      <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+49..." className="h-12 rounded-2xl border-slate-200 bg-slate-50/80 pl-10 shadow-none" />
                    </div>
                  </div>
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-slate-50/80 p-4 text-sm text-slate-600 transition hover:bg-white">
                    <Upload className="h-4 w-4" />
                    {organizationLogo ? 'Logo uploaded' : 'Upload logo'}
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload(e, setOrganizationLogo)} />
                  </label>
                </div>
              </div>
            )}

            {step === 1 && (
              <div className="space-y-4 rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm">
                <div>
                  <h2 className="text-lg font-semibold text-slate-800">Company identity and trust</h2>
                  <p className="mt-1 text-sm text-slate-500">Explain who you are and why applicants should trust your opportunities.</p>
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">Company Description / About Us</label>
                  <textarea value={organizationDescription} onChange={(e) => setOrganizationDescription(e.target.value)} rows={4} placeholder="Tell applicants what your organization does..." className="w-full rounded-2xl border border-slate-200 bg-slate-50/80 p-3 text-sm outline-none focus:ring-2 focus:ring-blue-200" />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">Mission & Vision</label>
                  <textarea value={mission} onChange={(e) => setMission(e.target.value)} rows={3} placeholder="What impact are you creating?" className="w-full rounded-2xl border border-slate-200 bg-slate-50/80 p-3 text-sm outline-none focus:ring-2 focus:ring-blue-200" />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">Office Address / Location</label>
                    <div className="relative">
                      <MapPin className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                      <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Berlin, Germany" className="h-12 rounded-2xl border-slate-200 bg-slate-50/80 pl-10 shadow-none" />
                    </div>
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">LinkedIn / Social Link</label>
                    <Input value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} placeholder="https://linkedin.com/company/..." className="h-12 rounded-2xl border-slate-200 bg-slate-50/80 shadow-none" />
                  </div>
                  <label className="sm:col-span-2 flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-slate-50/80 p-4 text-sm text-slate-600 transition hover:bg-white">
                    <Upload className="h-4 w-4" />
                    {organizationBanner ? 'Banner uploaded' : 'Upload company banner / cover image'}
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload(e, setOrganizationBanner)} />
                  </label>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4 rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm">
                <div>
                  <h2 className="text-lg font-semibold text-slate-800">Hiring and opportunity details</h2>
                  <p className="mt-1 text-sm text-slate-500">Help the platform match candidates to your organization.</p>
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">Types of Opportunities Offered</label>
                  <div className="flex flex-wrap gap-2">
                    {['Internships', 'Full-time', 'Part-time', 'Apprenticeships', 'Volunteer'].map((item) => (
                      <button key={item} type="button" onClick={() => toggleItem(item, opportunityTypes, setOpportunityTypes)} className={`rounded-full border px-3 py-2 text-sm ${opportunityTypes.includes(item) ? 'border-violet-200 bg-violet-100 text-violet-700' : 'border-slate-200 bg-white text-slate-600'}`}>
                        {item}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">Work Options</label>
                  <div className="flex flex-wrap gap-2">
                    {['Remote', 'Hybrid', 'On-site', 'Flexible'].map((item) => (
                      <button key={item} type="button" onClick={() => toggleItem(item, workModes, setWorkModes)} className={`rounded-full border px-3 py-2 text-sm ${workModes.includes(item) ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-white text-slate-600'}`}>
                        {item}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">Areas of Hiring</label>
                    <Input value={hiringAreas} onChange={(e) => setHiringAreas(e.target.value)} placeholder="Engineering, Marketing, Support" className="h-12 rounded-2xl border-slate-200 bg-slate-50/80 shadow-none" />
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">Preferred Skills</label>
                    <Input value={preferredSkills} onChange={(e) => setPreferredSkills(e.target.value)} placeholder="JavaScript, Communication..." className="h-12 rounded-2xl border-slate-200 bg-slate-50/80 shadow-none" />
                  </div>
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">Company Culture Information</label>
                  <textarea value={companyCulture} onChange={(e) => setCompanyCulture(e.target.value)} rows={3} placeholder="Describe your team, values, mentoring style..." className="w-full rounded-2xl border border-slate-200 bg-slate-50/80 p-3 text-sm outline-none focus:ring-2 focus:ring-blue-200" />
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4 rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm">
                <div>
                  <h2 className="text-lg font-semibold text-slate-800">Owner account</h2>
                  <p className="mt-1 text-sm text-slate-500">This person becomes the organization owner and can manage postings.</p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">Full Name</label>
                    <div className="relative">
                      <User className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                      <Input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="John Doe" className="h-12 rounded-2xl border-slate-200 bg-slate-50/80 pl-10 shadow-none focus-visible:ring-blue-200" required />
                    </div>
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">Official Email</label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                      <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@organization.com" className="h-12 rounded-2xl border-slate-200 bg-slate-50/80 pl-10 shadow-none focus-visible:ring-blue-200" required />
                    </div>
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">Password</label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                      <Input type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Min. 8 characters" className="h-12 rounded-2xl border-slate-200 bg-slate-50/80 pl-10 pr-10 shadow-none focus-visible:ring-blue-200" required />
                      <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" aria-label={showPassword ? 'Hide password' : 'Show password'}>
                        {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">Confirm Password</label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                      <Input type={showConfirmPassword ? 'text' : 'password'} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Re-enter password" className="h-12 rounded-2xl border-slate-200 bg-slate-50/80 pl-10 pr-10 shadow-none focus-visible:ring-blue-200" required />
                      <button type="button" onClick={() => setShowConfirmPassword(!showConfirmPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}>
                        {showConfirmPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {step === 3 && <button
              type="button"
              onClick={() => handleSocialAuth('google')}
              disabled={Boolean(socialLoading)}
              className="flex h-12 w-full items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60"
            >
              <GoogleIcon />
              <span className="font-medium text-slate-700">
                {socialLoading === 'google' ? 'Connecting...' : 'Continue with Google'}
              </span>
            </button>}

            {step === 3 && <p className="text-center text-sm text-slate-500">Or sign up with social networks</p>}
            {step === 3 && <div className="flex items-center justify-center gap-4">
              {[
                { provider: 'facebook' as const, label: 'f', className: 'text-[#1877F2]' },
                { provider: 'twitter' as const, label: 'X', className: 'text-slate-900' },
                { provider: 'linkedin_oidc' as const, label: 'in', className: 'text-[#0A66C2]' },
                { provider: 'apple' as const, label: 'A', className: 'text-slate-900' },
              ].map((item) => (
                <button
                  key={item.provider}
                  type="button"
                  onClick={() => handleSocialAuth(item.provider)}
                  disabled={Boolean(socialLoading)}
                  className={`flex h-12 w-12 items-center justify-center rounded-full border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md disabled:opacity-60 ${item.className}`}
                  aria-label={`Continue with ${item.provider}`}
                >
                  <span className="text-base font-semibold">{item.label}</span>
                </button>
              ))}
            </div>}

            {step === 3 && <div className="my-6 flex items-center">
              <div className="flex-1 border-t border-gray-300" />
              <span className="px-4 text-sm text-gray-500">OR</span>
              <div className="flex-1 border-t border-gray-300" />
            </div>}

            <div className="flex flex-col gap-3 sm:flex-row">
              {step > 0 && (
                <Button type="button" variant="outline" onClick={() => setStep((value) => Math.max(value - 1, 0))} className="h-12 flex-1 rounded-2xl">
                  Back
                </Button>
              )}
              <Button type="button" variant="outline" onClick={saveDraft} className="h-12 flex-1 rounded-2xl">
                Save draft
              </Button>
              {step < steps.length - 1 ? (
                <Button type="button" onClick={goNext} className="h-12 flex-1 rounded-2xl bg-[linear-gradient(135deg,#ef5b2f_0%,#db2777_100%)] text-white shadow-[0_16px_30px_rgba(219,39,119,0.24)]">
                  Continue
                </Button>
              ) : (
                <Button
              type="submit"
              disabled={loading}
                  className="h-12 flex-1 rounded-2xl bg-[linear-gradient(135deg,#ef5b2f_0%,#db2777_100%)] text-white shadow-[0_16px_30px_rgba(219,39,119,0.24)] hover:opacity-95"
            >
              {loading ? 'Creating account...' : 'Create Organization Account'}
                </Button>
              )}
            </div>

            <div className="text-center pt-4">
              <span className="text-gray-600">Already have an account? </span>
              <button
                type="button"
                onClick={onBackToLogin}
                className="font-medium text-violet-600"
              >
                Sign in
              </button>
            </div>
          </form>
          </div>

          <aside className="h-fit rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm lg:sticky lg:top-6">
            <div className="mb-4 overflow-hidden rounded-[22px] bg-slate-100">
              {organizationBanner ? (
                <img src={organizationBanner} alt="" className="h-28 w-full object-cover" />
              ) : (
                <div className="flex h-28 items-center justify-center bg-[linear-gradient(135deg,#e0f2fe_0%,#ede9fe_100%)] text-sm text-slate-500">Company banner preview</div>
              )}
            </div>
            <div className="flex items-start gap-3">
              <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl bg-violet-100 text-violet-700">
                {organizationLogo ? <img src={organizationLogo} alt="" className="h-full w-full object-cover" /> : <Building2 className="h-7 w-7" />}
              </div>
              <div>
                <h3 className="text-lg font-semibold text-slate-800">{organizationName || 'Organization name'}</h3>
                <p className="text-sm text-slate-500">{industry || 'Industry'} {companySize ? `• ${companySize}` : ''}</p>
              </div>
            </div>
            <p className="mt-4 text-sm leading-6 text-slate-600">{organizationDescription || 'Add a short company description to help students understand your mission, team, and opportunities.'}</p>
            <div className="mt-5 space-y-3 text-sm text-slate-600">
              {[organizationName, industry, website, location, organizationLogo, organizationDescription, opportunityTypes.length ? 'opportunities' : ''].map((value, index) => (
                <div key={index} className="flex items-center gap-2">
                  <Check className={`h-4 w-4 ${value ? 'text-emerald-500' : 'text-slate-300'}`} />
                  <span>{['Name', 'Industry', 'Website', 'Location', 'Logo', 'Description', 'Hiring focus'][index]}</span>
                </div>
              ))}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
