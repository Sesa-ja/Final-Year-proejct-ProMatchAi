import { useState, useEffect, useRef } from 'react';
import { Bot, CheckCircle2, Clock, Headphones, Loader2, MessageCircle, Plus, Send, Sparkles, Trash2, UserCircle2, X } from 'lucide-react';
import { UserProfile } from '../App';
import { apiFetch } from '../utils/supabase/api';
import { supabase } from '../utils/supabase/client';
import {
  generateLocalAssistantResponse,
  type AssistantContext,
  type AssistantResponse,
} from '../utils/aiCareerAssistant';
import {
  addSupportTicketMessage,
  createSupportTicket,
  deleteSupportTicket,
  fetchSupportTicket,
  fetchSupportTickets,
  updateSupportTicketStatus,
  type SupportMessage,
  type SupportTicket,
} from '../utils/support';

let messageCounter = 0;

interface AICareerAssistantProps {
  userProfile: UserProfile;
  language: string;
}

interface Message {
  id: string;
  role: 'user' | 'assistant' | 'support' | 'system';
  content: string;
  timestamp: Date;
  confidence?: number;
  senderName?: string;
  ticketId?: string;
  source?: 'ai' | 'support' | 'system';
}

interface PendingEscalation {
  subject: string;
  message: string;
  confidence?: number;
}

const STORAGE_PREFIX = 'promatchai_ai_assistant_messages';
const HIDDEN_SUPPORT_PREFIX = 'promatchai_ai_assistant_hidden_support';
const CONFIDENCE_THRESHOLD = 0.58;
const SUPPORT_USER_INACTIVITY_CLOSE_MS = 10 * 60 * 1000;
const SUPPORT_CONFIRM_PATTERN = /\b(yes|connect me|connect|request human|human support|support agent|please do|ok|okay)\b/i;
const SUPPORT_DECLINE_PATTERN = /\b(no|cancel|not now|keep using ai|continue with ai|continue)\b/i;

const toMessagePayload = (messages: Message[]) =>
  messages.slice(-10).map((message) => ({
    role: message.role === 'user' ? 'user' : 'assistant',
    content: message.content,
  }));

const isActiveSupportTicket = (ticket?: SupportTicket | null) =>
  Boolean(ticket && !['resolved', 'closed'].includes(ticket.status));

const shouldCloseForUserInactivity = (ticket?: SupportTicket | null) => {
  if (!isActiveSupportTicket(ticket)) return false;
  const hasHumanReply = ticket.messages.some((message) => message.senderRole === 'support' || message.senderRole === 'admin');
  if (!hasHumanReply) return false;
  const latestUserMessage = [...ticket.messages]
    .reverse()
    .find((message) => message.senderRole === 'user');
  if (!latestUserMessage) return false;
  return Date.now() - new Date(latestUserMessage.createdAt).getTime() >= SUPPORT_USER_INACTIVITY_CLOSE_MS;
};

const supportStatusCopy = (ticket?: SupportTicket | null) => {
  if (!ticket) return { label: 'AI online', detail: 'Context aware', tone: 'green' };
  if (ticket.status === 'resolved' || ticket.status === 'closed') {
    return { label: 'Conversation resolved', detail: 'Support case closed', tone: 'slate' };
  }
  const hasHumanReply = ticket.messages.some((message) => message.senderRole === 'support' || message.senderRole === 'admin');
  if (hasHumanReply) {
    return {
      label: 'In Progress',
      detail: `${ticket.assignedToName || 'A support specialist'} is assisting you`,
      tone: 'emerald',
    };
  }
  if (ticket.status === 'assigned') {
    return { label: 'Support Connected', detail: `${ticket.assignedToName || 'A support specialist'} has been assigned`, tone: 'emerald' };
  }
  return { label: 'Waiting for support', detail: 'Your request is in the support queue', tone: 'amber' };
};

const supportToneClass = (tone: string) => {
  if (tone === 'emerald') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (tone === 'amber') return 'bg-amber-50 text-amber-700 border-amber-200';
  if (tone === 'slate') return 'bg-slate-100 text-slate-600 border-slate-200';
  return 'bg-blue-50 text-blue-700 border-blue-200';
};

