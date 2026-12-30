import { useEffect, useMemo, useState } from 'react';
import ArticleEditor, { type Article } from './ArticleEditor';

interface SessionUser {
	login: string;
	name: string;
	avatarUrl: string;
}

const ERROR_MESSAGES: Record<string, string> = {
	'belum-dikonfigurasi':
		'Login GitHub belum dikonfigurasi di server. Pasang GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, dan SESSION_SECRET sebagai secret Worker, lalu coba lagi.',
	'state-tidak-valid': 'Sesi login kedaluwarsa. Coba login lagi.',
	'login-gagal': 'GitHub menolak proses login. Coba lagi sebentar lagi.',
	'akun-tidak-diizinkan':
		'Akun GitHub itu tidak ada di daftar penulis blog ini, jadi akses CMS ditolak.',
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
		<main className="mx-auto flex min-h-[70vh] w-full max-w-xl flex-col justify-center px-5 py-16">
			<p className="font-serif text-lg italic text-[#b33a2b]">Ruang redaksi</p>
			<h1 className="mt-2 font-serif text-5xl font-medium leading-[1.05] text-[#171512]">
				Tulis untuk Hengker Blog
			</h1>
			<p className="mt-5 text-lg leading-relaxed text-[#55504a]">
				Masuk dengan akun GitHub penulis untuk menulis, mengubah, dan menghapus artikel.
				Artikel terbit langsung tampil di blog, tanpa menunggu deploy.
			</p>
			{error && ERROR_MESSAGES[error] && (
				<p role="alert" className="mt-6 border-l-2 border-[#b33a2b] bg-[#fdf3f1] px-4 py-3 text-sm leading-relaxed text-[#8c2b1f]">
					{ERROR_MESSAGES[error]}
				</p>
			)}
			{!database && (
				<p role="alert" className="mt-6 border-l-2 border-[#b33a2b] bg-[#fdf3f1] px-4 py-3 text-sm leading-relaxed text-[#8c2b1f]">
					Database artikel belum terhubung ke Worker. Periksa binding D1 bernama DB.
				</p>
			)}
			<a
				href="/api/auth/login"
				aria-disabled={!configured}
				className={`mt-8 inline-flex w-fit items-center gap-3 rounded-md px-5 py-3.5 text-sm font-semibold text-white ${
					configured ? 'bg-[#171512] hover:bg-[#2b2822]' : 'pointer-events-none bg-[#a39d90]'
				}`}
			>
				<svg viewBox="0 0 16 16" width="20" height="20" aria-hidden="true" fill="currentColor">
					<path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.012 8.012 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
				</svg>
				Login dengan GitHub
			</a>
			{!configured && (
				<p className="mt-4 text-sm leading-relaxed text-[#6f6a61]">
					Login belum aktif karena GitHub OAuth App belum dipasang di server.
				</p>
			)}
		</main>
	);
}

