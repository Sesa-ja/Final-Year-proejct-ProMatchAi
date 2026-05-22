import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, MessageSquare, RefreshCw, RotateCcw, Send, Shuffle, Trash2, UserCheck } from 'lucide-react';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import {
  addSupportTicketMessage,
  deleteSupportTicket,
  fetchSupportTickets,
  updateSupportTicketStatus,
  type SupportTicket,
  type SupportTicketStatus,
} from '../utils/support';
import type { UserProfile } from '../App';

interface SupportDashboardProps {
  currentUser?: (UserProfile & { role?: string }) | null;
}

const statusClass: Record<SupportTicketStatus, string> = {
  open: 'bg-blue-50 text-blue-700 border-blue-200',
  assigned: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  waiting_on_user: 'bg-amber-50 text-amber-700 border-amber-200',
  resolved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  closed: 'bg-slate-100 text-slate-600 border-slate-200',
  reopened: 'bg-orange-50 text-orange-700 border-orange-200',
};

const formatDate = (value?: string) => {
  if (!value) return 'recently';
  return new Date(value).toLocaleString();
};

const unreadUserMessages = (ticket: SupportTicket) => {
  const lastSupportIndex = [...ticket.messages]
    .map((message, index) => ({ message, index }))
    .reverse()
    .find(({ message }) => message.senderRole === 'support' || message.senderRole === 'admin')?.index ?? -1;
  return ticket.messages.slice(lastSupportIndex + 1).filter((message) => message.senderRole === 'user').length;
};

type SupportView = 'waiting' | 'active' | 'resolved';

const getSupportView = (ticket: SupportTicket): SupportView => {
  if (ticket.status === 'resolved' || ticket.status === 'closed') return 'resolved';
  const hasSupportReply = ticket.messages.some((message) => message.senderRole === 'support' || message.senderRole === 'admin');
  return hasSupportReply || ticket.status === 'assigned' ? 'active' : 'waiting';
};

const latestPreview = (ticket: SupportTicket) => ticket.messages[ticket.messages.length - 1]?.content || ticket.subject;
const USER_INACTIVITY_CLOSE_MS = 10 * 60 * 1000;

const shouldCloseForUserInactivity = (ticket: SupportTicket) => {
  if (ticket.status === 'resolved' || ticket.status === 'closed') return false;
  const hasHumanReply = ticket.messages.some((message) => message.senderRole === 'support' || message.senderRole === 'admin');
  if (!hasHumanReply) return false;
  const latestUserMessage = [...ticket.messages]
    .reverse()
    .find((message) => message.senderRole === 'user');
  if (!latestUserMessage) return false;
  return Date.now() - new Date(latestUserMessage.createdAt).getTime() >= USER_INACTIVITY_CLOSE_MS;
};

