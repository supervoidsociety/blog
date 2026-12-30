import { useEffect, useMemo, useState } from 'react';
import ArticleEditor, { type Article, type CmsUser } from './ArticleEditor';
import UsersPage from './UsersPage';

const ERROR_MESSAGES: Record<string, string> = {
	'belum-dikonfigurasi':
		'Login GitHub belum dikonfigurasi di server. Pasang GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, dan SESSION_SECRET sebagai secret Worker, lalu coba lagi.',
	'state-tidak-valid': 'Sesi login kedaluwarsa. Coba login lagi.',
	'login-gagal': 'GitHub menolak proses login. Coba lagi sebentar lagi.',
	'akun-tidak-diizinkan':
		'Akun GitHub itu belum ada di daftar pengguna blog ini, jadi akses ruang redaksi ditolak. Minta admin menambahkan username GitHub kamu di halaman Pengguna.',
};

function formatDate(iso: string): string {
	return new Intl.DateTimeFormat('id-ID', {
		day: 'numeric',
		month: 'short',
		year: 'numeric',
		timeZone: 'Asia/Jakarta',
	}).format(new Date(iso));
}

function LoginScreen({ configured, database }: { configured: boolean; database: boolean }) {
	const params = new URLSearchParams(window.location.search);
	const error = params.get('error');
	return (
		<main className="mx-auto flex min-h-[calc(100vh-57px)] w-full max-w-[600px] flex-col items-center justify-center px-5 py-16 text-center">
			<p className="text-[40px] font-extrabold leading-none tracking-[-0.04em] text-[#242424]">
				Hengker
			</p>
			<h1 className="mt-6 text-3xl font-bold tracking-tight text-[#242424]">
				Selamat datang kembali.
			</h1>
			<p className="mt-3 max-w-sm leading-relaxed text-[#6b6b6b]">
				Masuk dengan akun GitHub untuk menulis dan mengelola artikel. Artikel terbit langsung
				tampil di blog, tanpa menunggu deploy.
			</p>
			{error && ERROR_MESSAGES[error] && (
				<p role="alert" className="mt-6 w-full rounded-lg bg-[#fdf3f1] px-4 py-3 text-left text-sm leading-relaxed text-[#8c2b1f]">
					{ERROR_MESSAGES[error]}
				</p>
			)}
			{!database && (
				<p role="alert" className="mt-6 w-full rounded-lg bg-[#fdf3f1] px-4 py-3 text-left text-sm leading-relaxed text-[#8c2b1f]">
					Database artikel belum terhubung ke Worker. Periksa binding D1 bernama DB.
				</p>
			)}
			<a
				href="/api/auth/login"
				aria-disabled={!configured}
				className={`mt-8 inline-flex min-h-11 items-center gap-3 rounded-full px-6 text-[15px] font-medium ${
					configured
						? 'text-[#242424] ring-1 ring-[#242424] hover:bg-[#f2f2f2]'
						: 'pointer-events-none text-[#b3b3b1] ring-1 ring-[#e6e6e6]'
				}`}
			>
				<svg viewBox="0 0 16 16" width="20" height="20" aria-hidden="true" fill="currentColor">
					<path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.012 8.012 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
				</svg>
				Masuk dengan GitHub
			</a>
			{!configured && (
				<p className="mt-4 text-sm text-[#6b6b6b]">
					Login belum aktif karena GitHub OAuth App belum dipasang di server.
				</p>
			)}
		</main>
	);
}

