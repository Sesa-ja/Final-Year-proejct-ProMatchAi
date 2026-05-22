import { Plus, Edit, Trash2, Briefcase, MapPin, Building2 } from 'lucide-react';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import type { AdminJob } from '../types/admin';

interface JobManagementPanelProps {
  jobs: AdminJob[];
  onAddJob: () => void;
  onEditJob: (job: AdminJob) => void;
  onDeleteJob: (job: AdminJob) => void;
}

export default function JobManagementPanel({
  jobs,
  onAddJob,
  onEditJob,
  onDeleteJob,
}: JobManagementPanelProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#8BA0B3]">
            Opportunities
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-[#173B57]">
            Job Management
          </h2>
          <p className="mt-1 text-sm text-[#688096]">
            Create and manage the roles applicants can discover and apply for.
          </p>
        </div>
        <Button
          onClick={onAddJob}
          className="h-11 rounded-2xl bg-[linear-gradient(135deg,#ef5b2f_0%,#db2777_100%)] px-5 text-white shadow-[0_12px_28px_rgba(219,39,119,0.22)] transition hover:opacity-95"
        >
          <Plus className="mr-2 h-4 w-4" />
          Add Job
        </Button>
      </div>

      <div className="overflow-hidden rounded-[24px] border border-[#D8E6F2] bg-white shadow-sm">
        {jobs.map((job) => (
          <div
            key={job.id}
            className="group border-b border-[#E8F0F7] p-4 transition hover:bg-[#F9FCFF] last:border-b-0 sm:p-5"
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 gap-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FFF4EC] text-[#F17B2D]">
                  <Briefcase className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-base font-semibold text-[#173B57]">{job.title}</h3>
                    <Badge className={job.status === 'active' ? 'rounded-full bg-emerald-50 text-emerald-700 hover:bg-emerald-50' : 'rounded-full bg-slate-100 text-slate-600 hover:bg-slate-100'}>
                      {job.status || 'active'}
                    </Badge>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-[#688096]">
                    <span className="inline-flex items-center gap-1.5">
                      <Building2 className="h-4 w-4" />
                      {job.company || 'Company not set'}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-4 w-4" />
                      {job.location || 'Location not set'}
                    </span>
                    {job.workMode && <span className="capitalize">{job.workMode}</span>}
                  </div>
                  {(job.requiredSkills || []).length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {(job.requiredSkills || []).slice(0, 4).map((skill) => (
                        <span key={skill} className="rounded-full bg-[#F1F6FF] px-2.5 py-1 text-xs font-medium text-[#2E63C3]">
                          {skill}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {job.matchScore && <Badge variant="outline" className="hidden rounded-full border-[#D8E6F2] text-[#4C667D] sm:inline-flex">{job.matchScore}% Match</Badge>}
                <Button variant="ghost" size="sm" onClick={() => onEditJob(job)} className="h-9 rounded-xl px-3 text-[#4C667D] hover:bg-[#EEF4FF] hover:text-[#2E63C3]">
                  <Edit className="mr-1.5 h-4 w-4" />
                  Edit
                </Button>
                <Button variant="ghost" size="sm" onClick={() => onDeleteJob(job)} className="h-9 rounded-xl px-3 text-[#E05A73] hover:bg-red-50 hover:text-red-700">
                  <Trash2 className="mr-1.5 h-4 w-4" />
                  Delete
                </Button>
              </div>
            </div>
          </div>
        ))}
        {jobs.length === 0 && (
          <div className="flex min-h-[180px] flex-col items-center justify-center px-6 py-10 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF4EC] text-[#F17B2D]">
              <Briefcase className="h-6 w-6" />
            </div>
            <p className="font-medium text-[#173B57]">No opportunities yet</p>
            <p className="mt-1 max-w-sm text-sm text-[#688096]">
              Add your first job or internship to start receiving matched applicants.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
