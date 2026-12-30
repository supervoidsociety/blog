import { useEffect, useRef, useState } from 'react';
import { animateContentIn, SkeletonRows } from './Loading';
import type { CmsBlogUser, CmsUser } from './types';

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


async function api<T>(url: string, init?: RequestInit): Promise<T> {
	const response = await fetch(url, {
		...init,
		headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
	});
	const data = (await response.json().catch(() => ({}))) as T & { error?: string };
	if (!response.ok) throw new Error(data.error ?? 'Permintaan gagal. Coba lagi.');
	return data;
}

function UserRow({
	user,
	isSelf,
	onChanged,
	onError,
}: {
	user: BlogUser;
	isSelf: boolean;
	onChanged: (user: BlogUser | null, login: string) => void;
	onError: (message: string) => void;
}) {
	const [editing, setEditing] = useState(false);
	const [confirmDelete, setConfirmDelete] = useState(false);
	const [busy, setBusy] = useState(false);
	const [name, setName] = useState(user.name);
	const [bio, setBio] = useState(user.bio);
	const [role, setRole] = useState<Role>(user.role);

	const run = async (action: () => Promise<void>) => {
		setBusy(true);
		try {
			await action();
		} catch (err) {
			onError(err instanceof Error ? err.message : 'Permintaan gagal. Coba lagi.');
		} finally {
			setBusy(false);
		}
	};

	const saveEdit = () =>
		run(async () => {
			const data = await api<{ user: BlogUser }>(`/api/users/${user.login}`, {
				method: 'PUT',
				body: JSON.stringify({ name, bio, role }),
			});
			onChanged(data.user, user.login);
			setEditing(false);
		});

	const toggleStatus = () =>
		run(async () => {
			const next: Status = user.status === 'disabled' ? 'active' : 'disabled';
			const data = await api<{ user: BlogUser }>(`/api/users/${user.login}`, {
				method: 'PUT',
				body: JSON.stringify({ status: next }),
			});
			onChanged(data.user, user.login);
		});

	const remove = () =>
		run(async () => {
			await api(`/api/users/${user.login}`, { method: 'DELETE' });
			onChanged(null, user.login);
		});

	const inputClass =
		'mt-1.5 min-h-11 w-full rounded-lg border border-[#e6e6e6] bg-white px-3 py-2.5 text-sm text-[#242424] outline-none';

	return (
		<li className="border-b border-[#f2f2f2] py-5">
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
						{isSelf && <span className="ml-2 text-sm font-normal text-[#6b6b6b]">(kamu)</span>}
					</p>
					<p className="truncate text-sm text-[#6b6b6b]">
						@{user.login}
					</p>
				</div>
				<span className="rounded-full bg-[#f2f2f2] px-3 py-1 text-[13px] font-medium text-[#242424]">
					{ROLE_LABEL[user.role]}
				</span>
				<span
					className={`rounded-full px-3 py-1 text-[13px] font-medium ${
						user.status === 'active'
							? 'bg-[#eef7ee] text-[#156d12]'
							: user.status === 'invited'
								? 'bg-[#f2f2f2] text-[#6b6b6b]'
								: 'bg-[#f2f2f2] text-[#6b6b6b]'
					}`}
				>
					{STATUS_LABEL[user.status]}
				</span>
				<div className="flex items-center gap-1 text-sm">
					<button
						type="button"
						disabled={busy}
						onClick={() => setEditing(!editing)}
						className="min-h-11 rounded-full px-3 font-medium text-[#242424] hover:bg-[#f2f2f2] disabled:opacity-50"
					>
						Edit
					</button>
					{!isSelf && (
						<button
							type="button"
							disabled={busy}
							onClick={() => void toggleStatus()}
							className="min-h-11 rounded-full px-3 font-medium text-[#242424] hover:bg-[#f2f2f2] disabled:opacity-50"
						>
							{user.status === 'disabled' ? 'Aktifkan' : 'Nonaktifkan'}
						</button>
					)}
					{!isSelf && !confirmDelete && (
						<button
							type="button"
							disabled={busy}
							onClick={() => setConfirmDelete(true)}
							className="min-h-11 rounded-full px-3 font-medium text-[#c0392b] hover:bg-[#fdf3f1] disabled:opacity-50"
						>
							Hapus
						</button>
					)}
				</div>
			</div>

			{confirmDelete && (
				<div className="mt-4 rounded-lg bg-[#fdf3f1] px-4 py-3">
					<p className="text-sm leading-relaxed text-[#242424]">
						Hapus akses @{user.login} ke ruang redaksi? Artikelnya tetap terbit dan byline-nya
						tidak berubah.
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
			)}

			{editing && (
				<div className="mt-4 grid gap-4 rounded-lg bg-[#f9f9f9] p-4 sm:grid-cols-2">
					<div>
						<label className="block text-sm font-medium text-[#242424]" htmlFor={`name-${user.login}`}>
							Nama tampil
						</label>
						<input
							id={`name-${user.login}`}
							value={name}
							onChange={(event) => setName(event.target.value)}
							className={inputClass}
						/>
					</div>
					<div>
						<label className="block text-sm font-medium text-[#242424]" htmlFor={`role-${user.login}`}>
							Peran
						</label>
						<select
							id={`role-${user.login}`}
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
					<div className="sm:col-span-2">
						<label className="block text-sm font-medium text-[#242424]" htmlFor={`bio-${user.login}`}>
							Bio
						</label>
						<textarea
							id={`bio-${user.login}`}
							value={bio}
							rows={2}
							onChange={(event) => setBio(event.target.value)}
							placeholder="Satu-dua kalimat tentang penulis ini…"
							className={`${inputClass} resize-y`}
						/>
					</div>
					<div className="flex gap-2 sm:col-span-2">
						<button
							type="button"
							disabled={busy}
							onClick={() => void saveEdit()}
							className="min-h-11 rounded-full bg-[#1a8917] px-5 text-sm font-medium text-white hover:bg-[#156d12] disabled:opacity-50"
						>
							{busy ? 'Menyimpan…' : 'Simpan'}
						</button>
						<button
							type="button"
							onClick={() => setEditing(false)}
							className="min-h-11 rounded-full px-4 text-sm text-[#6b6b6b] hover:text-[#242424]"
						>
							Batal
						</button>
					</div>
				</div>
			)}
		</li>
	);
}

