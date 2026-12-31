// Authorization Server Metadata (RFC 8414).
import type { APIRoute } from 'astro';
import { authorizationServerMetadata } from '../../lib/discovery';
import { corsPreflight, jsonWithCors } from '../../lib/http';

export const prerender = false;

export const OPTIONS: APIRoute = () => corsPreflight();

export const GET: APIRoute = ({ request }) =>
	jsonWithCors(authorizationServerMetadata(new URL(request.url).origin));