export default function SupportDashboard({ currentUser }: SupportDashboardProps) {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [selectedTicketId, setSelectedTicketId] = useState('');
  const [reply, setReply] = useState('');
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<SupportView>('waiting');
  const [ticketPendingDelete, setTicketPendingDelete] = useState<SupportTicket | null>(null);

  const filteredTickets = useMemo(
    () => tickets.filter((ticket) => getSupportView(ticket) === view),
    [tickets, view],
  );

  const selectedTicket = useMemo(
    () =>
      filteredTickets.find((ticket) => String(ticket.id) === String(selectedTicketId)) ||
      filteredTickets[0] ||
      tickets.find((ticket) => String(ticket.id) === String(selectedTicketId)) ||
      tickets[0],
    [filteredTickets, selectedTicketId, tickets],
  );

  const counts = useMemo(() => ({
    waiting: tickets.filter((ticket) => getSupportView(ticket) === 'waiting').length,
    active: tickets.filter((ticket) => getSupportView(ticket) === 'active').length,
    resolved: tickets.filter((ticket) => getSupportView(ticket) === 'resolved').length,
  }), [tickets]);

  const loadTickets = async () => {
    setLoading(true);
    try {
      const data = await fetchSupportTickets();
      setTickets(data);
      if (!selectedTicketId && data[0]) {
        setSelectedTicketId(data[0].id);
        setView(getSupportView(data[0]));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTickets();
    const listener = () => loadTickets();
    window.addEventListener('promatchai-support-updated', listener);
    return () => window.removeEventListener('promatchai-support-updated', listener);
  }, []);

  useEffect(() => {
    const closeInactiveTickets = async () => {
      const inactiveTickets = tickets.filter(shouldCloseForUserInactivity);
      if (!inactiveTickets.length) return;
      const closedTickets = await Promise.all(
        inactiveTickets.map((ticket) => updateSupportTicketStatus(ticket.id, 'closed', ticket.assignedTo)),
      );
      setTickets((items) =>
        items.map((item) => closedTickets.find((ticket) => ticket.id === item.id) || item),
      );
    };

    closeInactiveTickets();
    const interval = window.setInterval(closeInactiveTickets, 60 * 1000);
    return () => window.clearInterval(interval);
  }, [tickets]);

  const updateStatus = async (ticket: SupportTicket, status: SupportTicketStatus) => {
    const updated = await updateSupportTicketStatus(ticket.id, status, status === 'assigned' ? currentUser?.id || ticket.assignedTo : ticket.assignedTo);
    setTickets((items) => items.map((item) => (item.id === updated.id ? updated : item)));
  };

  const requestDeleteTicket = (ticket: SupportTicket) => {
    setTicketPendingDelete(ticket);
  };

  const confirmDeleteTicket = async () => {
    const ticket = ticketPendingDelete;
    if (!ticket) return;
    setLoading(true);
    try {
      await deleteSupportTicket(ticket.id);
      setTickets((items) => items.filter((item) => item.id !== ticket.id));
      if (selectedTicketId === ticket.id) {
        setSelectedTicketId('');
        setReply('');
      }
      setTicketPendingDelete(null);
    } finally {
      setLoading(false);
    }
  };

  const sendReply = async () => {
    if (!selectedTicket || !reply.trim()) return;
    const updated = await addSupportTicketMessage(selectedTicket.id, reply.trim(), {
      id: String(currentUser?.id || 'support'),
      name: currentUser?.name || 'Support Agent',
      role: 'support',
    });
    setReply('');
    setTickets((items) => items.map((item) => (item.id === updated.id ? updated : item)));
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 overflow-hidden">
      <section className="overflow-hidden rounded-[22px] border border-[#D8E6F2] bg-white shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b border-[#E8F0F7] px-4 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold text-[#173B57]">Human Support</h2>
            <p className="text-sm text-[#688096]">{tickets.length} support cases · {counts.waiting} waiting</p>
          </div>
          <Button variant="outline" className="h-10 shrink-0 rounded-xl border-[#D8E6F2] px-3" onClick={loadTickets} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>

        <div className="flex gap-2 overflow-x-auto border-b border-[#E8F0F7] px-3 py-3">
          {([
            ['waiting', 'Waiting', counts.waiting],
            ['active', 'In Progress', counts.active],
            ['resolved', 'Resolved', counts.resolved],
          ] as const).map(([value, label, count]) => (
            <button
              key={value}
              onClick={() => setView(value)}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-sm transition-colors ${
                view === value
                  ? 'border-[#9DBCE7] bg-[#F1F6FF] text-[#2E63C3]'
                  : 'border-[#D8E6F2] bg-white text-[#688096] hover:bg-[#F8FBFE]'
              }`}
            >
              {label} <span className="ml-1 text-xs opacity-75">{count}</span>
            </button>
          ))}
        </div>

        <div className="flex gap-3 overflow-x-auto px-3 py-3 lg:grid lg:max-h-[320px] lg:grid-cols-2 lg:overflow-y-auto xl:grid-cols-3">
          {filteredTickets.map((ticket) => (
            <div
              key={ticket.id}
              onClick={() => setSelectedTicketId(ticket.id)}
              className={`relative min-w-[260px] cursor-pointer rounded-2xl border px-4 py-3 text-left transition-colors hover:bg-[#F8FBFE] sm:min-w-[320px] lg:min-w-0 ${
                selectedTicket?.id === ticket.id ? 'border-[#9DBCE7] bg-[#F1F6FF]' : 'border-[#E1EBF4] bg-white'
              }`}
            >
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  requestDeleteTicket(ticket);
                }}
                className="absolute right-3 top-3 rounded-lg p-1.5 text-rose-600 transition-colors hover:bg-rose-50"
                title="Delete support case"
              >
                <Trash2 className="h-4 w-4" />
              </button>
              {unreadUserMessages(ticket) > 0 && (
                <span className="mb-2 mr-8 inline-flex rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700">
                  {unreadUserMessages(ticket)} new user message{unreadUserMessages(ticket) > 1 ? 's' : ''}
                </span>
              )}
              <div className="flex items-start justify-between gap-2 pr-8">
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-sm font-semibold leading-5 text-[#173B57]">{ticket.subject}</p>
                  <p className="mt-1 truncate text-xs text-[#688096]">{ticket.userName} · {ticket.category}</p>
                </div>
                <Badge className={`shrink-0 whitespace-nowrap border px-2 py-0.5 text-[11px] ${statusClass[ticket.status]}`}>
                  {ticket.status.replace(/_/g, ' ')}
                </Badge>
              </div>
              <p className="mt-2 line-clamp-2 text-xs leading-5 text-[#557086]">{latestPreview(ticket)}</p>
              <p className="mt-2 truncate text-xs text-[#7890A5]">Last update {formatDate(ticket.lastMessageAt || ticket.createdAt)}</p>
            </div>
          ))}
          {filteredTickets.length === 0 && (
            <div className="w-full px-5 py-10 text-center text-sm text-[#688096] lg:col-span-2 xl:col-span-3">
              <MessageSquare className="mx-auto mb-3 h-10 w-10 text-[#BDD0DE]" />
              No {view} support cases.
            </div>
          )}
        </div>
      </section>

      <section className="overflow-hidden rounded-[22px] border border-[#D8E6F2] bg-white shadow-sm">
        {selectedTicket ? (
          <>
            <div className="border-b border-[#E8F0F7] px-4 py-4">
              <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
                <div className="min-w-0">
                  <h3 className="break-words text-base font-semibold leading-6 text-[#173B57] sm:text-lg">{selectedTicket.subject}</h3>
                  <p className="mt-1 break-words text-sm leading-5 text-[#688096]">
                    {selectedTicket.userName}
                    {selectedTicket.userEmail ? ` · ${selectedTicket.userEmail}` : ''}
                    {` · ${selectedTicket.id}`}
                  </p>
                  <div className="mt-3 grid gap-2 text-xs text-[#557086] sm:grid-cols-3">
                    <span className="rounded-xl bg-[#F8FBFE] px-3 py-2">Request: {selectedTicket.category}</span>
                    <span className="rounded-xl bg-[#F8FBFE] px-3 py-2">State: {getSupportView(selectedTicket) === 'active' ? 'in progress' : getSupportView(selectedTicket)}</span>
                    <span className="rounded-xl bg-[#F8FBFE] px-3 py-2">Created: {formatDate(selectedTicket.createdAt)}</span>
                  </div>
                  {selectedTicket.confidence !== undefined && (
                    <p className="mt-1 text-xs text-[#7890A5]">AI confidence before escalation: {Math.round(selectedTicket.confidence * 100)}%</p>
                  )}
                </div>
                <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:justify-end">
                  <Button variant="outline" className="h-10 min-w-0 justify-center rounded-xl border-[#D8E6F2] px-2 text-xs sm:px-3 sm:text-sm" onClick={() => updateStatus(selectedTicket, 'assigned')}>
                    <UserCheck className="mr-1 h-4 w-4 shrink-0 sm:mr-2" />
                    Assign
                  </Button>
                  <Button variant="outline" className="h-10 min-w-0 justify-center rounded-xl border-emerald-200 px-2 text-xs text-emerald-700 sm:px-3 sm:text-sm" onClick={() => updateStatus(selectedTicket, 'resolved')}>
                    <CheckCircle2 className="mr-1 h-4 w-4 shrink-0 sm:mr-2" />
                    Resolve
                  </Button>
                  <Button variant="outline" className="h-10 min-w-0 justify-center rounded-xl border-orange-200 px-2 text-xs text-orange-700 sm:px-3 sm:text-sm" onClick={() => updateStatus(selectedTicket, 'reopened')}>
                    <RotateCcw className="mr-1 h-4 w-4 shrink-0 sm:mr-2" />
                    Reopen
                  </Button>
                  <Button variant="outline" className="h-10 min-w-0 justify-center rounded-xl border-violet-200 px-2 text-xs text-violet-700 sm:px-3 sm:text-sm" onClick={() => updateStatus(selectedTicket, 'assigned')}>
                    <Shuffle className="mr-1 h-4 w-4 shrink-0 sm:mr-2" />
                    Transfer
                  </Button>
                  <Button variant="outline" className="col-span-2 h-10 min-w-0 justify-center rounded-xl border-slate-200 px-2 text-xs text-slate-700 sm:col-span-1 sm:px-3 sm:text-sm" onClick={() => updateStatus(selectedTicket, 'closed')}>
                    Close
                  </Button>
                  <Button variant="outline" className="col-span-2 h-10 min-w-0 justify-center rounded-xl border-rose-200 px-2 text-xs text-rose-700 sm:col-span-1 sm:px-3 sm:text-sm" onClick={() => requestDeleteTicket(selectedTicket)}>
                    <Trash2 className="mr-1 h-4 w-4 shrink-0 sm:mr-2" />
                    Delete
                  </Button>
                </div>
              </div>
            </div>

            <div className="max-h-[52vh] space-y-3 overflow-y-auto bg-[#F8FBFE] px-3 py-4 sm:px-5">
              {selectedTicket.messages.map((message) => (
                <div
                  key={message.id}
                  className={`max-w-[92%] rounded-2xl border px-3 py-3 sm:max-w-[82%] sm:px-4 ${
                    message.senderRole === 'user'
                      ? 'ml-auto border-blue-100 bg-blue-600 text-white'
                      : 'border-[#D8E6F2] bg-white text-[#173B57]'
                  }`}
                >
                  <div className="mb-1 break-words text-xs opacity-80">
                    {message.senderName} · {formatDate(message.createdAt)}
                  </div>
                  <p className="whitespace-pre-line break-words text-sm leading-5">{message.content}</p>
                </div>
              ))}
            </div>

            <div className="border-t border-[#E8F0F7] p-3 sm:p-4">
              <div className="flex gap-2">
                <input
                  value={reply}
                  onChange={(event) => setReply(event.target.value)}
                  onKeyDown={(event) => event.key === 'Enter' && sendReply()}
                  placeholder="Reply to this support case..."
                  className="min-w-0 flex-1 rounded-xl border border-[#D8E6F2] px-3 py-2 text-sm outline-none focus:border-[#8DB7DF] sm:px-4"
                />
                <Button onClick={sendReply} disabled={!reply.trim()} className="h-10 shrink-0 rounded-xl bg-[#2E63C3] px-3 text-white hover:bg-[#1D4ED8] sm:px-4">
                  <Send className="h-4 w-4 sm:mr-2" />
                  <span className="hidden sm:inline">Send</span>
                </Button>
              </div>
            </div>
          </>
        ) : (
          <div className="px-5 py-16 text-center text-sm text-[#688096]">
            Select a support case to view the conversation.
          </div>
        )}
      </section>

      <Dialog open={Boolean(ticketPendingDelete)} onOpenChange={(open) => !open && !loading && setTicketPendingDelete(null)}>
        <DialogContent className="max-w-[calc(100vw-2rem)] rounded-2xl border border-[#D8E6F2] bg-white p-0 shadow-2xl sm:max-w-md">
          <DialogHeader className="border-b border-[#E8F0F7] px-5 py-4 text-left">
            <DialogTitle className="text-lg font-semibold text-[#173B57]">Delete Support Case?</DialogTitle>
            <DialogDescription className="mt-1 text-sm leading-6 text-[#688096]">
              This will permanently remove the support case and its conversation history from the dashboard.
            </DialogDescription>
          </DialogHeader>
          {ticketPendingDelete && (
            <div className="px-5 py-4">
              <div className="rounded-2xl border border-rose-100 bg-rose-50 px-4 py-3">
                <p className="text-sm font-semibold leading-5 text-[#173B57]">{ticketPendingDelete.subject}</p>
                <p className="mt-1 text-xs text-[#688096]">
                  {ticketPendingDelete.userName} · {ticketPendingDelete.category} · {ticketPendingDelete.status.replace(/_/g, ' ')}
                </p>
                <p className="mt-2 line-clamp-2 text-xs leading-5 text-[#557086]">{latestPreview(ticketPendingDelete)}</p>
              </div>
            </div>
          )}
          <DialogFooter className="border-t border-[#E8F0F7] px-5 py-4">
            <Button
              variant="outline"
              className="rounded-xl border-[#D8E6F2] text-[#173B57]"
              onClick={() => setTicketPendingDelete(null)}
              disabled={loading}
            >
              Cancel
            </Button>
            <Button
              className="rounded-xl bg-rose-600 text-white hover:bg-rose-700"
              onClick={confirmDeleteTicket}
              disabled={loading}
            >
              <Trash2 className="mr-2 h-4 w-4" />
              {loading ? 'Deleting...' : 'Delete Case'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
