import { supabase } from './supabase/client';

export type AppNotificationType =
  | 'application_status'
  | 'new_application'
  | 'new_match'
  | 'message'
  | 'reminder'
  | 'interview'
  | 'shortlist'
  | 'verification'
  | 'course';

export interface AppNotification {
  id: string;
  type: AppNotificationType;
  title: string;
  description: string;
  timestamp: string;
  read: boolean;
  icon?: string;
  actionUrl?: string;
  dedupeKey?: string;
}

const buildStorageKey = (userId: string) => `promatchai_notifications_${userId}`;
const buildDeletedStorageKey = (userId: string) => `promatchai_deleted_notifications_${userId}`;

const emitNotificationUpdate = (userId: string) => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('promatchai-notifications-updated', {
        detail: { userId },
      }),
    );
  }
};

export const readNotifications = (userId: string): AppNotification[] => {
  try {
    const stored = localStorage.getItem(buildStorageKey(userId));
    return stored ? JSON.parse(stored) : [];
  } catch (error) {
    console.error('Error reading notifications:', error);
    return [];
  }
};

const readDeletedNotifications = (userId: string): Array<{ id?: string; dedupeKey?: string }> => {
  try {
    const stored = localStorage.getItem(buildDeletedStorageKey(userId));
    return stored ? JSON.parse(stored) : [];
  } catch (error) {
    console.error('Error reading deleted notifications:', error);
    return [];
  }
};

const isDeletedNotification = (
  userId: string,
  notification: Pick<AppNotification, 'id' | 'dedupeKey'>,
) => {
  const deleted = readDeletedNotifications(userId);
  return deleted.some((entry) =>
    (entry.id && entry.id === notification.id) ||
    (entry.dedupeKey && notification.dedupeKey && entry.dedupeKey === notification.dedupeKey),
  );
};

export const recordDeletedNotifications = (
  userId: string,
  notifications: Array<Pick<AppNotification, 'id' | 'dedupeKey'>>,
) => {
  if (!userId || notifications.length === 0) return;
  const current = readDeletedNotifications(userId);
  const next = [
    ...notifications.map((notification) => ({
      id: notification.id,
      dedupeKey: notification.dedupeKey,
    })),
    ...current,
  ].filter((entry, index, entries) =>
    index === entries.findIndex((candidate) =>
      (entry.id && candidate.id === entry.id) ||
      (entry.dedupeKey && candidate.dedupeKey === entry.dedupeKey),
    ),
  );
  localStorage.setItem(buildDeletedStorageKey(userId), JSON.stringify(next.slice(0, 300)));
};

export const fetchNotificationsFromDatabase = async (userId: string): Promise<AppNotification[]> => {
  try {
    if (!userId) return [];
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error || !Array.isArray(data)) return [];

    return data.map((row: any) => ({
      id: row.id,
      type: row.type || 'message',
      title: row.title || 'Notification',
      description: row.message || '',
      timestamp: row.created_at || new Date().toISOString(),
      read: Boolean(row.read_at),
      icon: row.data?.icon || undefined,
      actionUrl: row.data?.actionUrl || undefined,
      dedupeKey: row.data?.dedupeKey || undefined,
    })).filter((notification) => !isDeletedNotification(userId, notification));
  } catch (error) {
    console.warn('Could not fetch notifications from database:', error);
    return [];
  }
};

export const writeNotifications = (userId: string, notifications: AppNotification[]) => {
  try {
    localStorage.setItem(buildStorageKey(userId), JSON.stringify(notifications));
    emitNotificationUpdate(userId);
  } catch (error) {
    console.error('Error writing notifications:', error);
  }
};

const toNotificationRow = (userId: string, notification: AppNotification) => ({
  id: notification.id,
  user_id: userId,
  title: notification.title,
  message: notification.description,
  type: notification.type,
  read_at: notification.read ? notification.timestamp : null,
  data: {
    icon: notification.icon || null,
    actionUrl: notification.actionUrl || null,
    dedupeKey: notification.dedupeKey || null,
  },
  created_at: notification.timestamp,
});

