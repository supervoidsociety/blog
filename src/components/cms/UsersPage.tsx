import { useEffect, useRef, useState } from 'react';
import { animateContentIn, SkeletonRows } from './Loading';
import type { CmsBlogUser, CmsUser } from './types';

// User management is three pages, one function each:
// /admin/users (list), /admin/users/new (add), /admin/users/<login> (edit).

type Role = 'admin' | 'editor' | 'author';
type Status = 'invited' | 'active' | 'disabled';

type BlogUser = CmsBlogUser;

const ROLE_LABEL: Record<Role, string> = {
	admin: 'Admin',
	editor: 'Editor',
	author: 'Author',
};

const ROLE_HINT: Record<Role, string> = {
	admin: 'Semua akses, termasuk mengelola pengguna.',
	editor: 'Mengelola semua artikel, tanpa mengelola pengguna.',
	author: 'Menulis dan mengelola artikel sendiri saja.',
};

const STATUS_LABEL: Record<Status, string> = {
	invited: 'Diundang',
	active: 'Aktif',
	disabled: 'Nonaktif',
};

const inputClass =
	'mt-1.5 min-h-11 w-full rounded-lg border border-[#e6e6e6] bg-white px-3 py-2.5 text-sm text-[#242424] outline-none';

async function api<T>(url: string, init?: RequestInit): Promise<T> {
	const response = await fetch(url, {
		...init,
		headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
	});
	const data = (await response.json().catch(() => ({}))) as T & { error?: string };
	if (!response.ok) throw new Error(data.error ?? 'Permintaan gagal. Coba lagi.');
	return data;
}

function Notice({ children }: { children: string }) {
	return (
		<p
			role="status"
			aria-live="polite"
			className="mt-6 rounded-lg bg-[#eef7ee] px-4 py-3 text-sm text-[#156d12]"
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
			href="/admin/users"
			className="inline-flex min-h-11 items-center text-sm font-medium text-[#6b6b6b] hover:text-[#242424]"
		>
			Kembali ke Pengguna
		</a>
	);
}

function RoleChip({ role }: { role: Role }) {
	return (
		<span className="rounded-full bg-[#f2f2f2] px-3 py-1 text-[13px] font-medium text-[#242424]">
			{ROLE_LABEL[role]}
		</span>
	);
}

