import Image from "next/image";

/** RepoFlow mark: code turning into a diagram. The artwork lives in public/logo.png (also the tab and home-screen icon). */
export function LogoMark({ className = "h-10 w-10" }: { className?: string }) {
  return <Image src="/logo.png" alt="" width={160} height={160} priority className={className} />;
}