const toAssistantTicketMessage = (ticket: SupportTicket, message: SupportMessage): Message => {
  const role: Message['role'] =
    message.senderRole === 'user'
      ? 'user'
      : message.senderRole === 'system'
      ? 'system'
      : 'support';

  return {
    id: `ticket-${ticket.id}-${message.id}`,
    role,
    content: message.content,
    timestamp: new Date(message.createdAt),
    senderName: message.senderName,
    ticketId: ticket.id,
    source: role === 'system' ? 'system' : 'support',
  };
};

export default function AICareerAssistant({ userProfile, language }: AICareerAssistantProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [supportTicket, setSupportTicket] = useState<SupportTicket | null>(null);
  const [hiddenSupportTicketId, setHiddenSupportTicketId] = useState('');
  const [context, setContext] = useState<AssistantContext | null>(null);
  const [pendingEscalation, setPendingEscalation] = useState<PendingEscalation | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const userId = String(userProfile.id || userProfile.email || 'guest');
  const storageKey = `${STORAGE_PREFIX}_${userId}`;
  const hiddenSupportKey = `${HIDDEN_SUPPORT_PREFIX}_${userId}`;
  const supportStatus = supportStatusCopy(supportTicket);

  const createWelcomeMessage = (): Message => ({
    id: (messageCounter++).toString(),
    role: 'assistant',
    content: `Hello ${userProfile.name || 'there'}. I understand jobs, applications, courses, certificates, interviews, verification, profile building, and support across ProMatchAI. I will use your profile context first, then suggest Human Support if I cannot confidently help.`,
    timestamp: new Date(),
    confidence: 1,
  });

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const mergeSupportTicketMessages = (ticket: SupportTicket) => {
    const ticketMessages = ticket.messages.map((message) => toAssistantTicketMessage(ticket, message));
    setMessages((current) => {
      const ticketUserContents = new Set(
        ticketMessages
          .filter((message) => message.role === 'user')
          .map((message) => message.content.trim()),
      );
      const next = current.filter((message) =>
        message.ticketId ||
        message.role !== 'user' ||
        !ticketUserContents.has(message.content.trim()),
      );
      const existingIds = new Set(next.map((message) => message.id));
      ticketMessages.forEach((message) => {
        if (!existingIds.has(message.id)) {
          next.push(message);
        }
      });
      return next.sort((left, right) => left.timestamp.getTime() - right.timestamp.getTime()).slice(-80);
    });
  };

  const refreshSupportTicket = async (ticketId = supportTicket?.id) => {
    if (!ticketId) return null;
    const ticket = await fetchSupportTicket(ticketId);
    if (ticket) {
      if (!isActiveSupportTicket(ticket)) {
        mergeSupportTicketMessages(ticket);
        setSupportTicket(null);
        return ticket;
      }
      if (shouldCloseForUserInactivity(ticket)) {
        const closedTicket = await updateSupportTicketStatus(ticket.id, 'closed', ticket.assignedTo);
        mergeSupportTicketMessages(closedTicket);
        setSupportTicket(null);
        appendAssistantMessage('This human support conversation was closed automatically because there were no new user messages for 10 minutes.', 1, 'system');
        return closedTicket;
      }
      setSupportTicket(ticket);
      mergeSupportTicketMessages(ticket);
    }
    return ticket;
  };

  useEffect(() => {
    if (!userId) return;
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored) {
        const parsed = JSON.parse(stored).map((message: any) => ({
          ...message,
          timestamp: new Date(message.timestamp),
        }));
        setMessages(parsed);
      }
    } catch (error) {
      console.error('Error restoring assistant messages:', error);
    }
  }, [storageKey, userId]);

  useEffect(() => {
    if (!userId) return;
    setHiddenSupportTicketId(localStorage.getItem(hiddenSupportKey) || '');
  }, [hiddenSupportKey, userId]);

  useEffect(() => {
    if (!userId || messages.length === 0) return;
    localStorage.setItem(storageKey, JSON.stringify(messages.slice(-50)));
  }, [messages, storageKey, userId]);

  useEffect(() => {
    if (!isOpen) return;
    if (messages.length === 0) {
      setMessages([createWelcomeMessage()]);
    }
    loadAssistantContext();
  }, [isOpen]);

  const loadAssistantContext = async () => {
    const fallbackContext: AssistantContext = {
      profile: userProfile,
      jobs: JSON.parse(localStorage.getItem('promatchai_jobs') || '[]'),
      courses: JSON.parse(localStorage.getItem('promatchai_courses') || '[]'),
      applications: userProfile.applications || JSON.parse(localStorage.getItem('promatchai_applications') || '[]'),
      verifications: JSON.parse(localStorage.getItem('promatchai_refugee_verifications') || '[]').filter((request: any) =>
        String(request.user_id || request.userId) === userId,
      ),
      enrollments: JSON.parse(localStorage.getItem('promatchai_course_enrollments') || '[]').filter((enrollment: any) =>
        String(enrollment.user_id || enrollment.userId) === userId,
      ),
      payments: JSON.parse(localStorage.getItem('promatchai_course_payments') || '[]').filter((payment: any) =>
        String(payment.user_id || payment.userId) === userId,
      ),
      supportTickets: JSON.parse(localStorage.getItem('promatchai_support_tickets') || '[]').filter((ticket: any) =>
        String(ticket.userId) === userId,
      ),
    };

    try {
      const [jobsRes, coursesRes, applicationsRes, verificationsRes, enrollmentsRes, paymentsRes, supportRes] = await Promise.all([
        apiFetch('/jobs'),
        apiFetch('/courses'),
        apiFetch('/applications'),
        apiFetch('/refugee-verifications').catch(() => null),
        apiFetch('/enrollments').catch(() => null),
        apiFetch('/payments').catch(() => null),
        apiFetch('/support/tickets').catch(() => null),
      ]);
      const [jobsData, coursesData, applicationsData, verificationsData, enrollmentsData, paymentsData, supportData] = await Promise.all([
        jobsRes.ok ? jobsRes.json() : Promise.resolve({ data: [] }),
        coursesRes.ok ? coursesRes.json() : Promise.resolve({ data: [] }),
        applicationsRes.ok ? applicationsRes.json() : Promise.resolve({ data: [] }),
        verificationsRes?.ok ? verificationsRes.json() : Promise.resolve({ data: [] }),
        enrollmentsRes?.ok ? enrollmentsRes.json() : Promise.resolve({ data: [] }),
        paymentsRes?.ok ? paymentsRes.json() : Promise.resolve({ data: [] }),
        supportRes?.ok ? supportRes.json() : Promise.resolve({ data: [] }),
      ]);
      setContext({
        profile: userProfile,
        jobs: jobsData.data || fallbackContext.jobs,
        courses: coursesData.data || fallbackContext.courses,
        applications: applicationsData.data || fallbackContext.applications,
        verifications: verificationsData.data || fallbackContext.verifications,
        enrollments: enrollmentsData.data || fallbackContext.enrollments,
        payments: paymentsData.data || fallbackContext.payments,
        supportTickets: supportData.data || fallbackContext.supportTickets,
      });
      const supportTickets = (supportData.data || fallbackContext.supportTickets || []) as SupportTicket[];
      const currentTicket = supportTicket
        ? supportTickets.find((ticket) => ticket.id === supportTicket.id && ticket.id !== hiddenSupportTicketId && isActiveSupportTicket(ticket))
        : undefined;
      const activeTicket =
        currentTicket ||
        supportTickets.find((ticket) => isActiveSupportTicket(ticket) && ticket.id !== hiddenSupportTicketId);
      if (activeTicket) {
        setSupportTicket(activeTicket);
        mergeSupportTicketMessages(activeTicket);
      }
    } catch (error) {
      console.warn('Assistant context using local fallback:', error);
      setContext(fallbackContext);
      const activeTicket = (fallbackContext.supportTickets as SupportTicket[])
        .find((ticket) => isActiveSupportTicket(ticket) && ticket.id !== hiddenSupportTicketId);
      if (activeTicket) {
        setSupportTicket(activeTicket);
        mergeSupportTicketMessages(activeTicket);
      }
    }
  };

  useEffect(() => {
    if (!isOpen || !supportTicket?.id) return;

    const channel = supabase
      .channel(`support-ticket-${supportTicket.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'support_messages', filter: `ticket_id=eq.${supportTicket.id}` },
        () => refreshSupportTicket(supportTicket.id),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'support_tickets', filter: `id=eq.${supportTicket.id}` },
        () => refreshSupportTicket(supportTicket.id),
      )
      .subscribe();

    const interval = window.setInterval(() => refreshSupportTicket(supportTicket.id), 5000);

    return () => {
      window.clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, [isOpen, supportTicket?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const interval = window.setInterval(async () => {
      const tickets = await fetchSupportTickets();
      const activeTicket = supportTicket
        ? tickets.find((ticket) => ticket.id === supportTicket.id && isActiveSupportTicket(ticket))
        : tickets.find((ticket) => isActiveSupportTicket(ticket) && ticket.id !== hiddenSupportTicketId);
      if (activeTicket) {
        setSupportTicket(activeTicket);
        mergeSupportTicketMessages(activeTicket);
      } else if (supportTicket) {
        setSupportTicket(null);
      }
    }, 8000);

    return () => window.clearInterval(interval);
  }, [isOpen, supportTicket?.id]);

  const hideActiveSupportTicket = () => {
    if (isActiveSupportTicket(supportTicket) && supportTicket?.id) {
      localStorage.setItem(hiddenSupportKey, supportTicket.id);
      setHiddenSupportTicketId(supportTicket.id);
      setSupportTicket(null);
    } else if (supportTicket?.status === 'resolved' || supportTicket?.status === 'closed') {
      setSupportTicket(null);
    }
  };

  const handleNewChat = () => {
    hideActiveSupportTicket();
    const welcome = createWelcomeMessage();
    setMessages([welcome]);
    setInputValue('');
    setPendingEscalation(null);
    localStorage.setItem(storageKey, JSON.stringify([welcome]));
  };

  const handleDeleteChat = async () => {
    const ticketIdToDelete = supportTicket?.id || hiddenSupportTicketId;
    if (ticketIdToDelete) {
      setIsTyping(true);
      try {
        await deleteSupportTicket(ticketIdToDelete);
      } finally {
        setIsTyping(false);
      }
    }
    localStorage.removeItem(hiddenSupportKey);
    setHiddenSupportTicketId('');
    setSupportTicket(null);
    setMessages([]);
    setInputValue('');
    setPendingEscalation(null);
    localStorage.removeItem(storageKey);
  };

  const appendAssistantMessage = (content: string, confidence?: number, role: Message['role'] = 'assistant') => {
    const message: Message = {
      id: (messageCounter++).toString(),
      role,
      content,
      timestamp: new Date(),
      confidence,
    };
    setMessages((prev) => [...prev, message]);
    return message;
  };

  const createEscalation = async (
    subject: string,
    message: string,
    confidence?: number,
    history: Message[] = messages,
  ) => {
    const ticket = await createSupportTicket(userProfile, subject, message, {
      category: 'ai_assistant',
      priority: confidence !== undefined && confidence < 0.4 ? 'high' : 'normal',
      confidence,
      source: 'ai_escalation',
      metadata: {
        assistantMessages: toMessagePayload(history),
        language,
        escalationConfirmedAt: new Date().toISOString(),
      },
    });
    setSupportTicket(ticket);
    setPendingEscalation(null);
    mergeSupportTicketMessages(ticket);
    appendAssistantMessage(`Support request submitted. Status: Waiting for Support. Case ${ticket.id} was created and the support team has been notified.`, 1, 'system');
    return ticket;
  };

  const suggestHumanSupport = (subject: string, message: string, confidence?: number) => {
    setPendingEscalation({ subject, message, confidence });
    appendAssistantMessage(
      'I could not fully assist with your request. Would you like to connect with Human Support for more detailed help?',
      confidence,
      'assistant',
    );
  };

  const confirmHumanSupport = async (fallbackHistory?: Message[]) => {
    if (!pendingEscalation || isActiveSupportTicket(supportTicket)) return;
    setIsTyping(true);
    try {
      await createEscalation(
        pendingEscalation.subject,
        pendingEscalation.message,
        pendingEscalation.confidence,
        fallbackHistory || messages,
      );
      setInputValue('');
    } finally {
      setIsTyping(false);
    }
  };

  const requestAssistantResponse = async (userMessage: string, nextMessages: Message[]) => {
    const currentContext = context || {
      profile: userProfile,
      jobs: [],
      courses: [],
      applications: userProfile.applications || [],
      verifications: [],
      enrollments: [],
      payments: [],
      supportTickets: [],
    };

    try {
      const response = await apiFetch('/assistant/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: userMessage,
          history: toMessagePayload(nextMessages),
          context: currentContext,
          confidenceThreshold: CONFIDENCE_THRESHOLD,
          language,
        }),
      });
      const result = await response.json();
      if (response.ok && result.success) {
        return result.data as AssistantResponse;
      }
    } catch (error) {
      console.warn('AI backend unavailable, using local assistant engine:', error);
    }

    return generateLocalAssistantResponse(userMessage, currentContext, toMessagePayload(nextMessages));
  };

  const handleTalkToHuman = async () => {
    if (isActiveSupportTicket(supportTicket) || isTyping) return;
    if (pendingEscalation) {
      await confirmHumanSupport();
      return;
    }
    appendAssistantMessage('Please ask me your question first. I will try to help, and if I cannot confidently answer, I will offer Human Support before creating any ticket.', 1);
  };

  const handleSendMessage = async () => {
    const trimmed = inputValue.trim();
    if (!trimmed || isTyping) return;

    if (isActiveSupportTicket(supportTicket)) {
      setInputValue('');
      setIsTyping(true);
      try {
        const updatedTicket = await addSupportTicketMessage(supportTicket.id, trimmed, {
          id: userId,
          name: userProfile.name || 'User',
          role: 'user',
        });
        setSupportTicket(updatedTicket);
        mergeSupportTicketMessages(updatedTicket);
      } finally {
        setIsTyping(false);
      }
      return;
    }

    const userMessage: Message = {
      id: (messageCounter++).toString(),
      role: 'user',
      content: trimmed,
      timestamp: new Date(),
    };
    const nextMessages = [...messages, userMessage];
    setMessages(nextMessages);
    setInputValue('');
    setIsTyping(true);

    try {
      if (pendingEscalation) {
        if (SUPPORT_CONFIRM_PATTERN.test(trimmed) && !SUPPORT_DECLINE_PATTERN.test(trimmed)) {
          await createEscalation(pendingEscalation.subject, pendingEscalation.message, pendingEscalation.confidence, nextMessages);
          return;
        }

        if (SUPPORT_DECLINE_PATTERN.test(trimmed)) {
          setPendingEscalation(null);
          appendAssistantMessage('Okay. I will keep helping here with AI first. Tell me what you want to try next.', 1);
          return;
        }
      }

      const response = await requestAssistantResponse(trimmed, nextMessages);
      if (response.shouldEscalate || response.confidence < CONFIDENCE_THRESHOLD) {
        const responseText = response.answer.trim();
        const alreadyAsksForSupport = /would you like to connect with human support/i.test(responseText);
        if (responseText && !alreadyAsksForSupport) {
          appendAssistantMessage(response.answer, response.confidence);
        }
        suggestHumanSupport(trimmed.slice(0, 90) || 'Assistant escalation', trimmed, response.confidence);
      } else {
        setPendingEscalation(null);
        appendAssistantMessage(response.answer, response.confidence);
      }
    } finally {
      setIsTyping(false);
    }
  };

  const handleExampleClick = (example: string) => {
    setInputValue(example);
  };

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="group fixed bottom-24 right-6 z-50 flex items-center gap-2 rounded-full bg-blue-600 p-4 text-white shadow-lg transition-all hover:scale-105 hover:shadow-xl"
      >
        <MessageCircle className="h-6 w-6" />
        <Sparkles className="absolute -right-1 -top-1 h-4 w-4 animate-pulse text-yellow-300" />
        <span className="max-w-0 overflow-hidden whitespace-nowrap transition-all duration-300 group-hover:max-w-xs">
          AI Assistant
        </span>
      </button>
    );
  }

  return (
    <div className="fixed bottom-24 right-3 z-50 flex h-[640px] max-h-[calc(100vh-7rem)] w-[26rem] max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-[24px] border border-[#D8E6F2] bg-white shadow-2xl sm:right-6">
      <div className="flex items-center justify-between border-b border-[#E8F0F7] bg-white p-4 text-gray-900">
        <div className="flex items-center gap-3">
          <div className="relative flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EEF4FF] text-[#2E63C3]">
            {supportTicket ? <Headphones className="h-5 w-5" /> : <Bot className="h-5 w-5" />}
            <span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white ${
              supportStatus.tone === 'emerald' ? 'bg-emerald-500' : supportStatus.tone === 'amber' ? 'bg-amber-500' : 'bg-green-500'
            }`} />
          </div>
          <div className="min-w-0">
            <h3 className="truncate font-semibold text-[#173B57]">AI Career Assistant</h3>
            <p className="truncate text-xs text-[#688096]">{supportStatus.detail}</p>
          </div>
        </div>
        <button onClick={() => setIsOpen(false)} className="rounded-lg p-2 transition-colors hover:bg-gray-100">
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="flex items-center justify-between border-b border-[#E8F0F7] bg-white px-4 py-2">
        <p className="min-w-0 truncate text-xs text-[#688096]">AI answers first. Human support joins only when needed.</p>
        <div className="ml-3 flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={handleNewChat}
            title="Open new chat"
            className="rounded-lg p-1.5 text-[#2E63C3] transition-colors hover:bg-[#EEF4FF]"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleDeleteChat}
            title="Delete chat history"
            className="rounded-lg p-1.5 text-rose-600 transition-colors hover:bg-rose-50"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {supportTicket && (
        <div className={`mx-4 mt-3 rounded-2xl border px-3 py-2 text-sm ${supportToneClass(supportStatus.tone)}`}>
          <div className="flex items-center gap-2 font-medium">
            {supportStatus.tone === 'slate' ? <CheckCircle2 className="h-4 w-4" /> : <Headphones className="h-4 w-4" />}
            <span>{supportStatus.label}</span>
          </div>
          <p className="mt-1 text-xs opacity-85">
            {supportTicket.status === 'resolved' || supportTicket.status === 'closed'
              ? 'This support case is resolved. You can request human support again if the issue returns.'
              : supportStatus.detail}
          </p>
        </div>
      )}

      <div className="flex-1 space-y-4 overflow-y-auto bg-[#F8FBFE] p-4">
        {messages.map((message) => (
          <div key={message.id} className={`flex items-end gap-2 ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            {message.role !== 'user' && (
              <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                message.role === 'support'
                  ? 'bg-emerald-100 text-emerald-700'
                  : message.role === 'system'
                  ? 'bg-amber-100 text-amber-700'
                  : 'bg-blue-100 text-blue-700'
              }`}>
                {message.role === 'support' ? <Headphones className="h-4 w-4" /> : message.role === 'system' ? <Clock className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
              </div>
            )}
            <div
              className={`max-w-[82%] rounded-2xl px-4 py-3 shadow-sm ${
                message.role === 'user'
                  ? 'rounded-br-md bg-[#2563EB] text-white'
                  : message.role === 'support'
                  ? 'rounded-bl-md border border-emerald-200 bg-white text-[#173B57]'
                  : message.role === 'system'
                  ? 'mx-auto max-w-[92%] border border-amber-200 bg-amber-50 text-amber-900'
                  : 'rounded-bl-md border border-[#D8E6F2] bg-white text-[#173B57]'
              }`}
            >
              {message.role !== 'user' && (
                <div className={`mb-1 flex items-center gap-2 text-xs ${
                  message.role === 'support' ? 'text-emerald-700' : message.role === 'system' ? 'text-amber-700' : 'text-blue-700'
                }`}>
                  <span>{message.senderName || (message.role === 'support' ? 'Human Support' : message.role === 'system' ? 'Support Update' : 'AI Assistant')}</span>
                  {message.confidence !== undefined && message.role === 'assistant' && (
                    <span className="text-gray-400">confidence {Math.round(message.confidence * 100)}%</span>
                  )}
                </div>
              )}
              <p className="whitespace-pre-line break-words text-sm leading-5">{message.content}</p>
              <div className={`mt-1 text-[11px] ${message.role === 'user' ? 'text-blue-100' : 'text-[#8BA0B3]'}`}>
                {message.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </div>
            </div>
            {message.role === 'user' && (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#DBEAFE] text-xs font-semibold text-[#1D4ED8]">
                {(userProfile.name || 'U').charAt(0).toUpperCase()}
              </div>
            )}
          </div>
        ))}

        {isTyping && (
          <div className="flex justify-start">
            <div className="max-w-[80%] rounded-2xl border border-[#D8E6F2] bg-white p-3 text-gray-800 shadow-sm">
              <div className="flex items-center gap-2 text-sm text-gray-600">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{supportTicket ? 'Updating support case...' : 'Thinking with platform context...'}</span>
              </div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <div className="border-t border-[#E8F0F7] bg-[#EEF4FF] px-4 py-2">
        {pendingEscalation && !supportTicket && (
          <div className="rounded-2xl border border-amber-200 bg-white p-3 shadow-sm">
            <div className="flex items-start gap-2 text-sm text-[#173B57]">
              <UserCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <p>Human Support is available for this question. Create a ticket only if you want a support specialist to review it.</p>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleTalkToHuman}
                disabled={isTyping}
                className="rounded-xl bg-[#2563EB] px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60"
              >
                Yes, connect me
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingEscalation(null);
                  appendAssistantMessage('Okay. I will keep helping here with AI first.', 1);
                }}
                disabled={isTyping}
                className="rounded-xl border border-[#D8E6F2] bg-white px-3 py-2 text-sm font-medium text-[#173B57] transition-colors hover:bg-[#F8FBFE] disabled:opacity-60"
              >
                Continue with AI
              </button>
            </div>
          </div>
        )}
        {isActiveSupportTicket(supportTicket) && (
          <div className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-100 px-3 py-2 text-sm text-emerald-700">
            <UserCircle2 className="h-4 w-4" />
            <span>{supportStatus.label}</span>
          </div>
        )}
      </div>

      {messages.length <= 1 && (
        <div className="bg-white px-4 pb-2">
          <p className="mb-2 text-xs text-gray-600">Try asking:</p>
          <div className="flex flex-wrap gap-2">
            {[
              'Which jobs match my profile?',
              'What is my application status?',
              'How do I get free course access?',
              'How can I improve my CV?',
            ].map((prompt) => (
              <button
                key={prompt}
                onClick={() => handleExampleClick(prompt)}
                className="rounded-full border border-gray-300 bg-gray-100 px-3 py-1 text-xs text-gray-700 transition-colors hover:bg-gray-200"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="border-t border-[#E8F0F7] bg-white p-4">
        <div className="flex gap-2">
          <input
            type="text"
            value={inputValue}
            onChange={(event) => setInputValue(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && handleSendMessage()}
            placeholder={isActiveSupportTicket(supportTicket) ? 'Reply to human support...' : 'Ask me anything...'}
            className="min-w-0 flex-1 rounded-xl border border-[#D8E6F2] px-4 py-2 text-sm outline-none focus:border-[#8DB7DF]"
          />
          <button
            onClick={handleSendMessage}
            disabled={!inputValue.trim() || isTyping}
            className="rounded-xl bg-[#7EA1F2] p-2 text-white transition-colors hover:bg-[#5B7BD5] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
