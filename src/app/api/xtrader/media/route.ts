import { NextRequest } from 'next/server';
import { getFirestore } from 'firebase-admin/firestore';
import { getAdminApp } from '@/lib/firebase-admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MEDIA_ID_RE = /^\d{4}-\d{2}-\d{2}__[a-z0-9_-]+$/;
const MEDIA_COLLECTION = 'xtrader_media';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = (searchParams.get('id') || '').trim();

  if (!MEDIA_ID_RE.test(id)) {
    return new Response('Invalid media id', {
      status: 400,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }

  try {
    const db = getFirestore(getAdminApp());
    const snap = await db.collection(MEDIA_COLLECTION).doc(id).get();
    if (!snap.exists) {
      return new Response('Media not found', {
        status: 404,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }

    const data = snap.data() as
      | { image_b64?: unknown; content_type?: unknown }
      | undefined;
    const rawB64 = typeof data?.image_b64 === 'string' ? data.image_b64.trim() : '';
    if (!rawB64) {
      return new Response('Media content missing', {
        status: 404,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }

    const contentType =
      typeof data?.content_type === 'string' && data.content_type.startsWith('image/')
        ? data.content_type
        : 'image/jpeg';

    const buf = Buffer.from(rawB64, 'base64');
    if (buf.length === 0) {
      return new Response('Invalid media content', {
        status: 404,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }

    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(buf.length),
        'Cache-Control': 'public, max-age=86400, s-maxage=86400',
      },
    });
  } catch (error) {
    console.error(`Failed to serve xtrader media ${id}:`, error);
    return new Response('Internal server error', {
      status: 500,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}
