import { apiFetch } from './supabase/api';
import { addNotification, queueEmailNotification } from './notifications';
import type { UserProfile } from '../App';

export type SupportTicketStatus = 'open' | 'assigned' | 'waiting_on_user' | 'resolved' | 'closed' | 'reopened';
export type SupportTicketPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface SupportMessage {
  id: string;
  ticketId: string;
  senderId: string;
  senderName: string;
  senderRole: 'user' | 'assistant' | 'support' | 'admin' | 'system';
  content: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  userId: string;
  userName: string;
  userEmail?: string;
  subject: string;
  status: SupportTicketStatus;
  priority: SupportTicketPriority;
  category: string;
  assignedTo?: string | null;
  assignedToName?: string | null;
  confidence?: number;
  source?: 'manual' | 'ai_escalation' | 'fallback';
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
  closedAt?: string | null;
  messages: SupportMessage[];
  metadata?: Record<string, any>;
}

const TICKETS_KEY = 'promatchai_support_tickets';
const STAFF_QUEUE_KEY = 'promatchai_support_staff_notifications';

export const makeSupportId = (prefix: string) =>
  `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export const readLocalSupportTickets = (): SupportTicket[] => {
  try {
    return JSON.parse(localStorage.getItem(TICKETS_KEY) || '[]');
  } catch (error) {
    console.error('Error reading support tickets:', error);
    return [];
  }
};

export const writeLocalSupportTickets = (tickets: SupportTicket[]) => {
  localStorage.setItem(TICKETS_KEY, JSON.stringify(tickets));
  window.dispatchEvent(new CustomEvent('promatchai-support-updated'));
};

export const upsertLocalSupportTicket = (ticket: SupportTicket) => {
  const tickets = readLocalSupportTickets();
  const next = [ticket, ...tickets.filter((item) => String(item.id) !== String(ticket.id))];
  writeLocalSupportTickets(next);
  return ticket;
};

export const deleteLocalSupportTicket = (ticketId: string) => {
  const tickets = readLocalSupportTickets();
  writeLocalSupportTickets(tickets.filter((item) => String(item.id) !== String(ticketId)));
};

export const notifyLocalSupportStaff = (ticket: SupportTicket) => {
  try {
    const queued = JSON.parse(localStorage.getItem(STAFF_QUEUE_KEY) || '[]');
    localStorage.setItem(
      STAFF_QUEUE_KEY,
      JSON.stringify([
        {
          ticketId: ticket.id,
          subject: ticket.subject,
          userName: ticket.userName,
          requestType: ticket.category,
          preview: ticket.messages.find((message) => message.senderRole === 'user')?.content || ticket.subject,
          priority: ticket.priority,
          queuedAt: new Date().toISOString(),
        },
        ...queued.filter((item: any) => String(item.ticketId) !== String(ticket.id)),
      ]),
    );

    const users = JSON.parse(localStorage.getItem('promatchai_users') || '[]');
    users
      .filter((user: any) => ['admin', 'support'].includes(String(user?.role || user?.userType || '').toLowerCase()))
      .forEach((staff: any) =>
        addNotification(staff.id, {
          type: 'message',
          title: 'Human support requested',
          description: `${ticket.userName} requested ${ticket.category} support. Preview: ${(ticket.messages.find((message) => message.senderRole === 'user')?.content || ticket.subject).slice(0, 120)}`,
          dedupeKey: `support-ticket-${ticket.id}`,
        }),
      );
  } catch (error) {
    console.error('Error notifying support staff:', error);
  }
};

export const createLocalSupportTicket = (
  profile: UserProfile,
  subject: string,
  message: string,
  options: {
    category?: string;
    priority?: SupportTicketPriority;
    confidence?: number;
    source?: SupportTicket['source'];
    metadata?: Record<string, any>;
  } = {},
) => {
  const now = new Date().toISOString();
  const ticketId = makeSupportId('support');
  const ticket: SupportTicket = {
    id: ticketId,
    userId: String(profile.id || profile.email || 'guest'),
    userName: profile.name || 'User',
    userEmail: profile.email,
    subject: subject || 'Support request',
    status: 'open',
    priority: options.priority || 'normal',
    category: options.category || 'general',
    assignedTo: null,
    assignedToName: null,
    confidence: options.confidence,
    source: options.source || 'manual',
    lastMessageAt: now,
    createdAt: now,
    updatedAt: now,
    closedAt: null,
    metadata: options.metadata || {},
    messages: [
      {
        id: makeSupportId('msg'),
        ticketId,
        senderId: String(profile.id || profile.email || 'guest'),
        senderName: profile.name || 'User',
        senderRole: 'user',
        content: message,
        createdAt: now,
      },
      {
        id: makeSupportId('msg'),
        ticketId,
        senderId: 'system',
        senderName: 'ProMatchAI Support',
        senderRole: 'system',
        content: 'Support request created and queued for a human support agent.',
        createdAt: now,
      },
    ],
  };

  upsertLocalSupportTicket(ticket);
  notifyLocalSupportStaff(ticket);
  addNotification(profile.id, {
    type: 'message',
    title: 'Support case created',
    description: `Your support case ${ticket.id} is open. A support agent can now review and reply.`,
    dedupeKey: `support-created-${ticket.id}`,
  });
  queueEmailNotification(
    profile.email,
    `Support case opened: ${ticket.subject}`,
    `Your ProMatchAI support case ${ticket.id} was created. We will notify you when support replies.`,
  );
  return ticket;
};

export const fetchSupportTickets = async (): Promise<SupportTicket[]> => {
  try {
    const response = await apiFetch('/support/tickets');
    const result = await response.json();
    if (response.ok && result.success) {
      const tickets = result.data || [];
      writeLocalSupportTickets(tickets);
      return tickets;
    }
  } catch (error) {
    console.warn('Could not fetch support tickets from backend:', error);
  }
  return readLocalSupportTickets();
};

export const fetchSupportTicket = async (ticketId: string): Promise<SupportTicket | null> => {
  const tickets = await fetchSupportTickets();
  return tickets.find((ticket) => String(ticket.id) === String(ticketId)) || null;
};

export const createSupportTicket = async (
  profile: UserProfile,
  subject: string,
  message: string,
  options: Parameters<typeof createLocalSupportTicket>[3] = {},
) => {
  try {
    const response = await apiFetch('/support/tickets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subject,
        message,
        category: options.category || 'general',
        priority: options.priority || 'normal',
        confidence: options.confidence,
        source: options.source || 'manual',
        metadata: options.metadata || {},
      }),
    });
    const result = await response.json();
    if (response.ok && result.success) {
      const ticket = result.data as SupportTicket;
      upsertLocalSupportTicket(ticket);
      return ticket;
    }
  } catch (error) {
    console.warn('Could not create backend support ticket, using local fallback:', error);
  }
  return createLocalSupportTicket(profile, subject, message, options);
};

export const addSupportTicketMessage = async (
  ticketId: string,
  content: string,
  sender: { id: string; name: string; role: SupportMessage['senderRole'] },
) => {
  try {
    const response = await apiFetch(`/support/tickets/${ticketId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content }),
    });
    const result = await response.json();
    if (response.ok && result.success) {
      upsertLocalSupportTicket(result.data);
      return result.data as SupportTicket;
    }
  } catch (error) {
    console.warn('Could not add backend support message, using local fallback:', error);
  }

  const tickets = readLocalSupportTickets();
  const ticket = tickets.find((item) => String(item.id) === String(ticketId));
  if (!ticket) throw new Error('Support ticket not found');
  const now = new Date().toISOString();
  const nextTicket: SupportTicket = {
    ...ticket,
    status: ticket.status === 'closed' ? 'reopened' : ticket.status,
    lastMessageAt: now,
    updatedAt: now,
    messages: [
      ...ticket.messages,
      {
        id: makeSupportId('msg'),
        ticketId,
        senderId: sender.id,
        senderName: sender.name,
        senderRole: sender.role,
        content,
        createdAt: now,
      },
    ],
  };
  upsertLocalSupportTicket(nextTicket);
  return nextTicket;
};