export const syncNotificationsToDatabase = async (userId: string, notifications: AppNotification[]) => {
  try {
    if (!userId || notifications.length === 0) return;
    await supabase
      .from('notifications')
      .upsert(notifications.map((notification) => toNotificationRow(userId, notification)));
  } catch (error) {
    console.warn('Could not sync notifications to database:', error);
  }
};

export const updateNotificationReadState = async (
  userId: string,
  notificationIds: string[],
  read: boolean,
) => {
  try {
    if (!userId || notificationIds.length === 0) return;
    await supabase
      .from('notifications')
      .update({ read_at: read ? new Date().toISOString() : null })
      .in('id', notificationIds)
      .eq('user_id', userId);
  } catch (error) {
    console.warn('Could not update notification read state in database:', error);
  }
};

export const deleteNotificationRows = async (userId: string, notificationIds: string[]) => {
  try {
    if (!userId || notificationIds.length === 0) return;
    await supabase
      .from('notifications')
      .delete()
      .in('id', notificationIds)
      .eq('user_id', userId);
  } catch (error) {
    console.warn('Could not delete notification rows from database:', error);
  }
};

export const addNotification = (
  userId: string | undefined,
  notification: Omit<AppNotification, 'id' | 'timestamp' | 'read'> & { dedupeKey?: string },
) => {
  if (!userId) return;
  if (isDeletedNotification(userId, { id: '', dedupeKey: notification.dedupeKey })) return;

  const existingNotifications = readNotifications(userId);
  const existingMatchingNotification = notification.dedupeKey
    ? existingNotifications.find((entry) => entry.dedupeKey === notification.dedupeKey)
    : undefined;

  const filteredNotifications = notification.dedupeKey
    ? existingNotifications.filter((entry) => entry.dedupeKey !== notification.dedupeKey)
    : existingNotifications;

  const nextNotification: AppNotification = {
    id: existingMatchingNotification?.id || `notif-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: existingMatchingNotification?.timestamp || new Date().toISOString(),
    read: existingMatchingNotification?.read || false,
    ...notification,
  };

  const nextNotifications = [nextNotification, ...filteredNotifications];
  writeNotifications(userId, nextNotifications);
  syncNotificationsToDatabase(userId, [nextNotification]);
};

export const addApplicationSubmittedNotification = (
  userId: string | undefined,
  jobTitle: string,
  companyName: string,
) => {
  addNotification(userId, {
    type: 'application_status',
    title: 'Application submitted',
    description: `Nice work. Your application for ${jobTitle} at ${companyName} has been submitted. You can follow every update in Profile > My Applications.`,
    dedupeKey: `application-submitted-${jobTitle}-${companyName}`,
  });
};

export const addNewApplicantNotification = (
  employerId: string | undefined,
  candidateName: string,
  jobTitle: string,
  candidateEmail?: string,
) => {
  addNotification(employerId, {
    type: 'new_application',
    title: 'New application received',
    description: `${candidateName || 'A candidate'} applied for ${jobTitle}.${candidateEmail ? ` Contact: ${candidateEmail}.` : ''} Review the application in the Applicants tab.`,
    dedupeKey: `new-application-${employerId}-${candidateName}-${jobTitle}`,
  });
};

export const addApplicationStatusNotification = (
  userId: string | undefined,
  status: string,
  jobTitle: string,
  companyName: string,
) => {
  const statusCopy: Record<string, { title: string; descriptionStatus: string }> = {
    submitted: {
      title: 'Application submitted',
      descriptionStatus: `Your application for ${jobTitle} at ${companyName} was submitted successfully. Keep your profile up to date while the employer reviews it.`,
    },
    under_review: {
      title: 'Application under review',
      descriptionStatus: `${companyName} is reviewing your application for ${jobTitle}. This is a good step forward, and we will keep you posted.`,
    },
    shortlisted: {
      title: 'You were shortlisted',
      descriptionStatus: `Great progress. ${companyName} shortlisted you for ${jobTitle}. Keep an eye on your interview and message updates.`,
    },
    interview_scheduled: {
      title: 'Interview stage reached',
      descriptionStatus: `${companyName} moved your application for ${jobTitle} to the interview stage. Review the proposal and respond with the time that works for you.`,
    },
    accepted: {
      title: 'Congratulations! You were selected',
      descriptionStatus: `Congratulations! ${companyName} selected you for ${jobTitle}. This means you successfully reached the final positive outcome for this application. Check your application details for any offer, onboarding, or follow-up instructions.`,
    },
    rejected: {
      title: 'Application update',
      descriptionStatus: `${companyName} did not move forward with your application for ${jobTitle} this time. Keep going, your profile and experience can still match other opportunities.`,
    },
  };
  const copy = statusCopy[status] || {
    title: 'Application updated',
    descriptionStatus: `Your application for ${jobTitle} at ${companyName} was updated. Check Profile > My Applications for the latest details.`,
  };

  addNotification(userId, {
    type: status === 'interview_scheduled' ? 'interview' : 'application_status',
    title: copy.title,
    description: copy.descriptionStatus,
    dedupeKey: `application-status-${status}-${jobTitle}-${companyName}`,
  });
};

export const addShortlistNotification = (
  userId: string | undefined,
  jobTitle: string,
  companyName: string,
) => {
  addNotification(userId, {
    type: 'shortlist',
    title: 'You were shortlisted',
    description: `${companyName} saved your profile for ${jobTitle}.`,
    dedupeKey: `shortlisted-${jobTitle}-${companyName}`,
  });
};

export const addInterviewInvitationNotification = (
  userId: string | undefined,
  jobTitle: string,
  companyName: string,
  details?: {
    proposedAt?: string;
    mode?: string;
    location?: string;
    reason?: string;
  },
) => {
  const dateText = details?.proposedAt
    ? ` Proposed time: ${new Date(details.proposedAt).toLocaleString()}.`
    : '';
  const modeText = details?.mode ? ` Format: ${details.mode.replace(/_/g, ' ')}.` : '';
  const locationText = details?.location ? ` Location/link: ${details.location}.` : '';
  const reasonText = details?.reason ? ` Reason: ${details.reason}` : '';

  addNotification(userId, {
    type: 'interview',
    title: 'Interview invitation',
    description: `${companyName} invited you to interview for ${jobTitle}.${dateText}${modeText}${locationText}${reasonText}`,
    dedupeKey: `interview-${jobTitle}-${companyName}`,
  });
};

export const addInterviewResponseNotification = (
  userId: string | undefined,
  candidateName: string,
  jobTitle: string,
  response: 'accepted' | 'rejected' | 'change_requested',
  details?: {
    requestedAt?: string;
    mode?: string;
    location?: string;
    message?: string;
  },
) => {
  const title =
    response === 'accepted'
      ? 'Interview confirmed'
      : response === 'rejected'
      ? 'Interview declined'
      : 'Interview change requested';
  const scheduleText = details?.requestedAt
    ? ` Requested time: ${new Date(details.requestedAt).toLocaleString()}.`
    : '';
  const modeText = details?.mode ? ` Preferred format: ${details.mode.replace(/_/g, ' ')}.` : '';
  const locationText = details?.location ? ` Details: ${details.location}.` : '';
  const messageText = details?.message ? ` Message: ${details.message}` : '';

  addNotification(userId, {
    type: 'interview',
    title,
    description:
      response === 'accepted'
        ? `${candidateName} accepted the interview proposal for ${jobTitle}.`
        : response === 'rejected'
        ? `${candidateName} declined the interview proposal for ${jobTitle}.${messageText}`
        : `${candidateName} requested a different interview schedule for ${jobTitle}.${scheduleText}${modeText}${locationText}${messageText}`,
    dedupeKey: `interview-response-${response}-${candidateName}-${jobTitle}`,
  });
};

export const queueEmailNotification = (
  recipientEmail: string | undefined,
  subject: string,
  body: string,
) => {
  if (!recipientEmail) return;

  try {
    const stored = localStorage.getItem('promatchai_email_outbox');
    const outbox = stored ? JSON.parse(stored) : [];
    outbox.unshift({
      id: `email-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      recipientEmail,
      subject,
      body,
      status: 'queued',
      createdAt: new Date().toISOString(),
    });
    localStorage.setItem('promatchai_email_outbox', JSON.stringify(outbox));
  } catch (error) {
    console.error('Error queueing email notification:', error);
  }
};

