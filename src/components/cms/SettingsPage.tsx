import { useEffect, useState } from 'react';
import type { CmsUser } from './ArticleEditor';

interface Profile {
	login: string;
	name: string;
	avatarUrl: string;
	bio: string;
	role: 'admin' | 'editor' | 'author';
	status: 'invited' | 'active' | 'disabled';
}

interface SessionInfo {
	id: string;
	createdAt: string;
	lastSeenAt: string;
	expiresAt: string;
	userAgent: string;
	ip: string;
	current: boolean;
}

const ROLE_LABEL: Record<Profile['role'], string> = {
	admin: 'Admin',
	editor: 'Editor',
	author: 'Author',
};

const STATUS_LABEL: Record<Profile['status'], string> = {
	invited: 'Diundang',
	active: 'Aktif',
	disabled: 'Nonaktif',
};

function formatDateTime(iso: string): string {
	return new Intl.DateTimeFormat('id-ID', {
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
	if (!userAgent) return 'Perangkat tidak dikenal';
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
						: 'Browser lain';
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
							: 'perangkat lain';
	return `${browser} di ${os}`;
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
	const response = await fetch(url, {
		...init,
		headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
	});
	const data = (await response.json().catch(() => ({}))) as T & { error?: string };
	if (!response.ok) throw new Error(data.error ?? 'Permintaan gagal. Coba lagi.');
	return data;
}

const inputClass =
	'mt-1.5 min-h-11 w-full rounded-lg border border-[#e6e6e6] bg-white px-3 py-2.5 text-sm text-[#242424] outline-none';

export default function SettingsPage({ currentUser }: { currentUser: CmsUser }) {
	const [profile, setProfile] = useState<Profile | null>(null);
	const [sessions, setSessions] = useState<SessionInfo[] | null>(null);
	const [name, setName] = useState(currentUser.name);
	const [bio, setBio] = useState(currentUser.bio);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const [busySession, setBusySession] = useState<string | null>(null);

	useEffect(() => {
		api<{ profile: Profile; sessions: SessionInfo[] }>('/api/settings')
			.then((data) => {
				setProfile(data.profile);
				setSessions(data.sessions);
				setName(data.profile.name);
				setBio(data.profile.bio);
			})
			.catch((err: Error) => setError(err.message));
	}, []);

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
			setNotice('Profil tersimpan.');
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Profil gagal disimpan.');
		} finally {
			setSaving(false);
		}
	};

	const revokeSession = async (session: SessionInfo) => {
		if (!window.confirm(`Akhiri sesi ${deviceLabel(session.userAgent)} ini?`)) return;
		setBusySession(session.id);
		setError(null);
		setNotice(null);
		try {
			await api(`/api/settings/sessions/${session.id}`, { method: 'DELETE' });
			setSessions((current) => current?.filter((item) => item.id !== session.id) ?? current);
			setNotice('Sesi itu sudah diakhiri.');
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Sesi gagal diakhiri.');
		} finally {
			setBusySession(null);
		}
	};

	const revokeOthers = async () => {
		if (!window.confirm('Keluar dari semua sesi lain? Sesi yang ini tetap aktif.')) return;
		setBusySession('others');
		setError(null);
		setNotice(null);
		try {
			const data = await api<{ revoked: number }>('/api/settings/sessions', { method: 'DELETE' });
			setSessions((current) => current?.filter((item) => item.current) ?? current);
			setNotice(
				data.revoked > 0
					? `${data.revoked} sesi lain sudah diakhiri.`
					: 'Tidak ada sesi lain yang aktif.',
			);
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Sesi lain gagal diakhiri.');
		} finally {
			setBusySession(null);
		}
	};

	const otherSessions = sessions?.filter((session) => !session.current) ?? [];

	return (
		<main className="mx-auto w-full max-w-[728px] px-5 pb-24">
			<h1 className="pt-8 text-4xl font-bold tracking-tight text-[#242424] sm:pt-12 sm:text-[42px]">
				Pengaturan
			</h1>

			{notice && (
				<p role="status" aria-live="polite" className="mt-6 rounded-lg bg-[#eef7ee] px-4 py-3 text-sm text-[#156d12]">
					{notice}
				</p>
			)}
			{error && (
				<p role="alert" className="mt-6 rounded-lg bg-[#fdf3f1] px-4 py-3 text-sm text-[#8c2b1f]">
					{error}
				</p>
			)}

			<section aria-label="Akun" className="mt-10">
				<h2 className="text-xl font-bold text-[#242424]">Akun</h2>
				<div className="mt-4 flex items-center gap-4">
					<img
						src={profile?.avatarUrl ?? currentUser.avatarUrl}
						alt=""
						width="56"
						height="56"
						className="h-14 w-14 rounded-full object-cover ring-1 ring-[#e6e6e6]"
					/>
					<div className="min-w-0 leading-tight">
						<p className="truncate font-bold text-[#242424]">{profile?.name ?? currentUser.name}</p>
						<p className="truncate text-sm text-[#6b6b6b]">
							@{profile?.login ?? currentUser.login}
							{profile && (
								<>
									, {ROLE_LABEL[profile.role]}, {STATUS_LABEL[profile.status]}
								</>
							)}
						</p>
						<p className="text-sm text-[#6b6b6b]">Masuk dengan GitHub</p>
					</div>
				</div>

				<div className="mt-6 grid gap-4">
					<div>
						<label className="block text-sm font-medium text-[#242424]" htmlFor="settings-name">
							Nama tampil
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
						<label className="block text-sm font-medium text-[#242424]" htmlFor="settings-bio">
							Bio
						</label>
						<textarea
							id="settings-bio"
							value={bio}
							rows={3}
							maxLength={300}
							onChange={(event) => setBio(event.target.value)}
							placeholder="Satu-dua kalimat tentang kamu…"
							className={`${inputClass} resize-y`}
						/>
					</div>
					<div>
						<button
							type="button"
							disabled={saving || !name.trim()}
							onClick={() => void saveProfile()}
							className="min-h-11 rounded-full bg-[#1a8917] px-5 text-sm font-medium text-white hover:bg-[#156d12] disabled:opacity-50"
						>
							{saving ? 'Menyimpan…' : 'Simpan profil'}
						</button>
					</div>
				</div>
			</section>

			<section aria-label="Kata sandi" className="mt-12 border-t border-[#f2f2f2] pt-8">
				<h2 className="text-xl font-bold text-[#242424]">Kata sandi</h2>
				<p className="mt-3 max-w-xl leading-relaxed text-[#6b6b6b]">
					Blog ini tidak punya kata sandi sendiri, karena kamu masuk memakai akun GitHub. Untuk
					mengganti kata sandi, ubah di GitHub. Sesi blog yang sudah aktif tidak ikut berubah,
					akhiri dari daftar sesi di bawah kalau perlu.
				</p>
				<a
					href="https://github.com/settings/security"
					target="_blank"
					rel="noreferrer"
					className="mt-4 inline-flex min-h-11 items-center rounded-full px-5 text-sm font-medium text-[#242424] ring-1 ring-[#242424] hover:bg-[#f2f2f2]"
				>
					Buka pengaturan keamanan GitHub
				</a>
			</section>

			<section aria-label="Sesi aktif" className="mt-12 border-t border-[#f2f2f2] pt-8">
				<div className="flex flex-wrap items-center justify-between gap-3">
					<h2 className="text-xl font-bold text-[#242424]">Sesi aktif</h2>
					{otherSessions.length > 0 && (
						<button
							type="button"
							disabled={busySession !== null}
							onClick={() => void revokeOthers()}
							className="min-h-11 rounded-full px-4 text-sm font-medium text-[#c0392b] hover:bg-[#fdf3f1] disabled:opacity-50"
						>
							{busySession === 'others' ? 'Mengakhiri…' : 'Keluar dari semua sesi lain'}
						</button>
					)}
				</div>
				<p className="mt-3 max-w-xl leading-relaxed text-[#6b6b6b]">
					Browser yang sedang masuk sebagai kamu. Akhiri sesi yang tidak kamu kenali.
				</p>

				{sessions === null && !error && <p className="py-8 text-[#6b6b6b]">Memuat sesi…</p>}
				{sessions !== null && (
					<ul className="mt-4">
						{sessions.map((session) => (
							<li key={session.id} className="border-b border-[#f2f2f2] py-4">
								<div className="flex flex-wrap items-center gap-x-4 gap-y-2">
									<div className="min-w-0 flex-[1_1_220px]">
										<p className="font-bold text-[#242424]">
											{deviceLabel(session.userAgent)}
											{session.current && (
												<span className="ml-2 rounded-full bg-[#eef7ee] px-2.5 py-0.5 text-[13px] font-medium text-[#156d12]">
													Sesi ini
												</span>
											)}
										</p>
										<p className="mt-0.5 text-sm leading-relaxed text-[#6b6b6b]">
											Masuk {formatDateTime(session.createdAt)}, aktif terakhir{' '}
											{formatDateTime(session.lastSeenAt)}
											{session.ip && <>, IP {session.ip}</>}
										</p>
									</div>
									{!session.current && (
										<button
											type="button"
											disabled={busySession !== null}
											onClick={() => void revokeSession(session)}
											className="min-h-11 rounded-full px-3 text-sm font-medium text-[#c0392b] hover:bg-[#fdf3f1] disabled:opacity-50"
										>
											{busySession === session.id ? 'Mengakhiri…' : 'Akhiri sesi'}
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
