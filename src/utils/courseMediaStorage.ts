import { supabase, supabaseAnonKey, supabaseUrl } from './supabase/client';
import { apiFetch } from './supabase/api';

export const COURSE_MEDIA_BUCKET = 'course-media';
export const COURSE_MEDIA_URI_PREFIX = `supabase-storage://${COURSE_MEDIA_BUCKET}/`;

const MAX_VIDEO_BYTES = 500 * 1024 * 1024;
const MAX_RESOURCE_BYTES = 50 * 1024 * 1024;

const SUPPORTED_VIDEO_TYPES = new Set([
  'video/mp4',
  'video/webm',
  'video/ogg',
  'video/quicktime',
  'video/x-m4v',
]);

const SUPPORTED_RESOURCE_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'text/plain',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export type CourseMediaType = 'video' | 'resource';

export interface CourseMediaUploadResult {
  name: string;
  path: string;
  url: string;
  type: string;
  size: number;
}

const safeSegment = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96) || 'file';

const extensionFromName = (name: string) => {
  const extension = name.split('.').pop();
  return extension && extension !== name ? `.${safeSegment(extension)}` : '';
};

const ensureSupportedFile = (file: File, mediaType: CourseMediaType) => {
  const maxBytes = mediaType === 'video' ? MAX_VIDEO_BYTES : MAX_RESOURCE_BYTES;
  if (file.size > maxBytes) {
    const maxMb = Math.round(maxBytes / 1024 / 1024);
    throw new Error(`${mediaType === 'video' ? 'Video' : 'Resource'} files must be ${maxMb}MB or smaller.`);
  }

  const extension = extensionFromName(file.name).replace('.', '');
  const isKnownVideoExtension = ['mp4', 'webm', 'ogg', 'ogv', 'mov', 'm4v'].includes(extension);
  if (mediaType === 'video' && file.type && !SUPPORTED_VIDEO_TYPES.has(file.type) && !isKnownVideoExtension) {
    throw new Error('Unsupported video format. Please upload MP4, WebM, OGG, MOV, or M4V.');
  }

  if (mediaType === 'resource' && file.type && !SUPPORTED_RESOURCE_TYPES.has(file.type)) {
    throw new Error('Unsupported resource format. Please upload a PDF, Office document, spreadsheet, CSV, text, or image file.');
  }
};

export const isCourseStorageUrl = (url?: string | null) =>
  Boolean(url?.startsWith(COURSE_MEDIA_URI_PREFIX));

export const getCourseStoragePath = (url?: string | null) =>
  isCourseStorageUrl(url) ? url!.replace(COURSE_MEDIA_URI_PREFIX, '') : '';

export const toCourseStorageUrl = (path?: string | null) =>
  path ? `${COURSE_MEDIA_URI_PREFIX}${path.replace(/^\/+/, '')}` : '';

const isPlayableVideoPath = (path: string) => /\.(mp4|webm|ogg|ogv|mov|m4v)$/i.test(path);

const listStorageFilesRecursive = async (prefix: string): Promise<Array<{ path: string; updatedAt: string }>> => {
  const cleanPrefix = prefix.replace(/^\/+|\/+$/g, '');
  const { data, error } = await supabase.storage
    .from(COURSE_MEDIA_BUCKET)
    .list(cleanPrefix, {
      limit: 100,
      sortBy: { column: 'updated_at', order: 'desc' },
    });

  if (error || !data) return [];

  const entries = await Promise.all(
    data.map(async (entry: any) => {
      const entryPath = `${cleanPrefix}/${entry.name}`.replace(/^\/+/, '');
      const isFolder = !entry.id && !entry.metadata?.size;
      if (isFolder) return listStorageFilesRecursive(entryPath);
      return [{ path: entryPath, updatedAt: entry.updated_at || entry.created_at || '' }];
    }),
  );

  return entries.flat();
};

const findClientSideReplacementMedia = async (
  path: string,
  context?: { courseId?: string | number; lessonId?: string },
) => {
  const parts = path.split('/');
  const pathCourseId = parts[0] === 'courses' ? parts[1] : '';
  const courseId = context?.courseId ? String(context.courseId) : pathCourseId;
  const lessonId = context?.lessonId || (parts[2] === 'videos' || parts[2] === 'resources' ? parts[3] : '');

  if (!courseId) return null;

  const candidatePrefixes = [
    lessonId ? `courses/${courseId}/videos/${lessonId}` : '',
    parts.length > 1 ? parts.slice(0, -1).join('/') : '',
    `courses/${courseId}/videos`,
  ].filter(Boolean);

  const seen = new Set<string>();
  const files: Array<{ path: string; updatedAt: string }> = [];
  for (const prefix of candidatePrefixes) {
    if (seen.has(prefix)) continue;
    seen.add(prefix);
    files.push(...(await listStorageFilesRecursive(prefix)));
  }

  const replacementPath = files
    .filter((file) => isPlayableVideoPath(file.path))
    .sort((left, right) => String(right.updatedAt).localeCompare(String(left.updatedAt)))[0]?.path;

  if (!replacementPath) return null;

  const { data, error } = await supabase.storage
    .from(COURSE_MEDIA_BUCKET)
    .createSignedUrl(replacementPath, 60 * 60);

  if (error || !data?.signedUrl) return null;
  return {
    signedUrl: data.signedUrl,
    storageUrl: toCourseStorageUrl(replacementPath),
  };
};