function Dashboard({ user }: { user: SessionUser }) {
	const [posts, setPosts] = useState<Article[] | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [query, setQuery] = useState('');
	const [filter, setFilter] = useState<'all' | 'published' | 'draft'>('all');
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

	const visible = useMemo(() => {
		if (!posts) return [];
		const needle = query.trim().toLowerCase();
		return posts.filter((post) => {
			if (filter !== 'all' && post.status !== filter) return false;
			if (!needle) return true;
			return `${post.title} ${post.slug} ${post.description}`.toLowerCase().includes(needle);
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

	const logout = async () => {
		await fetch('/api/auth/logout', { method: 'POST' });
		window.location.replace('/admin');
	};

	return (
		<main className="mx-auto w-full max-w-6xl px-5 pb-24 pt-10 lg:px-8">
			<div className="flex flex-wrap items-end justify-between gap-6 border-b-2 border-[#171512] pb-6">
				<div>
					<p className="font-serif text-lg italic text-[#b33a2b]">Ruang redaksi</p>
					<h1 className="mt-1 font-serif text-5xl font-medium leading-none text-[#171512]">Artikel</h1>
					<p className="mt-3 text-sm text-[#6f6a61]">
						Masuk sebagai {user.name} (@{user.login})
					</p>
				</div>
				<div className="flex items-center gap-3">
					<button type="button" onClick={() => void logout()} className="rounded-md border border-[#d8d1c2] px-4 py-2.5 text-sm font-medium hover:border-[#171512]">
						Keluar
					</button>
					<a href="/admin/new" className="rounded-md bg-[#b33a2b] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#9c3124]">
						Tulis artikel
					</a>
				</div>
			</div>

			{notice && (
				<p role="status" className="mt-6 border-l-2 border-[#1b4d3e] bg-[#f2f7f4] px-4 py-3 text-sm text-[#1b4d3e]">
					{notice}
				</p>
			)}
			{error && (
				<p role="alert" className="mt-6 border-l-2 border-[#b33a2b] bg-[#fdf3f1] px-4 py-3 text-sm text-[#8c2b1f]">
					{error}
				</p>
			)}

			<div className="mt-8 flex flex-wrap items-center justify-between gap-4">
				<div className="flex gap-1" role="tablist" aria-label="Saring status">
					{(
						[
							['all', 'Semua'],
							['published', 'Terbit'],
							['draft', 'Draf'],
						] as const
					).map(([value, label]) => (
						<button
							key={value}
							type="button"
							role="tab"
							aria-selected={filter === value}
							onClick={() => setFilter(value)}
							className={`rounded-full px-4 py-2 text-sm font-medium ${
								filter === value ? 'bg-[#171512] text-white' : 'text-[#55504a] hover:bg-[#f3efe6]'
							}`}
						>
							{label}
						</button>
					))}
				</div>
				<input
					value={query}
					onChange={(event) => setQuery(event.target.value)}
					placeholder="Cari judul atau slug…"
					aria-label="Cari artikel"
					className="w-full max-w-xs rounded-md border border-[#d8d1c2] px-3 py-2.5 text-sm outline-none focus:border-[#171512]"
				/>
			</div>

			{posts === null && !error && <p className="mt-12 text-[#6f6a61]">Memuat artikel…</p>}

			{posts !== null && visible.length === 0 && (
				<div className="mt-12 border-y border-[#e8e2d6] py-14 text-center">
					<p className="font-serif text-2xl text-[#171512]">
						{posts.length === 0 ? 'Belum ada artikel.' : 'Tidak ada yang cocok.'}
					</p>
					<p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#6f6a61]">
						{posts.length === 0
							? 'Tulis artikel pertama, simpan sebagai draf, lalu terbitkan saat sudah siap.'
							: 'Coba kata kunci lain atau ubah saringan status.'}
					</p>
					{posts.length === 0 && (
						<a href="/admin/new" className="mt-6 inline-block rounded-md bg-[#171512] px-5 py-3 text-sm font-semibold text-white">
							Tulis artikel pertama
						</a>
					)}
				</div>
			)}

			<ul className="mt-4 divide-y divide-[#e8e2d6]">
				{visible.map((post) => (
					<li key={post.id} className="grid gap-3 py-6 sm:grid-cols-[120px_minmax(0,1fr)_auto] sm:gap-6">
						<div className="text-sm text-[#8a857a]">
							{formatDate(post.pubDate)}
							<span
								className={`mt-2 inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
									post.status === 'published'
										? 'bg-[#e7f0ea] text-[#1b4d3e]'
										: 'bg-[#f3efe6] text-[#6f6a61]'
								}`}
							>
								{post.status === 'published' ? 'Terbit' : 'Draf'}
							</span>
						</div>
						<div className="min-w-0">
							<a href={`/admin/edit/${post.id}`} className="font-serif text-2xl font-medium leading-snug text-[#171512] underline-offset-4 hover:underline">
								{post.title}
							</a>
							{post.description && (
								<p className="mt-1 line-clamp-2 leading-relaxed text-[#55504a]">{post.description}</p>
							)}
							<p className="mt-1.5 text-sm text-[#8a857a]">/blog/{post.slug}/</p>
						</div>
						<div className="flex items-start gap-4 text-sm font-medium">
							<a href={`/admin/edit/${post.id}`} className="underline-offset-4 hover:underline">
								Edit
							</a>
							{post.status === 'published' && (
								<a href={`/blog/${post.slug}/`} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
									Lihat
								</a>
							)}
							<button
								type="button"
								disabled={deletingId === post.id}
								onClick={() => void remove(post)}
								className="text-[#8c2b1f] underline-offset-4 hover:underline disabled:opacity-50"
							>
								{deletingId === post.id ? 'Menghapus…' : 'Hapus'}
							</button>
						</div>
					</li>
				))}
			</ul>
		</main>
	);
}

export default function CmsApp() {
	const [state, setState] = useState<{
		user: SessionUser | null;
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
			.then((data) => setState(data as { user: SessionUser | null; configured: boolean; database: boolean }))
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
		return <main className="mx-auto max-w-6xl px-5 py-16 text-[#6f6a61]">Memuat ruang redaksi…</main>;
	}
	if (!state.user) return <LoginScreen configured={state.configured} database={state.database} />;
	if (path === '/admin/new') return <ArticleEditor initial={null} />;
	if (editMatch) {
		if (loadError) {
			return (
				<main className="mx-auto max-w-xl px-5 py-16">
					<h1 className="font-serif text-4xl font-medium text-[#171512]">Artikel tidak bisa dibuka</h1>
					<p className="mt-3 text-[#55504a]">{loadError}</p>
					<a href="/admin" className="mt-6 inline-block font-medium underline underline-offset-4">
						Kembali ke daftar artikel
					</a>
				</main>
			);
		}
		if (article === undefined) {
			return <main className="mx-auto max-w-6xl px-5 py-16 text-[#6f6a61]">Memuat editor…</main>;
		}
		return <ArticleEditor initial={article} />;
	}
	return <Dashboard user={state.user} />;
}
