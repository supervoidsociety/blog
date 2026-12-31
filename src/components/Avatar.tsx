// Avatar photo, or an initial-letter circle for password accounts with
// no photo. Identity is always photo/initial plus full name.
export default function Avatar({
	name,
	avatarUrl = '',
	size = 40,
	className = '',
}: {
	name: string;
	avatarUrl?: string;
	/** Diameter in px. */
	size?: number;
	className?: string;
}) {
	if (avatarUrl) {
		return (
			<img
				src={avatarUrl}
				alt=""
				width={size}
				height={size}
				loading="lazy"
				className={`shrink-0 rounded-full object-cover ${className}`}
				style={{ width: size, height: size }}
			/>
		);
	}
	const initial = name.trim().charAt(0).toUpperCase() || '?';
	return (
		<span
			aria-hidden="true"
			className={`flex shrink-0 items-center justify-center rounded-full bg-[#e8f0ea] font-semibold text-[#0c4a32] ${className}`}
			style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}
		>
			{initial}
		</span>
	);
}
