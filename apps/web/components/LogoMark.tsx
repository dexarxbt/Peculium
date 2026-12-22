type LogoMarkProps = {
  className?: string;
  title?: string;
};

// Octagonal P mark: one open octagon stroke, a centered dot, and a lower bar
// that closes the bowl, leaving the left stem to extend below the octagon.
export function LogoMark({ className, title }: LogoMarkProps) {
  const labelled = Boolean(title);
  return (
    <svg
      className={className}
      viewBox="0 0 64 64"
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      role={labelled ? "img" : undefined}
      aria-hidden={labelled ? undefined : true}
      aria-label={title}
      focusable="false"
    >
      <path
        d="M10 55V22.5L21.5 9.5H42.5L54 22.5V34.5L43 46H25"
        stroke="currentColor"
        strokeWidth="6.6"
        strokeLinejoin="miter"
        strokeLinecap="butt"
        fill="none"
      />
      <circle cx="32" cy="28" r="5.6" fill="currentColor" />
    </svg>
  );
}
