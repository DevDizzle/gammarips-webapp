'use server';

import { headers } from 'next/headers';
import { addEmailSubscriber, unsubscribeEmailAdmin } from '@/lib/firebase-admin';
import { sendServerAdConversions } from '@/lib/ad-conversions';
import { sendNewsletterSignupNotificationEmail } from '@/lib/mailgun';

export async function subscribeEmail(
  email: string,
  attribution?: Record<string, string>,
  eventId?: string
): Promise<{ success: boolean; error?: string }> {
  const normalizedEmail = email.trim().toLowerCase();
  // Validate email format
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(normalizedEmail)) {
    return { success: false, error: 'Invalid email address.' };
  }
  const result = await addEmailSubscriber(normalizedEmail, attribution);
  if (result.success) {
    const reqHeaders = await headers();
    const clientIpAddress =
      reqHeaders.get('x-forwarded-for')?.split(',')[0]?.trim() || undefined;
    const clientUserAgent = reqHeaders.get('user-agent') || undefined;
    await Promise.all([
      sendServerAdConversions({
        eventName: 'Lead',
        eventId: eventId || `email_${Date.now()}`,
        eventSourceUrl: 'https://gammarips.com',
        email: normalizedEmail,
        value: 0,
        currency: 'USD',
        contentName: 'newsletter_signup',
        fbc: attribution?.fbc,
        fbp: attribution?.fbp,
        rdtCid: attribution?.rdt_cid,
        clientIpAddress,
        clientUserAgent,
      }),
      ...(!result.alreadySubscribed
        ? [
            sendNewsletterSignupNotificationEmail({
              email: normalizedEmail,
              attribution,
            }).catch((err) => {
              console.error('subscribeEmail: failed to forward signup notification to owner', err);
            }),
          ]
        : []),
    ]);
  }
  return result.error ? { success: result.success, error: result.error } : { success: result.success };
}

export async function unsubscribeEmail(email: string): Promise<{ success: boolean }> {
  return await unsubscribeEmailAdmin(email);
}