export default function UsersPage({
	currentUser,
	initialUsers = null,
}: {
	currentUser: CmsUser;
	initialUsers?: BlogUser[] | null;
}) {
	const [users, setUsers] = useState<BlogUser[] | null>(initialUsers);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [login, setLogin] = useState('');
	const [role, setRole] = useState<Role>('author');
	const [adding, setAdding] = useState(false);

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

	const addUser = async () => {
		if (!login.trim() || adding) return;
		setAdding(true);
		setError(null);
		setNotice(null);
		try {
			const data = await api<{ user: BlogUser }>('/api/users', {
				method: 'POST',
				body: JSON.stringify({ login: login.trim(), role }),
			});
			setUsers((current) => [...(current ?? []), data.user]);
			setLogin('');
			setNotice(
				`@${data.user.login} ditambahkan sebagai ${ROLE_LABEL[data.user.role]}. Dia bisa login dengan GitHub sekarang.`,
			);
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Pengguna gagal ditambahkan.');
		} finally {
			setAdding(false);
		}
	};

	const handleChanged = (updated: BlogUser | null, loginChanged: string) => {
		setError(null);
		setUsers((current) => {
			if (!current) return current;
			if (!updated) return current.filter((u) => u.login !== loginChanged);
			return current.map((u) => (u.login === loginChanged ? updated : u));
		});
		setNotice(updated ? `Perubahan @${loginChanged} tersimpan.` : `Akses @${loginChanged} dihapus.`);
	};

	return (
		<main className="mx-auto w-full max-w-[728px] px-5 pb-24">
			<h1 className="pt-8 text-4xl font-bold tracking-tight text-[#242424] sm:pt-12 sm:text-[42px]">
				Pengguna
			</h1>
			<p className="mt-3 max-w-xl leading-relaxed text-[#6b6b6b]">
				Siapa saja yang bisa masuk ruang redaksi dan apa yang boleh mereka lakukan. Perubahan
				berlaku saat itu juga, tanpa deploy.
			</p>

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

			<section aria-label="Tambah pengguna" className="mt-8 rounded-2xl bg-[#f9f9f9] p-5 sm:p-6">
				<h2 className="text-lg font-bold text-[#242424]">Tambah pengguna</h2>
				<div className="mt-4 flex flex-col gap-3 sm:flex-row">
					<div className="min-w-0 flex-1">
						<label className="sr-only" htmlFor="new-user-login">
							Username GitHub
						</label>
						<div className="flex min-h-11 items-center rounded-full border border-[#e6e6e6] bg-white px-4 focus-within:border-[#242424]">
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
						<label className="sr-only" htmlFor="new-user-role">
							Peran
						</label>
						<select
							id="new-user-role"
							value={role}
							onChange={(event) => setRole(event.target.value as Role)}
							className="min-h-11 w-full rounded-full border border-[#e6e6e6] bg-white px-4 py-2.5 text-sm text-[#242424] outline-none sm:w-auto"
						>
							<option value="author">Author</option>
							<option value="editor">Editor</option>
							<option value="admin">Admin</option>
						</select>
					</div>
					<button
						type="button"
						disabled={adding || !login.trim()}
						onClick={() => void addUser()}
						className="min-h-11 shrink-0 rounded-full bg-[#1a8917] px-5 text-sm font-medium text-white hover:bg-[#156d12] disabled:opacity-50"
					>
						{adding ? 'Memeriksa GitHub…' : 'Tambah'}
					</button>
				</div>
				<p className="mt-3 text-[13px] text-[#6b6b6b]">{ROLE_HINT[role]}</p>
			</section>

			<section aria-label="Daftar pengguna" className="mt-6">
				{users === null && !error && <SkeletonRows label="Memuat pengguna" />}
				{users !== null && (
					<ul ref={listRef}>
						{users.map((user) => (
							<UserRow
								key={user.login}
								user={user}
								isSelf={user.login.toLowerCase() === currentUser.login.toLowerCase()}
								onChanged={handleChanged}
								onError={setError}
							/>
						))}
					</ul>
				)}
			</section>
		</main>
	);
}