function CmsNav({ user, active }: { user: CmsUser; active: 'stories' | 'users' }) {
	const logout = async () => {
		await fetch('/api/auth/logout', { method: 'POST' });
		window.location.replace('/admin');
	};
	const tabClass = (isActive: boolean) =>
		`flex min-h-11 items-center border-b px-1 text-sm ${
			isActive
				? 'border-[#242424] font-medium text-[#242424]'
				: 'border-transparent text-[#6b6b6b] hover:text-[#242424]'
		}`;
	return (
		<div className="mx-auto w-full max-w-[880px] px-5">
			<div className="flex items-center gap-6 border-b border-[#f2f2f2]">
				<a href="/admin" className={tabClass(active === 'stories')} aria-current={active === 'stories' ? 'page' : undefined}>
					Cerita
				</a>
				{user.role === 'admin' && (
					<a href="/admin/users" className={tabClass(active === 'users')} aria-current={active === 'users' ? 'page' : undefined}>
						Pengguna
					</a>
				)}
				<div className="ml-auto flex items-center gap-2 py-1">
					<img
						src={user.avatarUrl}
						alt=""
						width="28"
						height="28"
						className="h-7 w-7 rounded-full object-cover"
					/>
					<span className="hidden text-sm text-[#242424] sm:inline">
						{user.name}
						<span className="ml-2 rounded-full bg-[#f2f2f2] px-2 py-0.5 text-xs capitalize text-[#6b6b6b]">
							{user.role}
						</span>
					</span>
					<button
						type="button"
						onClick={() => void logout()}
						className="min-h-11 rounded-full px-3 text-sm text-[#6b6b6b] hover:text-[#242424]"
					>
						Keluar
					</button>
				</div>
			</div>
		</div>
	);
}

