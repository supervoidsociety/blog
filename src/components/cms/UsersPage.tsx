import { useEffect, useRef, useState } from 'react';
import Avatar from '../Avatar';
import { animateContentIn, SkeletonRows } from './Loading';
import type { CmsBlogUser, CmsUser } from './types';

// User management is three pages, one function each:
// /dashboard/users (list), /dashboard/users/new (add), /dashboard/users/<login> (edit).

type Role = 'admin' | 'editor' | 'author' | 'reader';
type Status = 'invited' | 'active' | 'disabled';

type BlogUser = CmsBlogUser;

const ROLE_LABEL: Record<Role, string> = {
	admin: 'Admin',
	editor: 'Editor',
	author: 'Author',
	reader: 'Reader',
};

const ROLE_HINT: Record<Role, string> = {
	admin: 'Full access, including managing users.',
	editor: 'Manages all stories, without managing users.',
	author: 'Writes and manages only their own stories.',
	reader: 'Reads, comments, loves, and bookmarks stories.',
};

const STATUS_LABEL: Record<Status, string> = {
	invited: 'Invited',
	active: 'Active',
	disabled: 'Disabled',
};

const inputClass =
	'mt-1.5 min-h-11 w-full rounded-lg border border-[#e3e0d6] bg-white px-3 py-2.5 text-sm text-[#1c1b18] outline-none';

async function api<T>(url: string, init?: RequestInit): Promise<T> {
	const response = await fetch(url, {
		...init,
		headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
	});
	const data = (await response.json().catch(() => ({}))) as T & { error?: string };
	if (!response.ok) throw new Error(data.error ?? 'Request failed. Try again.');
	return data;
}

function Notice({ children }: { children: string }) {
	return (
		<p
			role="status"
			aria-live="polite"
			className="mt-6 rounded-lg bg-[#e8f0ea] px-4 py-3 text-sm text-[#093a27]"
		>
			{children}
		</p>
	);
}

function ErrorBox({ children }: { children: string }) {
	return (
		<p role="alert" className="mt-6 rounded-lg bg-[#fdf3f1] px-4 py-3 text-sm text-[#8c2b1f]">
			{children}
		</p>
	);
}

function BackToUsers() {
	return (
		<a
			href="/dashboard/users"
			className="inline-flex min-h-11 items-center text-sm font-medium text-[#6f6a61] hover:text-[#1c1b18]"
		>
			Back to Users
		</a>
	);
}

function RoleChip({ role }: { role: Role }) {
	return (
		<span className="rounded-full bg-[#f1efe9] px-3 py-1 text-[13px] font-medium text-[#1c1b18]">
			{ROLE_LABEL[role]}
		</span>
	);
}

function StatusChip({ status }: { status: Status }) {
	return (
		<span
			className={`rounded-full px-3 py-1 text-[13px] font-medium ${
				status === 'active' ? 'bg-[#e8f0ea] text-[#093a27]' : 'bg-[#f1efe9] text-[#6f6a61]'
			}`}
		>
			{STATUS_LABEL[status]}
		</span>
	);
}

