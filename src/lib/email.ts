// Transactional email through Resend: address verification and password
// reset. Mark sets RESEND_API_KEY and EMAIL_FROM as Worker secrets in
// the Cloudflare dashboard (EMAIL_FROM like
// "Hengker's Blog <no-reply@hengker.tech>", on a domain verified in
// Resend). Until both exist, emailConfigured() is false and the blog
// behaves as before: accounts are usable and no mail is attempted.

import { cmsEnv, createEmailToken } from './cms';

export function emailConfigured(): boolean {
	return Boolean(cmsEnv.RESEND_API_KEY && cmsEnv.EMAIL_FROM);
}

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

function randomToken(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(32));
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function sendEmail(input: {
	to: string;
	subject: string;
	html: string;
	text: string;
}): Promise<void> {
	const response = await fetch('https://api.resend.com/emails', {
		method: 'POST',
		headers: {
			authorization: `Bearer ${cmsEnv.RESEND_API_KEY}`,
			'content-type': 'application/json',
		},
		body: JSON.stringify({
			from: cmsEnv.EMAIL_FROM,
			to: [input.to],
			subject: input.subject,
			html: input.html,
			text: input.text,
		}),
	});
	if (!response.ok) {
		// Status only: the response body can echo the recipient address.
		throw new Error(`Resend rejected the email (HTTP ${response.status}).`);
	}
}

function layout(heading: string, body: string, buttonLabel: string, url: string, note: string) {
	return {
		html: `<!doctype html>
<html lang="en">
<body style="margin:0;padding:32px 20px;background:#ffffff;font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;color:#1c1b18;">
<div style="max-width:520px;margin:0 auto;">
<p style="font-family:Georgia,serif;font-size:24px;margin:0 0 28px;">Hengker's Blog<span style="color:#0c4a32;">.</span></p>
<h1 style="font-family:Georgia,serif;font-weight:400;font-size:30px;line-height:1.2;margin:0 0 16px;">${heading}</h1>
<p style="font-size:16px;line-height:1.65;margin:0 0 24px;">${body}</p>
<p style="margin:0 0 24px;"><a href="${url}" style="display:inline-block;background:#0c4a32;color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:12px 22px;border-radius:999px;">${buttonLabel}</a></p>
<p style="font-size:14px;line-height:1.6;color:#6f6a61;margin:0;">${note}</p>
</div>
</body>
</html>`,
		text: `${heading}\n\n${body.replace(/<[^>]*>/g, '')}\n\n${buttonLabel}: ${url}\n\n${note}`,
	};
}

const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 60 * 60 * 1000;

/** Verification link, valid 24 hours, single use. */
export async function sendVerificationEmail(
	origin: string,
	user: { login: string; name: string; email: string },
): Promise<void> {
	const token = randomToken();
	await createEmailToken({
		login: user.login,
		purpose: 'verify',
		email: user.email,
		ttlMs: VERIFY_TTL_MS,
		rawToken: token,
	});
	const url = `${origin}/verify-email?token=${encodeURIComponent(token)}`;
	const { html, text } = layout(
		'Verify your email',
		`Hi ${escapeHtml(user.name)}, confirm this email address for your Hengker's Blog account so you can join the comments.`,
		'Verify email',
		url,
		'The link works for 24 hours. If you did not create this account, ignore this email.',
	);
	await sendEmail({ to: user.email, subject: "Verify your email for Hengker's Blog", html, text });
}

/** Password reset link, valid 1 hour, single use. */
export async function sendPasswordResetEmail(
	origin: string,
	user: { login: string; name: string; email: string },
): Promise<void> {
	const token = randomToken();
	await createEmailToken({
		login: user.login,
		purpose: 'reset',
		email: user.email,
		ttlMs: RESET_TTL_MS,
		rawToken: token,
	});
	const url = `${origin}/reset-password?token=${encodeURIComponent(token)}`;
	const { html, text } = layout(
		'Reset your password',
		`Hi ${escapeHtml(user.name)}, choose a new password for your Hengker's Blog account.`,
		'Reset password',
		url,
		'The link works for 1 hour and can be used once. If you did not ask for this, ignore this email and your password stays the same.',
	);
	await sendEmail({ to: user.email, subject: "Reset your Hengker's Blog password", html, text });
}

const NOTIFICATION_VERB = {
	mention: 'mentioned you in a comment',
	reply: 'replied to your comment',
	comment: 'commented on your story',
	love: 'loved your story',
} as const;

/** Email copy of an in-app notification, per the recipient's Settings. */
export async function sendNotificationEmail(
	origin: string,
	recipient: { name: string; email: string },
	notification: {
		type: keyof typeof NOTIFICATION_VERB;
		actor: { name: string };
		post: { slug: string; title: string };
		commentId?: string | null;
	},
): Promise<void> {
	const verb = NOTIFICATION_VERB[notification.type];
	const url = `${origin}/posts/${notification.post.slug}/${
		notification.commentId ? `#comment-${notification.commentId}` : ''
	}`;
	const { html, text } = layout(
		`${notification.actor.name} ${verb}`,
		`On “${escapeHtml(notification.post.title)}”.`,
		'View story',
		url,
		'You get these emails because of your notification settings on Hengker\'s Blog. Change them any time in Settings.',
	);
	await sendEmail({
		to: recipient.email,
		subject: `${notification.actor.name} ${verb} on Hengker's Blog`,
		html,
		text,
	});
}