function Dashboard({ user }: { user: CmsUser }) {
	const [posts, setPosts] = useState<Article[] | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [query, setQuery] = useState('');
	const [filter, setFilter] = useState<'published' | 'draft'>('published');
	const [deletingId, setDeletingId] = useState<string | null>(null);
	const notice = new URLSearchParams(window.location.search).has('terhapus')
		? 'Artikel sudah dihapus.'
		: null;

	useEffect(() => {
		fetch('/api/posts')
			.then(async (response) => {
				const data = (await response.json().catch(() => ({}))) as {
					posts?: Article[];
					error?: string;
				};
				if (!response.ok) throw new Error(data.error ?? 'Daftar artikel gagal dimuat.');
				setPosts(data.posts ?? []);
			})
			.catch((loadError: Error) => setError(loadError.message));
	}, []);

	const counts = useMemo(
		() => ({
			published: posts?.filter((p) => p.status === 'published').length ?? 0,
			draft: posts?.filter((p) => p.status === 'draft').length ?? 0,
		}),
		[posts],
	);

	const visible = useMemo(() => {
		if (!posts) return [];
		const needle = query.trim().toLowerCase();
		return posts.filter((post) => {
			if (post.status !== filter) return false;
			if (!needle) return true;
			return `${post.title} ${post.slug} ${post.description} ${post.tags.join(' ')}`
				.toLowerCase()
				.includes(needle);
		});
	}, [posts, query, filter]);

	const remove = async (post: Article) => {
		if (!window.confirm(`Hapus “${post.title}” selamanya?`)) return;
		setDeletingId(post.id);
		setError(null);
		try {
			const response = await fetch(`/api/posts/${post.id}`, { method: 'DELETE' });
			const data = (await response.json().catch(() => ({}))) as { error?: string };
			if (!response.ok) throw new Error(data.error ?? 'Artikel gagal dihapus.');
			setPosts((current) => current?.filter((item) => item.id !== post.id) ?? current);
		} catch (deleteError) {
			setError(deleteError instanceof Error ? deleteError.message : 'Artikel gagal dihapus.');
		} finally {
			setDeletingId(null);
		}
	};

	return (
		<>
			<CmsNav user={user} active="stories" />
			<main className="mx-auto w-full max-w-[880px] px-5 pb-24">
				<div className="flex flex-wrap items-center justify-between gap-4 pt-8 sm:pt-12">
					<h1 className="text-4xl font-bold tracking-tight text-[#242424] sm:text-[42px]">Cerita</h1>
					<a
						href="/admin/new"
						className="inline-flex min-h-11 items-center rounded-full bg-[#1a8917] px-5 text-sm font-medium text-white hover:bg-[#156d12]"
					>
						Tulis cerita
					</a>
				</div>
				{user.role === 'author' && (
					<p className="mt-2 text-sm text-[#6b6b6b]">Kamu hanya melihat ceritamu sendiri.</p>
				)}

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

				<div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-b border-[#f2f2f2]">
					<div className="flex gap-6" role="tablist" aria-label="Saring status">
						{(
							[
								['published', `Terbit ${counts.published}`],
								['draft', `Draf ${counts.draft}`],
							] as const
						).map(([value, label]) => (
							<button
								key={value}
								type="button"
								role="tab"
								aria-selected={filter === value}
								onClick={() => setFilter(value)}
								className={`min-h-11 border-b px-1 text-sm ${
									filter === value
										? 'border-[#242424] font-medium text-[#242424]'
										: 'border-transparent text-[#6b6b6b] hover:text-[#242424]'
								}`}
							>
								{label}
							</button>
						))}
					</div>
					<div className="pb-2">
						<label className="sr-only" htmlFor="stories-search">
							Cari cerita
						</label>
						<input
							id="stories-search"
							value={query}
							onChange={(event) => setQuery(event.target.value)}
							placeholder="Cari judul…"
							autoComplete="off"
							className="min-h-11 w-48 rounded-full bg-[#f9f9f9] px-4 py-2 text-sm outline-none placeholder:text-[#6b6b6b] focus:ring-2 focus:ring-[#1a8917]"
						/>
					</div>
				</div>

				{posts === null && !error && <p className="py-12 text-[#6b6b6b]">Memuat cerita…</p>}

				{posts !== null && visible.length === 0 && (
					<div className="py-16 text-center">
						<p className="text-2xl font-bold tracking-tight text-[#242424]">
							{posts.length === 0
								? 'Belum ada cerita.'
								: filter === 'draft'
									? 'Tidak ada draf.'
									: 'Tidak ada yang cocok.'}
						</p>
						<p className="mx-auto mt-2 max-w-md leading-relaxed text-[#6b6b6b]">
							{posts.length === 0
								? 'Tulis cerita pertama, simpan sebagai draf, lalu terbitkan saat sudah siap.'
								: 'Coba kata kunci lain atau pindah tab.'}
						</p>
						{posts.length === 0 && (
							<a
								href="/admin/new"
								className="mt-6 inline-flex min-h-11 items-center rounded-full bg-[#1a8917] px-5 text-sm font-medium text-white hover:bg-[#156d12]"
							>
								Tulis cerita pertama
							</a>
						)}
					</div>
				)}

				<ul>
					{visible.map((post) => (
						<li key={post.id} className="border-b border-[#f2f2f2] py-6">
							<div className="flex items-start justify-between gap-5 sm:gap-8">
								<div className="min-w-0 flex-1">
									<a
										href={`/admin/edit/${post.id}`}
										className="text-xl font-bold leading-snug tracking-[-0.01em] text-[#242424] hover:underline hover:decoration-[#e6e6e6] hover:underline-offset-4 sm:text-2xl"
									>
										{post.title}
									</a>
									{post.description && (
										<p className="mt-1.5 line-clamp-2 leading-relaxed text-[#6b6b6b]">
											{post.description}
										</p>
									)}
									<p className="mt-2.5 text-[13px] text-[#6b6b6b]">
										{post.status === 'published' ? 'Terbit' : 'Draf'} · {formatDate(post.pubDate)} ·{' '}
										{post.readingMinutes} mnt baca
										{user.role !== 'author' && <> · @{post.authorLogin}</>}
										{post.tags.length > 0 && <> · {post.tags.join(', ')}</>}
									</p>
									<div className="mt-1 flex items-center gap-1 text-sm">
										<a
											href={`/admin/edit/${post.id}`}
											className="flex min-h-11 items-center rounded-full px-2 font-medium text-[#242424] hover:bg-[#f2f2f2]"
										>
											Edit
										</a>
										{post.status === 'published' && (
											<a
												href={`/blog/${post.slug}/`}
												target="_blank"
												rel="noreferrer"
												className="flex min-h-11 items-center rounded-full px-2 font-medium text-[#242424] hover:bg-[#f2f2f2]"
											>
												Lihat
											</a>
										)}
										<button
											type="button"
											disabled={deletingId === post.id}
											onClick={() => void remove(post)}
											className="min-h-11 rounded-full px-2 font-medium text-[#c0392b] hover:bg-[#fdf3f1] disabled:opacity-50"
										>
											{deletingId === post.id ? 'Menghapus…' : 'Hapus'}
										</button>
									</div>
								</div>
								{post.coverUrl && (
									<img
										src={post.coverUrl}
										alt=""
										width="160"
										height="107"
										loading="lazy"
										className="h-[53px] w-20 shrink-0 rounded object-cover sm:h-[107px] sm:w-40"
									/>
								)}
							</div>
						</li>
					))}
				</ul>
			</main>
		</>
	);
}

export default function CmsApp() {
	const [state, setState] = useState<{
		user: CmsUser | null;
		configured: boolean;
		database: boolean;
	} | null>(null);
	const [article, setArticle] = useState<Article | null | undefined>(undefined);
	const [loadError, setLoadError] = useState<string | null>(null);
	const path = window.location.pathname.replace(/\/$/, '') || '/admin';
	const editMatch = path.match(/^\/admin\/edit\/([^/]+)$/);

	useEffect(() => {
		fetch('/api/auth/me')
			.then((response) => response.json())
			.then((data) => setState(data as { user: CmsUser | null; configured: boolean; database: boolean }))
			.catch(() => setState({ user: null, configured: false, database: false }));
	}, []);

	useEffect(() => {
		if (!state?.user || !editMatch) return;
		fetch(`/api/posts/${editMatch[1]}`)
			.then(async (response) => {
				const data = (await response.json().catch(() => ({}))) as {
					post?: Article;
					error?: string;
				};
				if (!response.ok || !data.post) throw new Error(data.error ?? 'Artikel tidak ditemukan.');
				setArticle(data.post);
			})
			.catch((error: Error) => setLoadError(error.message));
		// editMatch is derived from the URL once per page load.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [state?.user]);

	if (!state) {
		return (
			<main className="mx-auto max-w-[880px] px-5 py-16 text-[#6b6b6b]" role="status">
				Memuat ruang redaksi…
			</main>
		);
	}
	if (!state.user) return <LoginScreen configured={state.configured} database={state.database} />;
	if (path === '/admin/users') {
		if (state.user.role !== 'admin') {
			return (
				<>
					<CmsNav user={state.user} active="stories" />
					<main className="mx-auto max-w-[880px] px-5 py-16">
						<h1 className="text-3xl font-bold tracking-tight text-[#242424]">Khusus admin</h1>
						<p className="mt-3 text-[#6b6b6b]">
							Halaman pengguna hanya bisa dibuka admin. Peranmu saat ini {state.user.role}.
						</p>
						<a href="/admin" className="mt-6 inline-flex min-h-11 items-center rounded-full bg-[#1a8917] px-5 text-sm font-medium text-white hover:bg-[#156d12]">
							Kembali ke Cerita
						</a>
					</main>
				</>
			);
		}
		return (
			<>
				<CmsNav user={state.user} active="users" />
				<UsersPage currentUser={state.user} />
			</>
		);
	}
	if (path === '/admin/new') return <ArticleEditor initial={null} user={state.user} />;
	if (editMatch) {
		if (loadError) {
			return (
				<main className="mx-auto max-w-[680px] px-5 py-16">
					<h1 className="text-3xl font-bold tracking-tight text-[#242424]">
						Artikel tidak bisa dibuka
					</h1>
					<p className="mt-3 text-[#6b6b6b]">{loadError}</p>
					<a href="/admin" className="mt-6 inline-flex min-h-11 items-center rounded-full bg-[#1a8917] px-5 text-sm font-medium text-white hover:bg-[#156d12]">
						Kembali ke Cerita
					</a>
				</main>
			);
		}
		if (article === undefined) {
			return (
				<main className="mx-auto max-w-[880px] px-5 py-16 text-[#6b6b6b]" role="status">
					Memuat editor…
				</main>
			);
		}
		return <ArticleEditor initial={article} user={state.user} />;
	}
	return <Dashboard user={state.user} />;
}