export function UsersListPage({
	currentUser,
	initialUsers = null,
	notice = null,
}: {
	currentUser: CmsUser;
	initialUsers?: BlogUser[] | null;
	notice?: string | null;
}) {
	const [users, setUsers] = useState<BlogUser[] | null>(initialUsers);
	const [error, setError] = useState<string | null>(null);
	const listRef = useRef<HTMLUListElement | null>(null);
	const hadSkeleton = useRef(initialUsers === null);

	useEffect(() => {
		if (initialUsers !== null) return;
		api<{ users: BlogUser[] }>('/api/users')
			.then((data) => setUsers(data.users))
			.catch((err: Error) => setError(err.message));
		// initialUsers is the server-rendered seed, fixed for this page load.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	useEffect(() => {
		if (users !== null && hadSkeleton.current) {
			hadSkeleton.current = false;
			void animateContentIn(listRef.current);
		}
	}, [users]);

	return (
		<main className="mx-auto w-full max-w-[728px] px-5 pb-24">
			<div className="pt-8 sm:pt-12">
				<h1 className="text-[40px] font-display leading-[1.15] tracking-[-0.01em] text-[#1c1b18] sm:text-[46px]">
					Users
				</h1>
				<a
					href="/dashboard/users/new"
					className="mt-5 ml-auto flex w-fit min-h-11 items-center rounded-full bg-[#171717] px-5 text-sm font-medium text-white hover:bg-[#262626]"
				>
					Add user
				</a>
			</div>

			{notice && <Notice>{notice}</Notice>}
			{error && <ErrorBox>{error}</ErrorBox>}

			{users === null && !error && <SkeletonRows label="Loading users" />}
			{users !== null && (
				<ul ref={listRef} className="mt-4">
					{users.map((user) => (
						<li key={user.login} className="border-b border-[#f1efe9] py-5">
							<div className="flex flex-wrap items-center gap-x-4 gap-y-3">
								<Avatar
									name={user.name}
									avatarUrl={user.avatarUrl}
									size={44}
									className={user.status === 'disabled' ? 'opacity-40 grayscale' : ''}
								/>
								<div className="min-w-0 flex-[1_1_170px]">
									<p className="break-words font-bold text-[#1c1b18]">{user.name}</p>
								</div>
								{user.login.toLowerCase() === currentUser.login.toLowerCase() && (
									<span className="rounded-full bg-[#e8f0ea] px-3 py-1 text-[13px] font-medium text-[#093a27]">
										You
									</span>
								)}
								<RoleChip role={user.role} />
								<StatusChip status={user.status} />
							</div>
							<a
								href={`/dashboard/users/${encodeURIComponent(user.login)}`}
								className="mt-2 ml-auto flex w-fit min-h-11 items-center rounded-full px-3 text-sm font-medium text-[#1c1b18] hover:bg-[#f1efe9]"
							>
								Edit
							</a>
						</li>
					))}
				</ul>
			)}
		</main>
	);
}

export function UserNewPage() {
	const [login, setLogin] = useState('');
	const [role, setRole] = useState<Role>('author');
	const [adding, setAdding] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const addUser = async () => {
		if (!login.trim() || adding) return;
		setAdding(true);
		setError(null);
		try {
			const data = await api<{ user: BlogUser }>('/api/users', {
				method: 'POST',
				body: JSON.stringify({ login: login.trim(), role }),
			});
			window.location.assign(`/dashboard/users?added=${encodeURIComponent(data.user.login)}`);
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Failed to add the user.');
			setAdding(false);
		}
	};

	return (
		<main className="mx-auto w-full max-w-[728px] px-5 pb-24">
			<div className="pt-6 sm:pt-10">
				<BackToUsers />
			</div>
			<h1 className="mt-2 text-[40px] font-display leading-[1.15] tracking-[-0.01em] text-[#1c1b18] sm:text-[46px]">
				Add user
			</h1>

			{error && <ErrorBox>{error}</ErrorBox>}

			<div className="mt-8 grid max-w-xl gap-5">
				<div>
					<label className="block text-sm font-medium text-[#1c1b18]" htmlFor="new-user-login">
						GitHub username
					</label>
					<div className="mt-1.5 flex min-h-11 items-center rounded-lg border border-[#e3e0d6] bg-white px-3 focus-within:border-[#1c1b18]">
						<span className="text-sm text-[#6f6a61]">@</span>
						<input
							id="new-user-login"
							value={login}
							spellCheck={false}
							autoComplete="off"
							onChange={(event) => setLogin(event.target.value)}
							onKeyDown={(event) => {
								if (event.key === 'Enter') void addUser();
							}}
							placeholder="username-github"
							className="field-inner min-w-0 flex-1 bg-transparent px-1 py-2.5 text-sm outline-none placeholder:text-[#b5b0a4]"
						/>
					</div>
				</div>
				<div>
					<label className="block text-sm font-medium text-[#1c1b18]" htmlFor="new-user-role">
						Role
					</label>
					<select
						id="new-user-role"
						value={role}
						onChange={(event) => setRole(event.target.value as Role)}
						className={inputClass}
					>
						<option value="reader">Reader</option>
						<option value="author">Author</option>
						<option value="editor">Editor</option>
						<option value="admin">Admin</option>
					</select>
					<p className="mt-1.5 text-[13px] text-[#6f6a61]">{ROLE_HINT[role]}</p>
				</div>
				<div>
					<button
						type="button"
						disabled={adding || !login.trim()}
						onClick={() => void addUser()}
						className="ml-auto block min-h-11 rounded-full bg-[#0c4a32] px-5 text-sm font-medium text-white hover:bg-[#093a27] disabled:opacity-50"
					>
						{adding ? 'Checking GitHub…' : 'Add user'}
					</button>
				</div>
			</div>
		</main>
	);
}

