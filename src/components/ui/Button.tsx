import type { ButtonHTMLAttributes } from "react";

/** Every button in the app is a pill with two weights: solid (the one main action) and soft (everything else). */
export type ButtonVariant = "solid" | "soft";
export type ButtonSize = "sm" | "md" | "lg";

const base = "inline-flex items-center justify-center gap-2 rounded-full shadow-sm transition disabled:opacity-50";
const variants: Record<ButtonVariant, string> = {
  solid: "border border-accent/35 bg-accent-soft font-medium text-ink hover:bg-accent/15",
  soft: "border border-accent/35 bg-white text-ink hover:bg-accent/10",
};
const sizes: Record<ButtonVariant, Record<ButtonSize, string>> = {
  solid: { sm: "h-11 px-5 text-sm sm:h-9", md: "h-11 px-5 text-sm", lg: "h-12 px-7" },
  soft: { sm: "h-11 px-4 text-sm sm:h-9", md: "h-11 px-5 text-sm", lg: "h-12 px-7" },
};

/** Class string for things that are not <button> (for example a link that should look like one). */
export function buttonClass(variant: ButtonVariant = "soft", size: ButtonSize = "sm", extra = ""): string {
  return [base, variants[variant], sizes[variant][size], extra].filter(Boolean).join(" ");
}

export function Button({ variant = "soft", size = "sm", className, type = "button", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <button type={type} className={buttonClass(variant, size, className)} {...rest} />;
}
