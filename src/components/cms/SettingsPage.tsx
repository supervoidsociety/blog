import { useEffect, useRef, useState } from 'react';
import Avatar from '../Avatar';
import { animateContentIn, SkeletonRows } from './Loading';
import { SCOPE_INFO, type McpScope } from '../../lib/scopes';
import type { CmsAgentConnection, CmsProfile, CmsSessionInfo, CmsUser } from './types';

type Profile = CmsProfile;

interface NotificationPrefs {
	emailMentions: boolean;
	emailReplies: boolean;
	emailComments: boolean;
	emailLoves: boolean;
	browserEnabled: boolean;
}

type SessionInfo = CmsSessionInfo;

const ROLE_LABEL: Record<Profile['role'], string> = {
	admin: 'Admin',
	editor: 'Editor',
	author: 'Author',
	reader: 'Reader',
};

const STATUS_LABEL: Record<Profile['status'], string> = {
	invited: 'Invited',
	active: 'Active',
	disabled: 'Disabled',
};

function formatDateTime(iso: string): string {
	return new Intl.DateTimeFormat('en-US', {
		day: 'numeric',
		month: 'short',
		year: 'numeric',
		hour: '2-digit',
		minute: '2-digit',
		timeZone: 'Asia/Jakarta',
	}).format(new Date(iso));
}

/** Rough device/browser label from a user-agent string. */
function deviceLabel(userAgent: string): string {
	if (!userAgent) return 'Unknown device';
	const browser = /Edg\//.test(userAgent)
		? 'Edge'
		: /OPR\/|Opera/.test(userAgent)
			? 'Opera'
			: /Firefox\//.test(userAgent)
				? 'Firefox'
				: /Chrome\/|Chromium\//.test(userAgent)
					? 'Chrome'
					: /Safari\//.test(userAgent)
						? 'Safari'
						: 'Another browser';
	const os = /iPhone/.test(userAgent)
		? 'iPhone'
		: /iPad/.test(userAgent)
			? 'iPad'
			: /Android/.test(userAgent)
				? 'Android'
				: /Windows/.test(userAgent)
					? 'Windows'
					: /Mac OS X|Macintosh/.test(userAgent)
						? 'Mac'
						: /Linux/.test(userAgent)
							? 'Linux'
							: 'another device';
	return `${browser} on ${os}`;
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
	const response = await fetch(url, {
		...init,
		headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
	});
	const data = (await response.json().catch(() => ({}))) as T & { error?: string };
	if (!response.ok) throw new Error(data.error ?? 'Request failed. Try again.');
	return data;
}

const inputClass =
	'mt-1.5 min-h-11 w-full rounded-lg border border-[#e3e0d6] bg-white px-3 py-2.5 text-sm text-[#1c1b18] outline-none';