export function UserEditPage({
	currentUser,
	login,
	initialUser = null,
	initialError = null,
}: {
	currentUser: CmsUser;
	login: string;
	initialUser?: BlogUser | null;
	initialError?: string | null;
}) {
	const [user, setUser] = useState<BlogUser | null>(initialUser);
	const [error, setError] = useState<string | null>(initialError);
	const [notice, setNotice] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [confirmDelete, setConfirmDelete] = useState(false);
	const [name, setName] = useState(initialUser?.name ?? '');
	const [bio, setBio] = useState(initialUser?.bio ?? '');
	const [role, setRole] = useState<Role>(initialUser?.role ?? 'author');
	const isSelf = login.toLowerCase() === currentUser.login.toLowerCase();

	useEffect(() => {
		if (initialUser !== null || initialError !== null) return;
		api<{ users: BlogUser[] }>('/api/users')
			.then((data) => {
				const found = data.users.find((u) => u.login.toLowerCase() === login.toLowerCase());
				if (!found) throw new Error('User not found.');
				setUser(found);
				setName(found.name);
				setBio(found.bio);
				setRole(found.role);
			})
			.catch((err: Error) => setError(err.message));
		// Server seed is fixed for this page load.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	const run = async (action: () => Promise<void>) => {
		setBusy(true);
		setError(null);
		setNotice(null);
		try {
			await action();
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Request failed. Try again.');
		} finally {
			setBusy(false);
		}
	};

	const save = () =>
		run(async () => {
			await api<{ user: BlogUser }>(`/api/users/${login}`, {
				method: 'PUT',
				body: JSON.stringify({ name, bio, role }),
			});
			window.location.assign(`/dashboard/users?saved=${encodeURIComponent(login)}`);
		});

	const toggleStatus = () =>
		run(async () => {
			if (!user) return;
			const next: Status = user.status === 'disabled' ? 'active' : 'disabled';
			const data = await api<{ user: BlogUser }>(`/api/users/${login}`, {
				method: 'PUT',
				body: JSON.stringify({ status: next }),
			});
			setUser(data.user);
			setNotice(
				next === 'disabled'
					? `Access for @${login} has been disabled. Their session ends immediately.`
					: `@${login} is active again.`,
			);
		});

	const remove = () =>
		run(async () => {
			await api(`/api/users/${login}`, { method: 'DELETE' });
			window.location.assign(`/dashboard/users?removed=${encodeURIComponent(login)}`);
		});

	if (!user && !error) {
		return (
			<main className="mx-auto w-full max-w-[728px] px-5 pb-24 pt-8 sm:pt-12">
				<SkeletonRows label="Loading users" />
			</main>
		);
	}

	if (!user) {
		return (
			<main className="mx-auto w-full max-w-[728px] px-5 pb-24">
				<div className="pt-6 sm:pt-10">
					<BackToUsers />
				</div>
				<h1 className="mt-2 text-[34px] font-display leading-[1.15] tracking-[-0.01em] text-[#1c1b18]">
					This user can't be opened
				</h1>
				{error && <ErrorBox>{error}</ErrorBox>}
			</main>
		);
	}

	return (
		<main className="mx-auto w-full max-w-[728px] px-5 pb-24">
			<div className="pt-6 sm:pt-10">
				<BackToUsers />
			</div>
			<div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-3">
				<Avatar
					name={user.name}
					avatarUrl={user.avatarUrl}
					size={56}
					className={user.status === 'disabled' ? 'opacity-40 grayscale' : ''}
				/>
				<div className="min-w-0 flex-[1_1_200px]">
					<h1 className="break-words text-[34px] font-display leading-[1.15] tracking-[-0.01em] text-[#1c1b18] sm:text-[40px]">
						{user.name}
					</h1>
				</div>
				{isSelf && (
					<span className="rounded-full bg-[#e8f0ea] px-3 py-1 text-[13px] font-medium text-[#093a27]">
						You
					</span>
				)}
				<RoleChip role={user.role} />
				<StatusChip status={user.status} />
			</div>

			{notice && <Notice>{notice}</Notice>}
			{error && <ErrorBox>{error}</ErrorBox>}

			{user.email && (
				<div className="mt-6 text-sm">
					<p className="text-[#6f6a61]">Email</p>
					<p className="mt-0.5 break-all font-medium text-[#1c1b18]">{user.email}</p>
				</div>
			)}

			<div className="mt-8 grid max-w-xl gap-5">
				<div>
					<label className="block text-sm font-medium text-[#1c1b18]" htmlFor="edit-user-name">
						Display name
					</label>
					<input
						id="edit-user-name"
						value={name}
						onChange={(event) => setName(event.target.value)}
						className={inputClass}
					/>
				</div>
				<div>
					<label className="block text-sm font-medium text-[#1c1b18]" htmlFor="edit-user-role">
						Role
					</label>
					<select
						id="edit-user-role"
						value={role}
						disabled={isSelf}
						onChange={(event) => setRole(event.target.value as Role)}
						className={`${inputClass} disabled:opacity-50`}
					>
						<option value="admin">Admin</option>
						<option value="editor">Editor</option>
						<option value="author">Author</option>
						<option value="reader">Reader</option>
					</select>
					<p className="mt-1.5 text-[13px] text-[#6f6a61]">
						{isSelf ? "You can't change your own role." : ROLE_HINT[role]}
					</p>
				</div>
				<div>
					<label className="block text-sm font-medium text-[#1c1b18]" htmlFor="edit-user-bio">
						Bio
					</label>
					<textarea
						id="edit-user-bio"
						value={bio}
						rows={3}
						onChange={(event) => setBio(event.target.value)}
						placeholder="A sentence or two about this author"
						className={`${inputClass} resize-y`}
					/>
				</div>
				<div>
					<button
						type="button"
						disabled={busy || !name.trim()}
						onClick={() => void save()}
						className="ml-auto block min-h-11 rounded-full bg-[#0c4a32] px-5 text-sm font-medium text-white hover:bg-[#093a27] disabled:opacity-50"
					>
						{busy ? 'Saving…' : 'Save'}
					</button>
				</div>
			</div>

			{!isSelf && (
				<section aria-label="Access" className="mt-12 max-w-xl border-t border-[#f1efe9] pt-8">
					<h2 className="text-xl font-bold text-[#1c1b18]">Access</h2>
					<p className="mt-2 leading-relaxed text-[#6f6a61]">
						{user.status === 'disabled'
							? "This user is disabled and can't sign in to the newsroom."
							: 'Disable to revoke sign-in access without deleting their account. Their session ends immediately.'}
					</p>
					<button
						type="button"
						disabled={busy}
						onClick={() => void toggleStatus()}
						className="mt-4 ml-auto block min-h-11 rounded-full px-5 text-sm font-medium text-[#1c1b18] ring-1 ring-[#1c1b18] hover:bg-[#f1efe9] disabled:opacity-50"
					>
						{user.status === 'disabled' ? 'Enable again' : 'Disable'}
					</button>

					<p className="mt-8 leading-relaxed text-[#6f6a61]">
						Remove access permanently. Their stories stay published and their byline doesn't change.
					</p>
					{confirmDelete ? (
						<div className="mt-4 rounded-lg bg-[#fdf3f1] px-4 py-3">
							<p className="text-sm leading-relaxed text-[#1c1b18]">
								Remove @{user.login}'s access to the newsroom?
							</p>
							<div className="mt-3 flex justify-end gap-2">
								<button
									type="button"
									disabled={busy}
									onClick={() => void remove()}
									className="min-h-11 rounded-full bg-[#c0392b] px-4 text-sm font-medium text-white disabled:opacity-50"
								>
									{busy ? 'Deleting…' : 'Yes, remove access'}
								</button>
								<button
									type="button"
									onClick={() => setConfirmDelete(false)}
									className="min-h-11 rounded-full bg-white px-4 text-sm font-medium text-[#1c1b18] ring-1 ring-[#e3e0d6]"
								>
									Cancel
								</button>
							</div>
						</div>
					) : (
						<button
							type="button"
							disabled={busy}
							onClick={() => setConfirmDelete(true)}
							className="mt-4 ml-auto block min-h-11 rounded-full px-5 text-sm font-medium text-[#c0392b] ring-1 ring-[#c0392b] hover:bg-[#fdf3f1] disabled:opacity-50"
						>
							Remove access
						</button>
					)}
				</section>
			)}
		</main>
	);
}
