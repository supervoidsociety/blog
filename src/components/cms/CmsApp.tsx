import { useEffect, useMemo, useRef, useState } from 'react';
import ArticleEditor from './ArticleEditor';
import { animateContentIn, SkeletonEditor, SkeletonRows } from './Loading';
import SettingsPage from './SettingsPage';
import type { Article, CmsInitialData, CmsUser } from './types';
import { UserEditPage, UserNewPage, UsersListPage } from './UsersPage';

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

function LoginScreen({
	configured,
	database,
	error,
}: {
	configured: boolean;
	database: boolean;
	error: string | null;
}) {
	return (
		<main className="mx-auto flex min-h-[calc(100vh-180px)] w-full max-w-[600px] flex-col items-start justify-center px-5 py-16">
<h1 className="text-3xl font-display font-semibold tracking-[-0.01em] text-[#1c1b18]">
				Selamat datang kembali.
			</h1>
			<p className="mt-3 max-w-sm leading-relaxed text-[#6f6a61]">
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
						? 'bg-[#0c4a32] text-white hover:bg-[#093a27]'
						: 'pointer-events-none text-[#b5b0a4] ring-1 ring-[#e3e0d6]'
				}`}
			>
				<svg viewBox="0 0 16 16" width="20" height="20" aria-hidden="true" fill="currentColor">
					<path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.012 8.012 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
				</svg>
				Masuk dengan GitHub
			</a>
			{!configured && (
				<p className="mt-4 text-sm text-[#6f6a61]">
					Login belum aktif karena GitHub OAuth App belum dipasang di server.
				</p>
			)}
		</main>
	);
}

function Dashboard({
	user,
	initialPosts,
	deletedNotice,
}: {
	user: CmsUser;
	initialPosts: Article[] | null;
	deletedNotice: boolean;
}) {
	const [posts, setPosts] = useState<Article[] | null>(initialPosts);
	const [error, setError] = useState<string | null>(null);
	const [query, setQuery] = useState('');
	const [filter, setFilter] = useState<'published' | 'draft'>('published');
	const [deletingId, setDeletingId] = useState<string | null>(null);
	const notice = deletedNotice ? 'Artikel sudah dihapus.' : null;
	const listRef = useRef<HTMLUListElement | null>(null);
	const hadSkeleton = useRef(initialPosts === null);

	useEffect(() => {
		if (initialPosts !== null) return;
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
		// initialPosts is the server-rendered seed, fixed for this page load.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	useEffect(() => {
		if (posts !== null && hadSkeleton.current) {
			hadSkeleton.current = false;
			void animateContentIn(listRef.current);
		}
	}, [posts]);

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
			return `${post.title} ${post.excerpt}`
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
			<main className="mx-auto w-full max-w-[728px] px-5 pb-24">
				<div className="pt-8 sm:pt-12">
					<h1 className="text-4xl font-display font-semibold tracking-[-0.01em] text-[#1c1b18] sm:text-[42px]">Cerita</h1>
					{user.role === 'author' && (
						<p className="mt-2 text-sm text-[#6f6a61]">Kamu hanya melihat ceritamu sendiri.</p>
					)}
					<a
						href="/admin/new"
						className="mt-5 inline-flex min-h-11 items-center rounded-full bg-[#0c4a32] px-5 text-sm font-medium text-white hover:bg-[#093a27]"
					>
						Tulis cerita
					</a>
				</div>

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

				<div className="mt-8 border-b border-[#f1efe9]">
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
										? 'border-[#1c1b18] font-medium text-[#1c1b18]'
										: 'border-transparent text-[#6f6a61] hover:text-[#1c1b18]'
								}`}
							>
								{label}
							</button>
						))}
					</div>
				</div>
				<div className="mt-4">
						<label className="sr-only" htmlFor="stories-search">
							Cari cerita
						</label>
						<input
							id="stories-search"
							value={query}
							onChange={(event) => setQuery(event.target.value)}
							placeholder="Cari judul"
							autoComplete="off"
							className="min-h-11 w-full rounded-full bg-[#faf9f6] px-4 py-2 text-sm outline-none placeholder:text-[#6f6a61] sm:w-72"
						/>
				</div>

				{posts === null && !error && <SkeletonRows label="Memuat cerita" />}

				{posts !== null && visible.length === 0 && (
					<div className="py-16">
						<p className="text-2xl font-display font-semibold tracking-[-0.01em] text-[#1c1b18]">
							{posts.length === 0
								? 'Belum ada cerita.'
								: filter === 'draft'
									? 'Tidak ada draf.'
									: 'Tidak ada yang cocok.'}
						</p>
						<p className="mt-2 max-w-md leading-relaxed text-[#6f6a61]">
							{posts.length === 0
								? 'Tulis cerita pertama, simpan sebagai draf, lalu terbitkan saat sudah siap.'
								: 'Coba kata kunci lain atau pindah tab.'}
						</p>
						{posts.length === 0 && (
							<a
								href="/admin/new"
								className="mt-6 inline-flex min-h-11 items-center rounded-full bg-[#0c4a32] px-5 text-sm font-medium text-white hover:bg-[#093a27]"
							>
								Tulis cerita pertama
							</a>
						)}
					</div>
				)}

				<ul ref={listRef}>
					{visible.map((post) => (
						<li key={post.id} className="border-b border-[#f1efe9] py-6">
							<div className="flex items-start justify-between gap-5 sm:gap-8">
								<div className="min-w-0 flex-1">
									<a
										href={`/admin/edit/${post.id}`}
										className="font-display text-[22px] font-semibold leading-snug tracking-[-0.01em] sm:text-[26px] text-[#1c1b18] hover:underline hover:decoration-[#e3e0d6] hover:underline-offset-4 sm:text-2xl"
									>
										{post.title}
									</a>
									{post.excerpt && (
										<p className="mt-1.5 leading-relaxed text-[#6f6a61]">
											{post.excerpt}
										</p>
									)}
									<p className="mt-2.5 flex flex-wrap gap-x-3 font-mono text-[12px] text-[#6f6a61]">
										<span>{post.status === 'published' ? 'Terbit' : 'Draf'}</span>
										<span>{formatDate(post.pubDate)}</span>
										{user.role !== 'author' && <span>@{post.authorLogin}</span>}
									</p>
									<div className="mt-1 flex items-center gap-1 text-sm">
										<a
											href={`/admin/edit/${post.id}`}
											className="flex min-h-11 items-center rounded-full px-2 font-medium text-[#1c1b18] hover:bg-[#f1efe9]"
										>
											Edit
										</a>
										{post.status === 'published' && (
											<a
												href={`/posts/${post.slug}/`}
												target="_blank"
												rel="noreferrer"
												className="flex min-h-11 items-center rounded-full px-2 font-medium text-[#1c1b18] hover:bg-[#f1efe9]"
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
								{post.imageUrl && (
									<img
										src={post.imageUrl}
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

export default function CmsApp({ initial }: { initial: CmsInitialData }) {
	// State is seeded from the server render; the client only refetches when
	// the server could not provide data (initial field is null).
	const [state, setState] = useState<{
		user: CmsUser | null;
		configured: boolean;
		database: boolean;
	} | null>(() =>
		initial.user || initial.configured || initial.database || initial.path
			? { user: initial.user, configured: initial.configured, database: initial.database }
			: null,
	);
	const [article, setArticle] = useState<Article | null | undefined>(() =>
		initial.article ? initial.article : initial.articleError ? null : undefined,
	);
	const [loadError, setLoadError] = useState<string | null>(initial.articleError);
	const path = initial.path;
	const editMatch = path.match(/^\/admin\/edit\/([^/]+)$/);

	useEffect(() => {
		if (state) return;
		fetch('/api/auth/me')
			.then((response) => response.json())
			.then((data) => setState(data as { user: CmsUser | null; configured: boolean; database: boolean }))
			.catch(() => setState({ user: null, configured: false, database: false }));
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	useEffect(() => {
		if (!state?.user || !editMatch || article !== undefined) return;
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
		// editMatch/article are derived from the URL + server seed once per load.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [state?.user]);

	if (!state) {
		return (
			<main className="mx-auto w-full max-w-[728px] px-5 pb-24 pt-8 sm:pt-12">
				<SkeletonRows label="Memuat ruang redaksi" />
			</main>
		);
	}
	if (!state.user) {
		return (
			<LoginScreen
				configured={state.configured}
				database={state.database}
				error={initial.loginError}
			/>
		);
	}
	const userEditMatch = path.match(/^\/admin\/users\/([^/]+)$/);
	if (path === '/admin/users' || path === '/admin/users/new' || userEditMatch) {
		if (state.user.role !== 'admin') {
			return (
				<main className="mx-auto max-w-[728px] px-5 py-16">
						<h1 className="text-3xl font-display font-semibold tracking-[-0.01em] text-[#1c1b18]">Khusus admin</h1>
						<p className="mt-3 text-[#6f6a61]">
							Halaman pengguna hanya bisa dibuka admin. Peranmu saat ini {state.user.role}.
						</p>
						<a href="/admin" className="mt-6 inline-flex min-h-11 items-center rounded-full bg-[#0c4a32] px-5 text-sm font-medium text-white hover:bg-[#093a27]">
							Kembali ke Cerita
						</a>
				</main>
			);
		}
		if (path === '/admin/users/new') return <UserNewPage />;
		if (userEditMatch) {
			return (
				<UserEditPage
					currentUser={state.user}
					login={decodeURIComponent(userEditMatch[1])}
					initialUser={initial.editedUser}
					initialError={initial.userError}
				/>
			);
		}
		return (
			<UsersListPage
				currentUser={state.user}
				initialUsers={initial.users}
				notice={initial.usersNotice}
			/>
		);
	}
	if (path === '/admin/settings') {
		return (
			<SettingsPage
				currentUser={state.user}
				initialProfile={initial.profile}
				initialSessions={initial.sessions}
			/>
		);
	}
	if (path === '/admin/new') return <ArticleEditor initial={null} user={state.user} />;
	if (editMatch) {
		if (loadError) {
			return (
				<main className="mx-auto max-w-[680px] px-5 py-16">
					<h1 className="text-3xl font-display font-semibold tracking-[-0.01em] text-[#1c1b18]">
						Artikel tidak bisa dibuka
					</h1>
					<p className="mt-3 text-[#6f6a61]">{loadError}</p>
					<a href="/admin" className="mt-6 inline-flex min-h-11 items-center rounded-full bg-[#0c4a32] px-5 text-sm font-medium text-white hover:bg-[#093a27]">
						Kembali ke Cerita
					</a>
				</main>
			);
		}
		if (article === undefined) {
			return (
				<main className="mx-auto w-full max-w-[728px] px-5 pb-24 pt-8 sm:pt-12">
					<SkeletonEditor />
				</main>
			);
		}
		return (
			<ArticleEditor initial={article} user={state.user} savedNotice={initial.savedNotice} />
		);
	}
	return (
		<Dashboard user={state.user} initialPosts={initial.posts} deletedNotice={initial.deletedNotice} />
	);
}
