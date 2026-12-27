import { NextRequest } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { apiOk, apiError } from '@/lib/api-response';
import { createAdminClient } from '@/lib/supabase/admin';
import { uploadMediaToMeta } from '@/lib/whatsapp/client';
import { serverEnv } from '@/lib/env';

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth('inbox:view');
  if (!auth.ok) return auth.response;

  const path = request.nextUrl.searchParams.get('path');
  if (!path) return apiError('Storage path is required', 400);

  const admin = createAdminClient();
  const { data, error } = await admin.storage.from('whatsapp-media').createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) return apiError(error?.message ?? 'Failed to sign media URL', 500);
  return apiOk({ signedUrl: data.signedUrl });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth('inbox:reply');
  if (!auth.ok) return auth.response;

  try {
    const formData = await request.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return apiError('File is required', 400);
    }

    const arrayBuffer = await file.arrayBuffer();
    const storagePath = `${auth.ctx.userId}/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;

    const admin = createAdminClient();
    const { error: uploadErr } = await admin.storage
      .from('whatsapp-media')
      .upload(storagePath, arrayBuffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadErr) {
      return apiError(`Storage upload failed: ${uploadErr.message}`, 500);
    }

    let metaMediaId: string | null = null;
    if (!serverEnv.app.demoMode && serverEnv.whatsapp.accessToken) {
      const metaRes = await uploadMediaToMeta(file, file.type, file.name);
      metaMediaId = metaRes.id;
    } else if (serverEnv.app.demoMode) {
      metaMediaId = `demo_media_${Date.now()}`;
    }

    const { data: signed } = await admin.storage
      .from('whatsapp-media')
      .createSignedUrl(storagePath, 3600);

    return apiOk({
      mediaId: metaMediaId,
      storagePath,
      signedUrl: signed?.signedUrl ?? null,
      mimeType: file.type,
      fileName: file.name,
      fileSize: file.size,
    });
  } catch (err) {
    return apiError(err instanceof Error ? err.message : 'Media upload failed', 500);
  }
}
