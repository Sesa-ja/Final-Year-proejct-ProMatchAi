import { Button } from './ui/button';
import { Textarea } from './ui/textarea';
import { Input } from './ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';

interface InterviewInvitationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  candidateName?: string;
  opportunityTitle?: string;
  companyName?: string;
  note: string;
  onNoteChange: (value: string) => void;
  reason: string;
  onReasonChange: (value: string) => void;
  proposedAt: string;
  onProposedAtChange: (value: string) => void;
  mode: 'video' | 'phone' | 'in_person';
  onModeChange: (value: 'video' | 'phone' | 'in_person') => void;
  location: string;
  onLocationChange: (value: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
}

export default function InterviewInvitationDialog({
  open,
  onOpenChange,
  candidateName,
  opportunityTitle,
  companyName,
  note,
  onNoteChange,
  reason,
  onReasonChange,
  proposedAt,
  onProposedAtChange,
  mode,
  onModeChange,
  location,
  onLocationChange,
  onSubmit,
  onCancel,
}: InterviewInvitationDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Invite to Interview</DialogTitle>
          <DialogDescription>
            Send an interview invitation note for {candidateName || 'this candidate'}.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="rounded-lg bg-gray-50 px-4 py-3 text-sm text-gray-600">
            <div>Opportunity: {opportunityTitle || 'Opportunity'}</div>
            <div>Company: {companyName || 'Company'}</div>
          </div>
          <div>
            <label className="block text-sm mb-2">Why this candidate should interview</label>
            <Textarea
              value={reason}
              onChange={(e) => onReasonChange(e.target.value)}
              rows={3}
              placeholder="Explain why the applicant is being invited, e.g. matching skills, project experience, or motivation."
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-sm mb-2">Proposed date and time</label>
              <Input
                type="datetime-local"
                value={proposedAt}
                onChange={(e) => onProposedAtChange(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-sm mb-2">Interview format</label>
              <select
                value={mode}
                onChange={(e) => onModeChange(e.target.value as 'video' | 'phone' | 'in_person')}
                className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="video">Video call</option>
                <option value="phone">Phone call</option>
                <option value="in_person">Face to face</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-sm mb-2">
              {mode === 'in_person' ? 'Address' : 'Meeting link or contact detail'}
            </label>
            <Input
              value={location}
              onChange={(e) => onLocationChange(e.target.value)}
              placeholder={mode === 'in_person' ? 'Office address or meeting place' : 'Video link, phone number, or contact instruction'}
            />
          </div>
          <div>
            <label className="block text-sm mb-2">Message to candidate</label>
            <Textarea
              value={note}
              onChange={(e) => onNoteChange(e.target.value)}
              rows={5}
              placeholder="Write the interview invitation note..."
            />
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={onSubmit}
            disabled={!note.trim() || !reason.trim() || !proposedAt || !location.trim()}
            className="bg-green-600 hover:bg-green-700"
          >
            Send Proposal
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