export const resolveCourseMediaReference = async (
  url?: string | null,
  context?: { courseId?: string | number; lessonId?: string },
): Promise<{ signedUrl: string; storageUrl: string; recovered: boolean }> => {
  if (!url) return { signedUrl: '', storageUrl: '', recovered: false };
  const path = getCourseStoragePath(url);
  if (!path) return { signedUrl: url, storageUrl: url, recovered: false };

  const { data, error } = await supabase.storage
    .from(COURSE_MEDIA_BUCKET)
    .createSignedUrl(path, 60 * 60);

  if (!error && data?.signedUrl) {
    return { signedUrl: data.signedUrl, storageUrl: url, recovered: false };
  }

  const clientReplacement = await findClientSideReplacementMedia(path, context);
  if (clientReplacement) {
    return {
      ...clientReplacement,
      recovered: clientReplacement.storageUrl !== url,
    };
  }

  try {
    const response = await apiFetch('/course-media/signed-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        path,
        courseId: context?.courseId ? String(context.courseId) : undefined,
        lessonId: context?.lessonId,
      }),
    });
    const result = await response.json().catch(() => null);
    if (response.ok && result?.success && result?.signedUrl) {
      const recoveredPath = result.path || path;
      return {
        signedUrl: result.signedUrl,
        storageUrl: toCourseStorageUrl(recoveredPath),
        recovered: Boolean(result.recoveredFromMissingPath || recoveredPath !== path),
      };
    }
    throw new Error(result?.error || error?.message || 'Could not create a secure media playback URL.');
  } catch (fallbackError) {
    if (fallbackError instanceof Error) throw fallbackError;
    throw new Error(error?.message || 'Could not create a secure media playback URL.');
  }
};

export const resolveCourseMediaUrl = async (
  url?: string | null,
  context?: { courseId?: string | number; lessonId?: string },
): Promise<string> => {
  return (await resolveCourseMediaReference(url, context)).signedUrl;
};

export const verifyCourseMediaExists = async (url?: string | null) => {
  const path = getCourseStoragePath(url);
  if (!path) return true;

  const { data, error } = await supabase.storage
    .from(COURSE_MEDIA_BUCKET)
    .createSignedUrl(path, 60);

  if (error || !data?.signedUrl) {
    try {
      const response = await apiFetch('/course-media/signed-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path }),
      });
      const result = await response.json().catch(() => null);
      if (response.ok && result?.success && result?.signedUrl) {
        return true;
      }
      throw new Error(result?.error || error?.message || 'Uploaded media could not be verified in Supabase Storage.');
    } catch (fallbackError) {
      if (fallbackError instanceof Error) throw fallbackError;
      throw new Error(error?.message || 'Uploaded media could not be verified in Supabase Storage.');
    }
  }

  return true;
};

export const uploadCourseMediaFile = async (
  file: File,
  options: {
    courseId: string;
    lessonId?: string;
    mediaType: CourseMediaType;
    onProgress?: (progress: number) => void;
  },
): Promise<CourseMediaUploadResult> => {
  ensureSupportedFile(file, options.mediaType);

  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) {
    throw new Error('Please sign in again before uploading course media.');
  }

  const folder = options.mediaType === 'video' ? 'videos' : 'resources';
  const lessonSegment = options.lessonId ? `${safeSegment(options.lessonId)}/` : '';
  const fileBase = safeSegment(file.name.replace(/\.[^.]+$/, ''));
  const path = `courses/${safeSegment(options.courseId)}/${folder}/${lessonSegment}${Date.now()}-${crypto.randomUUID()}-${fileBase}${extensionFromName(file.name)}`;
  const uploadUrl = `${supabaseUrl}/storage/v1/object/${COURSE_MEDIA_BUCKET}/${encodeURI(path).replace(/#/g, '%23')}`;

  options.onProgress?.(1);

  await new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', uploadUrl);
    request.setRequestHeader('Authorization', `Bearer ${token}`);
    request.setRequestHeader('apikey', supabaseAnonKey);
    request.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    request.setRequestHeader('x-upsert', 'false');

    request.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        options.onProgress?.(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    };

    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        options.onProgress?.(100);
        resolve();
        return;
      }

      let message = `Media upload failed with status ${request.status}.`;
      try {
        const body = JSON.parse(request.responseText);
        message = body.message || body.error || message;
      } catch {
        if (request.responseText) message = request.responseText;
      }
      reject(new Error(message));
    };

    request.onerror = () => reject(new Error('Network error while uploading media.'));
    request.onabort = () => reject(new Error('Media upload was cancelled.'));
    request.send(file);
  });

  const uploadedMedia = {
    name: file.name,
    path,
    url: `${COURSE_MEDIA_URI_PREFIX}${path}`,
    type: file.type || 'application/octet-stream',
    size: file.size,
  };

  await verifyCourseMediaExists(uploadedMedia.url);

  return uploadedMedia;
};
