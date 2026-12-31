// Password accounts (readers, and any writer who sets one in Settings).
// PBKDF2-SHA256 via WebCrypto: 100000 iterations is the Cloudflare
// Workers cap for deriveBits, 16-byte random salt, 32-byte derived key.
// Stored format: pbkdf2-sha256$iterations$salt_b64url$hash_b64url, so
// the iteration count can rise later without invalidating old hashes.

const ITERATIONS = 100_000;
const SALT_BYTES = 16;
const KEY_BYTES = 32;

function base64UrlEncode(bytes: Uint8Array): string {
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(value: string): Uint8Array | null {
	try {
		const padded = value
			.replace(/-/g, '+')
			.replace(/_/g, '/')
			.padEnd(Math.ceil(value.length / 4) * 4, '=');
		const binary = atob(padded);
		return Uint8Array.from(binary, (char) => char.charCodeAt(0));
	} catch {
		return null;
	}
}

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
	const key = await crypto.subtle.importKey(
		'raw',
		new TextEncoder().encode(password),
		'PBKDF2',
		false,
		['deriveBits'],
	);
	const bits = await crypto.subtle.deriveBits(
		{ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
		key,
		KEY_BYTES * 8,
	);
	return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<string> {
	const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
	const hash = await derive(password, salt, ITERATIONS);
	return `pbkdf2-sha256$${ITERATIONS}$${base64UrlEncode(salt)}$${base64UrlEncode(hash)}`;
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
	return diff === 0;
}

export async function verifyPassword(
	password: string,
	stored: string | null | undefined,
): Promise<boolean> {
	if (!stored) return false;
	const [scheme, iterationsRaw, saltRaw, hashRaw] = stored.split('$');
	if (scheme !== 'pbkdf2-sha256' || !saltRaw || !hashRaw) return false;
	const iterations = Number.parseInt(iterationsRaw, 10);
	if (!Number.isFinite(iterations) || iterations < 1 || iterations > 1_000_000) return false;
	const salt = base64UrlDecode(saltRaw);
	const expected = base64UrlDecode(hashRaw);
	if (!salt || !expected || expected.length !== KEY_BYTES) return false;
	try {
		const actual = await derive(password, salt, iterations);
		return timingSafeEqual(actual, expected);
	} catch {
		// e.g. an iteration count above the Workers deriveBits cap.
		return false;
	}
}

// A well-formed hash of nothing in particular. Verifying against it for
// unknown identifiers keeps sign-in timing from revealing whether an
// account exists.
const DUMMY_HASH = `pbkdf2-sha256$${ITERATIONS}$${'A'.repeat(22)}$${'A'.repeat(43)}`;

export async function verifyDummyPassword(password: string): Promise<void> {
	await verifyPassword(password, DUMMY_HASH).catch(() => false);
}

// ---------------------------------------------------------- validation ---

/** Usernames double as profile URLs (/users/<username>). */
export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9_-]{2,29}$/;

/** Route words and site names nobody may register as a username. */
export const RESERVED_USERNAMES = new Set([
	'admin',
	'dashboard',
	'stories',
	'sign-in',
	'sign-up',
	'verify-email',
	'forgot-password',
	'reset-password',
	'bookmarks',
	'notifications',
	'search',
	'users',
	'posts',
	'api',
	'connect',
	'oauth',
	'mcp',
	'settings',
	'new',
	'edit',
	'about',
	'blog',
	'tag',
	'rss.xml',
	'sitemap.xml',
	'hengker',
	'supervoidsociety',
]);

export function isValidEmail(email: string): boolean {
	return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function passwordError(password: string): string | null {
	if (password.length < 8) return 'Password must be at least 8 characters.';
	if (password.length > 128) return 'Password must be at most 128 characters.';
	return null;
}