export const updateSupportTicketStatus = async (
  ticketId: string,
  status: SupportTicketStatus,
  assignedTo?: string | null,
) => {
  try {
    const response = await apiFetch(`/support/tickets/${ticketId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, assignedTo }),
    });
    const result = await response.json();
    if (response.ok && result.success) {
      upsertLocalSupportTicket(result.data);
      return result.data as SupportTicket;
    }
  } catch (error) {
    console.warn('Could not update backend support ticket, using local fallback:', error);
  }

  const tickets = readLocalSupportTickets();
  const ticket = tickets.find((item) => String(item.id) === String(ticketId));
  if (!ticket) throw new Error('Support ticket not found');
  const now = new Date().toISOString();
  const nextTicket: SupportTicket = {
    ...ticket,
    status,
    assignedTo: assignedTo === undefined ? ticket.assignedTo : assignedTo,
    updatedAt: now,
    closedAt: status === 'closed' || status === 'resolved' ? now : null,
  };
  upsertLocalSupportTicket(nextTicket);
  return nextTicket;
};

export const deleteSupportTicket = async (ticketId: string) => {
  try {
    const response = await apiFetch(`/support/tickets/${ticketId}`, {
      method: 'DELETE',
    });
    const result = await response.json();
    if (response.ok && result.success) {
      deleteLocalSupportTicket(ticketId);
      return true;
    }
  } catch (error) {
    console.warn('Could not delete backend support ticket, deleting local fallback:', error);
  }

  deleteLocalSupportTicket(ticketId);
  return true;
};