export const addCourseCompletedNotification = (
  userId: string | undefined,
  courseTitle: string,
) => {
  addNotification(userId, {
    type: 'course',
    title: 'Course completed',
    description: `You completed ${courseTitle}. Your profile progress was updated.`,
    dedupeKey: `course-complete-${courseTitle}`,
  });
};

export const addVerificationStatusNotification = (
  userId: string | undefined,
  status: string,
  note?: string,
) => {
  const copy: Record<string, { title: string; description: string }> = {
    submitted: {
      title: 'Verification submitted',
      description: 'Your refugee verification request was submitted. An admin will review it and keep you updated.',
    },
    under_review: {
      title: 'Verification under review',
      description: 'Your verification request is now being reviewed. Thanks for your patience while the team checks the details.',
    },
    additional_info_required: {
      title: 'More information needed',
      description: `Please add the requested details or documents so we can continue your verification.${note ? ` Admin note: ${note}` : ''}`,
    },
    approved: {
      title: 'Verification approved',
      description: 'Good news. Your refugee verification was approved, and free course access is now unlocked where eligible.',
    },
    rejected: {
      title: 'Verification update',
      description: `Your verification request could not be approved yet.${note ? ` Admin note: ${note}` : ' You can review the details and submit updated information.'}`,
    },
  };

  const statusCopy = copy[status] || copy.submitted;
  addNotification(userId, {
    type: 'verification',
    title: statusCopy.title,
    description: statusCopy.description,
    dedupeKey: `verification-${status}-${userId}`,
  });
};