function StatusChip({ status }: { status: Status }) {
	return (
		<span
			className={`rounded-full px-3 py-1 text-[13px] font-medium ${
				status === 'active' ? 'bg-[#eef7ee] text-[#156d12]' : 'bg-[#f2f2f2] text-[#6b6b6b]'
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
			<div className="flex flex-wrap items-center justify-between gap-4 pt-8 sm:pt-12">
				<h1 className="text-4xl font-bold tracking-tight text-[#242424] sm:text-[42px]">
					Pengguna
				</h1>
				<a
					href="/admin/users/new"
					className="inline-flex min-h-11 items-center rounded-full bg-[#1a8917] px-5 text-sm font-medium text-white hover:bg-[#156d12]"
				>
					Tambah pengguna
				</a>
			</div>
			<p className="mt-3 max-w-xl leading-relaxed text-[#6b6b6b]">
				Siapa saja yang bisa masuk ruang redaksi dan apa yang boleh mereka lakukan.
			</p>

			{notice && <Notice>{notice}</Notice>}
			{error && <ErrorBox>{error}</ErrorBox>}

			{users === null && !error && <SkeletonRows label="Memuat pengguna" />}
			{users !== null && (
				<ul ref={listRef} className="mt-4">
					{users.map((user) => (
						<li key={user.login} className="border-b border-[#f2f2f2] py-5">
							<div className="flex flex-wrap items-center gap-x-4 gap-y-3">
								<img
									src={user.avatarUrl}
									alt=""
									width="44"
									height="44"
									loading="lazy"
									className={`h-11 w-11 rounded-full object-cover ${user.status === 'disabled' ? 'opacity-40 grayscale' : ''}`}
								/>
								<div className="min-w-0 flex-[1_1_170px]">
									<p className="truncate font-bold text-[#242424]">
										{user.name}
										{user.login.toLowerCase() === currentUser.login.toLowerCase() && (
											<span className="ml-2 text-sm font-normal text-[#6b6b6b]">(kamu)</span>
										)}
									</p>
									<p className="truncate text-sm text-[#6b6b6b]">@{user.login}</p>
								</div>
								<RoleChip role={user.role} />
								<StatusChip status={user.status} />
								<a
									href={`/admin/users/${encodeURIComponent(user.login)}`}
									className="flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-[#242424] hover:bg-[#f2f2f2]"
								>
									Edit
								</a>
							</div>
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
			window.location.assign(`/admin/users?ditambah=${encodeURIComponent(data.user.login)}`);
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Pengguna gagal ditambahkan.');
			setAdding(false);
		}
	};

	return (
		<main className="mx-auto w-full max-w-[728px] px-5 pb-24">
			<div className="pt-6 sm:pt-10">
				<BackToUsers />
			</div>
			<h1 className="mt-2 text-4xl font-bold tracking-tight text-[#242424] sm:text-[42px]">
				Tambah pengguna
			</h1>
			<p className="mt-3 max-w-xl leading-relaxed text-[#6b6b6b]">
				Masukkan username GitHub orangnya. Nama dan avatar diambil dari GitHub, lalu dia bisa
				login ke ruang redaksi.
			</p>

			{error && <ErrorBox>{error}</ErrorBox>}

			<div className="mt-8 grid max-w-xl gap-5">
				<div>
					<label className="block text-sm font-medium text-[#242424]" htmlFor="new-user-login">
						Username GitHub
					</label>
					<div className="mt-1.5 flex min-h-11 items-center rounded-lg border border-[#e6e6e6] bg-white px-3 focus-within:border-[#242424]">
						<span className="text-sm text-[#6b6b6b]">@</span>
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
							className="field-inner min-w-0 flex-1 bg-transparent px-1 py-2.5 text-sm outline-none placeholder:text-[#b3b3b1]"
						/>
					</div>
				</div>
				<div>
					<label className="block text-sm font-medium text-[#242424]" htmlFor="new-user-role">
						Peran
					</label>
					<select
						id="new-user-role"
						value={role}
						onChange={(event) => setRole(event.target.value as Role)}
						className={inputClass}
					>
						<option value="author">Author</option>
						<option value="editor">Editor</option>
						<option value="admin">Admin</option>
					</select>
					<p className="mt-1.5 text-[13px] text-[#6b6b6b]">{ROLE_HINT[role]}</p>
				</div>
				<div>
					<button
						type="button"
						disabled={adding || !login.trim()}
						onClick={() => void addUser()}
						className="min-h-11 rounded-full bg-[#1a8917] px-5 text-sm font-medium text-white hover:bg-[#156d12] disabled:opacity-50"
					>
						{adding ? 'Memeriksa GitHub…' : 'Tambah pengguna'}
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
				if (!found) throw new Error('Pengguna tidak ditemukan.');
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
			setError(err instanceof Error ? err.message : 'Permintaan gagal. Coba lagi.');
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
			window.location.assign(`/admin/users?tersimpan=${encodeURIComponent(login)}`);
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
					? `Akses @${login} dinonaktifkan. Sesinya langsung berakhir.`
					: `@${login} aktif lagi.`,
			);
		});

	const remove = () =>
		run(async () => {
			await api(`/api/users/${login}`, { method: 'DELETE' });
			window.location.assign(`/admin/users?dihapus=${encodeURIComponent(login)}`);
		});

	if (!user && !error) {
		return (
			<main className="mx-auto w-full max-w-[728px] px-5 pb-24 pt-8 sm:pt-12">
				<SkeletonRows label="Memuat pengguna" />
			</main>
		);
	}

	if (!user) {
		return (
			<main className="mx-auto w-full max-w-[728px] px-5 pb-24">
				<div className="pt-6 sm:pt-10">
					<BackToUsers />
				</div>
				<h1 className="mt-2 text-3xl font-bold tracking-tight text-[#242424]">
					Pengguna tidak bisa dibuka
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
				<img
					src={user.avatarUrl}
					alt=""
					width="56"
					height="56"
					className={`h-14 w-14 rounded-full object-cover ${user.status === 'disabled' ? 'opacity-40 grayscale' : ''}`}
				/>
				<div className="min-w-0 flex-[1_1_200px]">
					<h1 className="truncate text-3xl font-bold tracking-tight text-[#242424] sm:text-4xl">
						{user.name}
						{isSelf && <span className="ml-2 text-base font-normal text-[#6b6b6b]">(kamu)</span>}
					</h1>
					<p className="truncate text-sm text-[#6b6b6b]">@{user.login}</p>
				</div>
				<RoleChip role={user.role} />
				<StatusChip status={user.status} />
			</div>

			{notice && <Notice>{notice}</Notice>}
			{error && <ErrorBox>{error}</ErrorBox>}

			<div className="mt-8 grid max-w-xl gap-5">
				<div>
					<label className="block text-sm font-medium text-[#242424]" htmlFor="edit-user-name">
						Nama tampil
					</label>
					<input
						id="edit-user-name"
						value={name}
						onChange={(event) => setName(event.target.value)}
						className={inputClass}
					/>
				</div>
				<div>
					<label className="block text-sm font-medium text-[#242424]" htmlFor="edit-user-role">
						Peran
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
					</select>
					<p className="mt-1.5 text-[13px] text-[#6b6b6b]">
						{isSelf ? 'Peranmu sendiri tidak bisa diubah.' : ROLE_HINT[role]}
					</p>
				</div>
				<div>
					<label className="block text-sm font-medium text-[#242424]" htmlFor="edit-user-bio">
						Bio
					</label>
					<textarea
						id="edit-user-bio"
						value={bio}
						rows={3}
						onChange={(event) => setBio(event.target.value)}
						placeholder="Satu-dua kalimat tentang penulis ini…"
						className={`${inputClass} resize-y`}
					/>
				</div>
				<div>
					<button
						type="button"
						disabled={busy || !name.trim()}
						onClick={() => void save()}
						className="min-h-11 rounded-full bg-[#1a8917] px-5 text-sm font-medium text-white hover:bg-[#156d12] disabled:opacity-50"
					>
						{busy ? 'Menyimpan…' : 'Simpan'}
					</button>
				</div>
			</div>

			{!isSelf && (
				<section aria-label="Akses" className="mt-12 max-w-xl border-t border-[#f2f2f2] pt-8">
					<h2 className="text-xl font-bold text-[#242424]">Akses</h2>
					<p className="mt-2 leading-relaxed text-[#6b6b6b]">
						{user.status === 'disabled'
							? 'Pengguna ini sedang nonaktif dan tidak bisa masuk ruang redaksi.'
							: 'Nonaktifkan untuk mencabut akses masuk tanpa menghapus akunnya. Sesinya langsung berakhir.'}
					</p>
					<button
						type="button"
						disabled={busy}
						onClick={() => void toggleStatus()}
						className="mt-4 min-h-11 rounded-full px-5 text-sm font-medium text-[#242424] ring-1 ring-[#242424] hover:bg-[#f2f2f2] disabled:opacity-50"
					>
						{user.status === 'disabled' ? 'Aktifkan lagi' : 'Nonaktifkan'}
					</button>

					<p className="mt-8 leading-relaxed text-[#6b6b6b]">
						Hapus akses selamanya. Artikelnya tetap terbit dan byline-nya tidak berubah.
					</p>
					{confirmDelete ? (
						<div className="mt-4 rounded-lg bg-[#fdf3f1] px-4 py-3">
							<p className="text-sm leading-relaxed text-[#242424]">
								Hapus akses @{user.login} ke ruang redaksi?
							</p>
							<div className="mt-3 flex gap-2">
								<button
									type="button"
									disabled={busy}
									onClick={() => void remove()}
									className="min-h-11 rounded-full bg-[#c0392b] px-4 text-sm font-medium text-white disabled:opacity-50"
								>
									{busy ? 'Menghapus…' : 'Ya, hapus akses'}
								</button>
								<button
									type="button"
									onClick={() => setConfirmDelete(false)}
									className="min-h-11 rounded-full bg-white px-4 text-sm font-medium text-[#242424] ring-1 ring-[#e6e6e6]"
								>
									Batal
								</button>
							</div>
						</div>
					) : (
						<button
							type="button"
							disabled={busy}
							onClick={() => setConfirmDelete(true)}
							className="mt-4 min-h-11 rounded-full px-5 text-sm font-medium text-[#c0392b] ring-1 ring-[#c0392b] hover:bg-[#fdf3f1] disabled:opacity-50"
						>
							Hapus akses
						</button>
					)}
				</section>
			)}
		</main>
	);
}
