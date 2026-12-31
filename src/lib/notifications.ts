// Creating a notification, plus its email copy when the recipient
// opted in for that type in Settings and their email is verified.
// Kept apart from cms.ts so email.ts (which imports cms) stays
// cycle-free.

import {
	createNotification,
	getNotificationPrefs,
	getUserByLogin,
	type NotificationType,
} from './cms';
import { emailConfigured, sendNotificationEmail } from './email';

export async function notify(input: {
	origin: string;
	userLogin: string;
	type: NotificationType;
	actor: { login: string; name: string; avatarUrl: string };
	post: { id: string; slug: string; title: string };
	commentId?: string | null;
}): Promise<void> {
	await createNotification(input);
	if (!emailConfigured()) return;
	if (input.userLogin.toLowerCase() === input.actor.login.toLowerCase()) return;

	const prefs = await getNotificationPrefs(input.userLogin).catch(() => null);
	if (!prefs) return;
	const wanted = {
		mention: prefs.emailMentions,
		reply: prefs.emailReplies,
		comment: prefs.emailComments,
		love: prefs.emailLoves,
	}[input.type];
	if (!wanted) return;

	const recipient = await getUserByLogin(input.userLogin).catch(() => null);
	if (!recipient?.email || !recipient.emailVerified) return;
	await sendNotificationEmail(input.origin, recipient, input).catch((error) => {
		console.error('notification email failed', error);
	});
}
