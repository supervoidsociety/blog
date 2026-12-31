// Protected Resource Metadata (RFC 9728) for the /mcp resource; this is
// the URL the 401 WWW-Authenticate header points agents at.
import type { APIRoute } from 'astro';
import { protectedResourceMetadata } from '../../../lib/discovery';
import { corsPreflight, jsonWithCors } from '../../../lib/http';

export const prerender = false;

export const OPTIONS: APIRoute = () => corsPreflight();

export const GET: APIRoute = ({ request }) =>
	jsonWithCors(protectedResourceMetadata(new URL(request.url).origin));
