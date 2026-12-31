import { useEffect, useRef } from 'react';

/**
 * Loading states for the CMS: skeleton blocks shaped like the content they
 * replace, animated with GSAP (dynamically imported, CMS-only). No loading
 * text is shown; a screen-reader-only label carries the meaning. Honors
 * prefers-reduced-motion by leaving the skeleton static.
 */

function prefersReducedMotion(): boolean {
	return (
		typeof window !== 'undefined' &&
		window.matchMedia('(prefers-reduced-motion: reduce)').matches
	);
}

/** Gentle fade/rise for content that just replaced a skeleton. */
export async function animateContentIn(element: HTMLElement | null): Promise<void> {
	if (!element || prefersReducedMotion()) return;
	const { gsap } = await import('gsap');
	gsap.fromTo(
		element,
		{ opacity: 0, y: 6 },
		{ opacity: 1, y: 0, duration: 0.35, ease: 'power2.out', clearProps: 'transform,opacity' },
	);
}

function useSkeletonAnimation<T extends HTMLElement>() {
	const ref = useRef<T | null>(null);
	useEffect(() => {
		const root = ref.current;
		if (!root || prefersReducedMotion()) return;
		let tween: { kill: () => void } | null = null;
		let cancelled = false;
		void import('gsap').then(({ gsap }) => {
			if (cancelled || !root.isConnected) return;
			tween = gsap.to(root.querySelectorAll('[data-skeleton-block]'), {
				opacity: 0.45,
				duration: 0.7,
				ease: 'sine.inOut',
				yoyo: true,
				repeat: -1,
				stagger: 0.08,
			});
			gsap.to(root.querySelectorAll('[data-loading-dot]'), {
				y: -4,
				opacity: 1,
				duration: 0.38,
				ease: 'sine.inOut',
				yoyo: true,
				repeat: -1,
				stagger: 0.12,
			});
		});
		return () => {
			cancelled = true;
			tween?.kill();
		};
	}, []);
	return ref;
}

function LoadingDots() {
	return (
		<span className="flex items-center gap-1.5" aria-hidden="true">
			{[0, 1, 2].map((i) => (
				<span
					key={i}
					data-loading-dot
					className="h-2 w-2 rounded-full bg-[#0c4a32] opacity-40"
				/>
			))}
		</span>
	);
}

function Block({ className }: { className: string }) {
	return <div data-skeleton-block className={`rounded bg-[#f1efe9] ${className}`} aria-hidden="true" />;
}

/** Skeleton list rows shaped like story / user / session rows. */
export function SkeletonRows({ rows = 3, label = 'Loading' }: { rows?: number; label?: string }) {
	const ref = useSkeletonAnimation<HTMLDivElement>();
	return (
		<div ref={ref} role="status" aria-label={label} className="py-2">
			<span className="sr-only">{label}</span>
			<div className="flex justify-center pb-4 pt-2">
				<LoadingDots />
			</div>
			{Array.from({ length: rows }, (_, i) => (
				<div key={i} className="border-b border-[#f1efe9] py-6" aria-hidden="true">
					<div className="flex items-start justify-between gap-5 sm:gap-8">
						<div className="min-w-0 flex-1">
							<Block className="h-6 w-3/4 max-w-md" />
							<Block className="mt-2.5 h-4 w-full max-w-lg" />
							<Block className="mt-2 h-4 w-2/3 max-w-sm" />
							<Block className="mt-3.5 h-3.5 w-40" />
						<Block className="mt-3 h-9 w-24 rounded-full" />
						</div>
						<Block className="hidden h-[107px] w-40 shrink-0 rounded sm:block" />
					</div>
				</div>
			))}
		</div>
	);
}

/** Skeleton shaped like the editor column, used while TipTap loads. */
export function SkeletonEditor() {
	const ref = useSkeletonAnimation<HTMLDivElement>();
	return (
		<div ref={ref} role="status" aria-label="Loading editor" className="mx-auto max-w-[680px]">
			<span className="sr-only">Loading editor</span>
			<div className="flex justify-center pb-6">
				<LoadingDots />
			</div>
			<div aria-hidden="true">
				<Block className="h-10 w-4/5" />
				<Block className="mt-3 h-10 w-3/5" />
				<div className="mt-10 space-y-3">
					<Block className="h-4 w-full" />
					<Block className="h-4 w-full" />
					<Block className="h-4 w-11/12" />
					<Block className="h-4 w-4/5" />
				</div>
			</div>
		</div>
	);
}
