import { useState } from 'react';

export default function Counter() {
	const [count, setCount] = useState(0);

	return (
		<div className="my-8 rounded-2xl border border-slate-200 bg-white/70 p-5 shadow-sm">
			<p className="m-0 text-sm font-semibold tracking-wide text-slate-500 uppercase">
				React + Tailwind island
			</p>
			<div className="mt-3 flex items-center gap-4">
				<button
					type="button"
					onClick={() => setCount((value) => value + 1)}
					className="rounded-full bg-slate-900 px-5 py-2 text-base font-semibold text-white transition hover:bg-slate-700"
				>
					Count: {count}
				</button>
				<span className="text-base text-slate-600">Hydrated with client:load</span>
			</div>
		</div>
	);
}
