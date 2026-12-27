import "./app-icon.css";

export function AppIcon({
  icon,
  className,
}: {
  icon: string;
  className?: string;
}) {
  return (
    <svg
      className={className ? `app-icon ${className}` : "app-icon"}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: the icons are the constants in ui/icons.ts, never user input.
      dangerouslySetInnerHTML={{ __html: icon }}
    />
  );
}