export const addAdminVerificationSubmittedNotification = (
  adminId: string | undefined,
  details: {
    requestId?: string;
    userName?: string;
    refugeeIdNumber?: string;
  },
) => {
  addNotification(adminId, {
    type: 'verification',
    title: 'New refugee verification request',
    description: `${details.userName || 'A refugee user'} submitted a verification request${
      details.refugeeIdNumber ? ` with ID ${details.refugeeIdNumber}` : ''
    }. Review it in Admin Portal > Verifications.`,
    dedupeKey: `admin-verification-submitted-${details.requestId || details.refugeeIdNumber || details.userName || 'new'}`,
  });
};

export const notifyLocalAdminsOfVerificationRequest = (details: {
  requestId?: string;
  userName?: string;
  refugeeIdNumber?: string;
}) => {
  try {
    const queueKey = 'promatchai_admin_verification_notifications';
    const queued = JSON.parse(localStorage.getItem(queueKey) || '[]');
    localStorage.setItem(queueKey, JSON.stringify([
      {
        ...details,
        queuedAt: new Date().toISOString(),
      },
      ...queued.filter((entry: any) =>
        entry.requestId
          ? String(entry.requestId) !== String(details.requestId)
          : String(entry.refugeeIdNumber || '') !== String(details.refugeeIdNumber || ''),
      ),
    ]));

    const storedUsers = localStorage.getItem('promatchai_users');
    const users = storedUsers ? JSON.parse(storedUsers) : [];
    users
      .filter((user: any) => {
        const role = String(user?.role || user?.userType || '').toLowerCase();
        return user?.id && (role === 'admin' || user?.isAdmin || user?.adminRole);
      })
      .forEach((admin: any) => addAdminVerificationSubmittedNotification(String(admin.id), details));
  } catch (error) {
    console.error('Error notifying admins about verification request:', error);
  }
};