export default function SettingsPage({
	currentUser,
	initialProfile = null,
	initialSessions = null,
	initialAgents = null,
	mcpUrl = '/mcp',
}: {
	currentUser: CmsUser;
	initialProfile?: Profile | null;
	initialSessions?: SessionInfo[] | null;
	initialAgents?: CmsAgentConnection[] | null;
	mcpUrl?: string;
}) {
	const [profile, setProfile] = useState<Profile | null>(initialProfile);
	const [sessions, setSessions] = useState<SessionInfo[] | null>(initialSessions);
	const [agents, setAgents] = useState<CmsAgentConnection[] | null>(initialAgents);
	const [busyAgent, setBusyAgent] = useState<string | null>(null);
	const [copiedMcpUrl, setCopiedMcpUrl] = useState(false);
	const [name, setName] = useState(initialProfile?.name ?? currentUser.name);
	const [bio, setBio] = useState(initialProfile?.bio ?? currentUser.bio);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const [email, setEmail] = useState(initialProfile?.email ?? '');
	const [emailCurrentPassword, setEmailCurrentPassword] = useState('');
	const [savingEmail, setSavingEmail] = useState(false);
	const [resending, setResending] = useState(false);
	const [currentPassword, setCurrentPassword] = useState('');
	const [newPassword, setNewPassword] = useState('');
	const [savingPassword, setSavingPassword] = useState(false);
	const [busySession, setBusySession] = useState<string | null>(null);
	const [resettingPassword, setResettingPassword] = useState(false);
	const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
	const [savingPrefs, setSavingPrefs] = useState(false);

	const sessionsRef = useRef<HTMLUListElement | null>(null);
	const hadSkeleton = useRef(initialSessions === null);

	useEffect(() => {
		if (initialProfile !== null && initialSessions !== null && initialAgents !== null) return;
		api<{ profile: Profile; sessions: SessionInfo[]; agents: CmsAgentConnection[] }>('/api/settings')
			.then((data) => {
				setProfile(data.profile);
				setSessions(data.sessions);
				setAgents(data.agents ?? []);
				setName(data.profile.name);
				setBio(data.profile.bio);
				setEmail(data.profile.email);
			})
			.catch((err: Error) => setError(err.message));
		// Initial props are the server-rendered seed, fixed for this page load.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	useEffect(() => {
		api<{ prefs: NotificationPrefs }>('/api/settings/notifications')
			.then((data) => setPrefs(data.prefs))
			.catch(() => undefined);
	}, []);

	useEffect(() => {
		if (sessions !== null && hadSkeleton.current) {
			hadSkeleton.current = false;
			void animateContentIn(sessionsRef.current);
		}
	}, [sessions]);

	const saveProfile = async () => {
		if (saving) return;
		setSaving(true);
		setError(null);
		setNotice(null);
		try {
			const data = await api<{ profile: Profile }>('/api/settings', {
				method: 'PUT',
				body: JSON.stringify({ name, bio }),
			});
			setProfile(data.profile);
			setNotice('Profile saved.');
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Failed to save the profile.');
		} finally {
			setSaving(false);
		}
	};

	const saveEmail = async () => {
		if (savingEmail) return;
		setSavingEmail(true);
		setError(null);
		setNotice(null);
		try {
			const data = await api<{ profile: Profile; verificationSent: boolean }>(
				'/api/settings/email',
				{
					method: 'POST',
					body: JSON.stringify({ email, currentPassword: emailCurrentPassword }),
				},
			);
			setProfile(data.profile);
			setEmail(data.profile.email);
			setEmailCurrentPassword('');
			setNotice(
				data.verificationSent
					? 'Email saved. Open the verification link we sent to confirm it.'
					: 'Email saved.',
			);
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Failed to save the email.');
		} finally {
			setSavingEmail(false);
		}
	};

	const resendVerification = async () => {
		if (resending) return;
		setResending(true);
		setError(null);
		setNotice(null);
		try {
			await api('/api/settings/resend-verification', { method: 'POST' });
			setNotice('Verification email sent.');
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Failed to send the verification email.');
		} finally {
			setResending(false);
		}
	};

	const savePassword = async () => {
		if (savingPassword) return;
		setSavingPassword(true);
		setError(null);
		setNotice(null);
		try {
			const data = await api<{ profile: Profile }>('/api/settings/password', {
				method: 'POST',
				body: JSON.stringify({ currentPassword, newPassword }),
			});
			setProfile(data.profile);
			setCurrentPassword('');
			setNewPassword('');
			setNotice('Password saved.');
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Failed to save the password.');
		} finally {
			setSavingPassword(false);
		}
	};

	const revokeSession = async (session: SessionInfo) => {
		if (!window.confirm(`End this ${deviceLabel(session.userAgent)} session?`)) return;
		setBusySession(session.id);
		setError(null);
		setNotice(null);
		try {
			await api(`/api/settings/sessions/${session.id}`, { method: 'DELETE' });
			setSessions((current) => current?.filter((item) => item.id !== session.id) ?? current);
			setNotice('That session has been ended.');
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Failed to end the session.');
		} finally {
			setBusySession(null);
		}
	};

	const revokeOthers = async () => {
		if (!window.confirm('Sign out all other sessions? This session stays active.')) return;
		setBusySession('others');
		setError(null);
		setNotice(null);
		try {
			const data = await api<{ revoked: number }>('/api/settings/sessions', { method: 'DELETE' });
			setSessions((current) => current?.filter((item) => item.current) ?? current);
			setNotice(
				data.revoked > 0
					? `${data.revoked} other ${data.revoked === 1 ? 'session has' : 'sessions have'} been ended.`
					: 'No other sessions are active.',
			);
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Failed to end the other sessions.');
		} finally {
			setBusySession(null);
		}
	};

	const sendPasswordReset = async () => {
		if (resettingPassword) return;
		setError(null);
		setNotice(null);
		if (!profile?.email) {
			setError('Add an email address above first, then reset your password.');
			return;
		}
		setResettingPassword(true);
		try {
			await api('/api/auth/forgot-password', {
				method: 'POST',
				body: JSON.stringify({ email: profile.email }),
			});
			setNotice(`Password reset link sent to ${profile.email}.`);
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Failed to send the reset link.');
		} finally {
			setResettingPassword(false);
		}
	};

	const savePrefs = async (next: NotificationPrefs) => {
		setPrefs(next);
		setSavingPrefs(true);
		setError(null);
		try {
			const data = await api<{ prefs: NotificationPrefs }>('/api/settings/notifications', {
				method: 'POST',
				body: JSON.stringify(next),
			});
			setPrefs(data.prefs);
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Failed to save notification settings.');
		} finally {
			setSavingPrefs(false);
		}
	};

	const toggleBrowserNotifications = async (enabled: boolean) => {
		if (!prefs) return;
		if (enabled) {
			if (!('Notification' in window)) {
				setError('This browser does not support notifications.');
				return;
			}
			const permission =
				Notification.permission === 'default'
					? await Notification.requestPermission()
					: Notification.permission;
			if (permission !== 'granted') {
				setError('Notifications are blocked for this site in your browser settings.');
				return;
			}
		}
		void savePrefs({ ...prefs, browserEnabled: enabled });
	};

	const disconnectAgent = async (agent: CmsAgentConnection) => {
		if (!window.confirm(`Disconnect ${agent.clientName}? It will lose access immediately.`)) return;
		setBusyAgent(agent.id);
		setError(null);
		setNotice(null);
		try {
			await api(`/api/settings/agents/${agent.id}`, { method: 'DELETE' });
			setAgents((current) => current?.filter((item) => item.id !== agent.id) ?? current);
			setNotice(`${agent.clientName} disconnected.`);
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Failed to disconnect the agent.');
		} finally {
			setBusyAgent(null);
		}
	};

	const copyMcpUrl = async () => {
		try {
			await navigator.clipboard.writeText(mcpUrl);
			setCopiedMcpUrl(true);
			setTimeout(() => setCopiedMcpUrl(false), 2000);
		} catch {
			// Clipboard unavailable; the URL is visible to copy by hand.
		}
	};

	const otherSessions = sessions?.filter((session) => !session.current) ?? [];

	return (
		<main className="mx-auto w-full max-w-[728px] px-5 pb-24">
			<h1 className="pt-8 text-[40px] font-display leading-[1.15] tracking-[-0.01em] text-[#1c1b18] sm:pt-12 sm:text-[46px]">
				Settings
			</h1>

			{notice && (
				<p role="status" aria-live="polite" className="mt-6 rounded-lg bg-[#e8f0ea] px-4 py-3 text-sm text-[#093a27]">
					{notice}
				</p>
			)}
			{error && (
				<p role="alert" className="mt-6 rounded-lg bg-[#fdf3f1] px-4 py-3 text-sm text-[#8c2b1f]">
					{error}
				</p>
			)}

			<section aria-label="Account" className="mt-10">
				<h2 className="text-xl font-bold text-[#1c1b18]">Account</h2>
				<div className="mt-5 flex items-center gap-4">
					<Avatar name={profile?.name ?? currentUser.name} avatarUrl={profile?.avatarUrl ?? currentUser.avatarUrl} size={64} className="ring-1 ring-[#e3e0d6]" />
					<div className="min-w-0">
						<p className="break-words text-xl font-bold leading-tight text-[#1c1b18]">
							{profile?.name ?? currentUser.name}
						</p>
						<p className="mt-1 break-words font-mono text-[13px] text-[#6f6a61]">
							{profile?.login ?? currentUser.login}
						</p>
					</div>
				</div>
				<dl className="mt-6 divide-y divide-[#f1efe9] border-y border-[#f1efe9] text-sm">
					{profile && (
						<>
							<div className="flex items-center justify-between gap-6 py-3">
								<dt className="text-[#6f6a61]">Role</dt>
								<dd className="font-medium text-[#1c1b18]">{ROLE_LABEL[profile.role]}</dd>
							</div>
							<div className="flex items-center justify-between gap-6 py-3">
								<dt className="text-[#6f6a61]">Status</dt>
								<dd className="font-medium text-[#1c1b18]">
									{STATUS_LABEL[profile.status]}
								</dd>
							</div>
						</>
					)}
					<div className="flex items-center justify-between gap-6 py-3">
						<dt className="text-[#6f6a61]">Sign-in</dt>
						<dd className="font-medium text-[#1c1b18]">
							{profile?.hasGithub && profile?.hasPassword
								? 'GitHub and password'
								: profile?.hasPassword
									? 'Password'
									: 'GitHub'}
						</dd>
					</div>
				</dl>

				<div className="mt-6 grid gap-4">
					<div>
						<label className="block text-sm font-medium text-[#1c1b18]" htmlFor="settings-name">
							Display name
						</label>
						<input
							id="settings-name"
							value={name}
							maxLength={80}
							onChange={(event) => setName(event.target.value)}
							className={inputClass}
						/>
					</div>
					<div>
						<label className="block text-sm font-medium text-[#1c1b18]" htmlFor="settings-bio">
							Bio
						</label>
						<textarea
							id="settings-bio"
							value={bio}
							rows={3}
							maxLength={300}
							onChange={(event) => setBio(event.target.value)}
							placeholder="A sentence or two about you"
							className={`${inputClass} resize-y`}
						/>
					</div>
					<div>
						<button
							type="button"
							disabled={saving || !name.trim()}
							onClick={() => void saveProfile()}
							className="ml-auto block min-h-11 rounded-full bg-[#0c4a32] px-5 text-sm font-medium text-white hover:bg-[#093a27] disabled:opacity-50"
						>
							{saving ? 'Saving…' : 'Save profile'}
						</button>
					</div>
				</div>
			</section>


			<section aria-label="Email" className="mt-12 border-t border-[#f1efe9] pt-8">
				<h2 className="text-xl font-bold text-[#1c1b18]">Email</h2>
				<div className="mt-4 grid gap-4">
					<div>
						<label className="block text-sm font-medium text-[#1c1b18]" htmlFor="settings-email">
							Email address
						</label>
						<input
							id="settings-email"
							type="email"
							autoComplete="email"
							value={email}
							maxLength={254}
							onChange={(event) => setEmail(event.target.value)}
							className={inputClass}
						/>
						{profile?.email && (
							<p className="mt-2">
								<span
									className={`rounded-full px-3 py-1 text-[13px] font-medium ${
										profile.emailVerified
											? 'bg-[#e8f0ea] text-[#093a27]'
											: 'bg-[#fdf3f1] text-[#8c2b1f]'
									}`}
								>
									{profile.emailVerified ? 'Verified' : 'Not verified'}
								</span>
							</p>
						)}
					</div>
					{profile?.hasPassword && (
						<div>
							<label
								className="block text-sm font-medium text-[#1c1b18]"
								htmlFor="settings-email-password"
							>
								Current password
							</label>
							<input
								id="settings-email-password"
								type="password"
								autoComplete="current-password"
								value={emailCurrentPassword}
								maxLength={128}
								onChange={(event) => setEmailCurrentPassword(event.target.value)}
								className={inputClass}
							/>
						</div>
					)}
					<div className="flex flex-wrap items-center justify-end gap-2">
						{profile?.email && !profile.emailVerified && (
							<button
								type="button"
								disabled={resending}
								onClick={() => void resendVerification()}
								className="min-h-11 rounded-full px-5 text-sm font-medium text-[#1c1b18] ring-1 ring-[#e3e0d6] hover:bg-[#faf9f6] disabled:opacity-50"
							>
								{resending ? 'Sending…' : 'Resend verification'}
							</button>
						)}
						<button
							type="button"
							disabled={
								savingEmail ||
								!email.trim() ||
								Boolean(profile?.hasPassword && !emailCurrentPassword)
							}
							onClick={() => void saveEmail()}
							className="min-h-11 rounded-full bg-[#0c4a32] px-5 text-sm font-medium text-white hover:bg-[#093a27] disabled:opacity-50"
						>
							{savingEmail ? 'Saving…' : 'Save email'}
						</button>
					</div>
				</div>
			</section>

			<section aria-label="Password" className="mt-12 border-t border-[#f1efe9] pt-8">
				<h2 className="text-xl font-bold text-[#1c1b18]">Password</h2>
				{profile?.hasPassword ? (
					<div className="mt-4 grid gap-4">
						<div>
							<label
								className="block text-sm font-medium text-[#1c1b18]"
								htmlFor="settings-current-password"
							>
								Current password
							</label>
							<input
								id="settings-current-password"
								type="password"
								autoComplete="current-password"
								value={currentPassword}
								maxLength={128}
								onChange={(event) => setCurrentPassword(event.target.value)}
								className={inputClass}
							/>
						</div>
						<div>
							<label
								className="block text-sm font-medium text-[#1c1b18]"
								htmlFor="settings-new-password"
							>
								New password
							</label>
							<input
								id="settings-new-password"
								type="password"
								autoComplete="new-password"
								value={newPassword}
								maxLength={128}
								onChange={(event) => setNewPassword(event.target.value)}
								className={inputClass}
							/>
						</div>
						<div>
							<button
								type="button"
								disabled={savingPassword || !newPassword || !currentPassword}
								onClick={() => void savePassword()}
								className="ml-auto block min-h-11 rounded-full bg-[#0c4a32] px-5 text-sm font-medium text-white hover:bg-[#093a27] disabled:opacity-50"
							>
								{savingPassword ? 'Saving…' : 'Save password'}
							</button>
						</div>
					</div>
				) : (
					<div className="mt-4">
						<button
							type="button"
							disabled={resettingPassword}
							onClick={() => void sendPasswordReset()}
							className="ml-auto block min-h-11 rounded-full bg-[#0c4a32] px-5 text-sm font-medium text-white hover:bg-[#093a27] disabled:opacity-50"
						>
							{resettingPassword ? 'Sending…' : 'Reset password'}
						</button>
					</div>
				)}
			</section>

			<section aria-label="Notifications" className="mt-12 border-t border-[#f1efe9] pt-8">
				<h2 className="text-xl font-bold text-[#1c1b18]">Notifications</h2>
				{prefs && (
					<div className="mt-2 divide-y divide-[#f1efe9]">
						{(
							[
								['emailMentions', 'Email me when someone mentions me'],
								['emailReplies', 'Email me when someone replies to my comment'],
								['emailComments', 'Email me when someone comments on my story'],
								['emailLoves', 'Email me when someone loves my story'],
							] as [keyof NotificationPrefs, string][]
						).map(([key, label]) => (
							<div key={key} className="flex items-center justify-between gap-6 py-2">
								<p className="text-[15px] text-[#1c1b18]">{label}</p>
								<button
									type="button"
									role="switch"
									aria-checked={prefs[key]}
									aria-label={label}
									disabled={savingPrefs}
									onClick={() => void savePrefs({ ...prefs, [key]: !prefs[key] })}
									className={`relative h-8 w-[52px] shrink-0 rounded-full transition-colors disabled:opacity-50 ${
										prefs[key] ? 'bg-[#0c4a32]' : 'bg-[#e3e0d6]'
									}`}
								>
									<span
										aria-hidden="true"
										className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${
											prefs[key] ? 'left-[24px]' : 'left-1'
										}`}
									/>
								</button>
							</div>
						))}
						<div className="flex items-center justify-between gap-6 py-2">
							<p className="text-[15px] text-[#1c1b18]">
								Browser notifications while this site is open
							</p>
							<button
								type="button"
								role="switch"
								aria-checked={prefs.browserEnabled}
								aria-label="Browser notifications while this site is open"
								disabled={savingPrefs}
								onClick={() => void toggleBrowserNotifications(!prefs.browserEnabled)}
								className={`relative h-8 w-[52px] shrink-0 rounded-full transition-colors disabled:opacity-50 ${
									prefs.browserEnabled ? 'bg-[#0c4a32]' : 'bg-[#e3e0d6]'
								}`}
							>
								<span
									aria-hidden="true"
									className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${
										prefs.browserEnabled ? 'left-[24px]' : 'left-1'
									}`}
								/>
							</button>
						</div>
					</div>
				)}
			</section>

			<section aria-label="Connected agents" className="mt-12 border-t border-[#f1efe9] pt-8">
				<h2 className="text-xl font-bold text-[#1c1b18]">Connected agents</h2>
				<div className="mt-4 flex items-center gap-3 rounded-lg border border-[#e3e0d6] px-4 py-3">
					<div className="min-w-0 flex-1">
						<p className="text-sm text-[#6f6a61]">MCP server</p>
						<code className="block break-all font-mono text-sm text-[#1c1b18]">
							{mcpUrl}
						</code>
					</div>
					<button
						type="button"
						onClick={() => void copyMcpUrl()}
						className="min-h-11 shrink-0 rounded-full px-3 text-sm font-medium text-[#0c4a32] hover:bg-[#e8f0ea]"
					>
						{copiedMcpUrl ? 'Copied' : 'Copy'}
					</button>
				</div>
				<a
					href="/connect"
					className="mt-2 ml-auto flex w-fit min-h-11 items-center rounded-full px-3 text-sm font-medium text-[#0c4a32] hover:bg-[#e8f0ea]"
				>
					How to connect
				</a>

				{agents === null && !error && <SkeletonRows rows={1} label="Loading connected agents" />}
				{agents !== null && agents.length === 0 && (
					<p className="py-6 text-[#6f6a61]">No agents connected.</p>
				)}
				{agents !== null && agents.length > 0 && (
					<ul className="mt-2">
						{agents.map((agent) => (
							<li key={agent.id} className="border-b border-[#f1efe9] py-4">
								<p className="break-words font-bold text-[#1c1b18]">{agent.clientName}</p>
								<div className="mt-1.5 space-y-1 text-[13px]">
									<div className="flex">
										<span className="w-28 shrink-0 text-[#6f6a61]">Access</span>
										<span className="min-w-0">
											{agent.scopes.map((scope) => (
												<span key={scope} className="block font-medium text-[#1c1b18]">
													{SCOPE_INFO[scope as McpScope]?.label ?? scope}
												</span>
											))}
										</span>
									</div>
									<p>
										<span className="inline-block w-28 text-[#6f6a61]">Connected</span>
										<span className="font-mono text-[12px] text-[#1c1b18]">
											{formatDateTime(agent.createdAt)}
										</span>
									</p>
									<p>
										<span className="inline-block w-28 text-[#6f6a61]">Last used</span>
										<span className="font-mono text-[12px] text-[#1c1b18]">
											{agent.lastUsedAt ? formatDateTime(agent.lastUsedAt) : 'Not yet'}
										</span>
									</p>
								</div>
								<button
									type="button"
									disabled={busyAgent !== null}
									onClick={() => void disconnectAgent(agent)}
									className="mt-2 ml-auto block min-h-11 rounded-full px-3 text-sm font-medium text-[#c0392b] hover:bg-[#fdf3f1] disabled:opacity-50"
								>
									{busyAgent === agent.id ? 'Disconnecting…' : 'Disconnect'}
								</button>
							</li>
						))}
					</ul>
				)}
			</section>

			<section aria-label="Active sessions" className="mt-12 border-t border-[#f1efe9] pt-8">
				<h2 className="text-xl font-bold text-[#1c1b18]">Active sessions</h2>
				{otherSessions.length > 0 && (
					<button
						type="button"
						disabled={busySession !== null}
						onClick={() => void revokeOthers()}
						className="mt-4 ml-auto block min-h-11 rounded-full px-4 text-sm font-medium text-[#c0392b] ring-1 ring-[#c0392b] hover:bg-[#fdf3f1] disabled:opacity-50"
					>
						{busySession === 'others' ? 'Ending…' : 'Sign out all other sessions'}
					</button>
				)}

				{sessions === null && !error && <SkeletonRows rows={2} label="Loading sessions" />}
				{sessions !== null && (
					<ul className="mt-4" ref={sessionsRef}>
						{sessions.map((session) => (
							<li key={session.id} className="border-b border-[#f1efe9] py-4">
								<div>
									<div className="min-w-0">
										<p className="font-bold text-[#1c1b18]">
											{deviceLabel(session.userAgent)}
											{session.current && (
												<span className="ml-2 rounded-full bg-[#e8f0ea] px-2.5 py-0.5 text-[13px] font-medium text-[#093a27]">
													This session
												</span>
											)}
										</p>
										<div className="mt-1.5 space-y-1 text-[13px]">
											<p>
												<span className="inline-block w-28 text-[#6f6a61]">Signed in</span>
												<span className="font-mono text-[12px] text-[#1c1b18]">
													{formatDateTime(session.createdAt)}
												</span>
											</p>
											<p>
												<span className="inline-block w-28 text-[#6f6a61]">Last active</span>
												<span className="font-mono text-[12px] text-[#1c1b18]">
													{formatDateTime(session.lastSeenAt)}
												</span>
											</p>
											{session.ip && (
												<p>
													<span className="inline-block w-28 text-[#6f6a61]">IP</span>
													<span className="font-mono text-[12px] text-[#1c1b18]">
														{session.ip}
													</span>
												</p>
											)}
										</div>
									</div>
									{!session.current && (
										<button
											type="button"
											disabled={busySession !== null}
											onClick={() => void revokeSession(session)}
											className="mt-2 ml-auto block min-h-11 rounded-full px-3 text-sm font-medium text-[#c0392b] hover:bg-[#fdf3f1] disabled:opacity-50"
										>
											{busySession === session.id ? 'Ending…' : 'End session'}
										</button>
									)}
								</div>
							</li>
						))}
					</ul>
				)}
			</section>
		</main>
	);
}
