export type ClassValue = string | false | null | undefined;

export function cn(...values: ClassValue[]) {
  return values.filter(Boolean).join(" ");
}

export type ButtonVariant = "default" | "primary" | "danger";

export const interactiveTransition = "transition-[color,border-color,background-color] duration-150 ease-Jarvis";

const buttonBase = cn(
  "inline-flex min-h-[36px] items-center justify-center gap-Jarvis-2",
  "cursor-pointer rounded-Jarvis-md border border-Jarvis-border-strong",
  "px-[14px] py-2 text-[13px]",
  interactiveTransition,
  "hover:border-Jarvis-accent",
  "focus-visible:outline-2 focus-visible:outline-Jarvis-accent focus-visible:outline-offset-1",
  "disabled:cursor-not-allowed disabled:opacity-[.55]",
  "[&>svg]:h-[14px] [&>svg]:w-[14px] [&>svg]:shrink-0",
);

const buttonVariants: Record<ButtonVariant, string> = {
  default: "bg-Jarvis-surface text-Jarvis-text",
  primary: "border-Jarvis-accent bg-Jarvis-accent text-Jarvis-on-accent hover:border-Jarvis-accent-hover hover:bg-Jarvis-accent-hover",
  danger: "border-Jarvis-border-strong bg-transparent text-Jarvis-muted hover:border-Jarvis-err/60 hover:bg-Jarvis-err/10 hover:text-Jarvis-err",
};

export function buttonClassName(variant: ButtonVariant = "default", className?: string) {
  return cn(buttonBase, buttonVariants[variant], className);
}

const iconButtonBase = cn(
  "grid h-[30px] w-[30px] cursor-pointer place-items-center rounded-Jarvis-md border",
  interactiveTransition,
  "focus-visible:outline-2 focus-visible:outline-Jarvis-accent focus-visible:outline-offset-1",
  "disabled:cursor-default disabled:opacity-[.45]",
  "[&>svg]:block [&>svg]:stroke-current",
);

const iconButtonVariants: Record<ButtonVariant, string> = {
  default: "border-Jarvis-border bg-transparent text-Jarvis-muted hover:bg-Jarvis-surface-2 hover:text-Jarvis-text",
  primary: "border-Jarvis-accent bg-Jarvis-accent text-Jarvis-on-accent hover:border-Jarvis-accent-hover hover:bg-Jarvis-accent-hover",
  danger: "border-Jarvis-border bg-transparent text-Jarvis-muted hover:border-Jarvis-err hover:bg-transparent hover:text-Jarvis-err",
};

export function iconButtonClassName(variant: ButtonVariant = "default", className?: string) {
  return cn(iconButtonBase, iconButtonVariants[variant], className);
}

export const fieldClassName = cn(
  "w-full min-h-[44px] rounded-Jarvis-md border border-Jarvis-border bg-Jarvis-surface-2 px-[11px] py-[9px]",
  "font-Jarvis-ui text-[13px] text-Jarvis-text outline-none placeholder:text-Jarvis-faint",
  "transition-[border-color,box-shadow] duration-150 ease-Jarvis",
  "focus:border-Jarvis-accent focus:shadow-[0_0_0_3px_var(--accent-soft)]",
  "disabled:cursor-not-allowed disabled:text-Jarvis-faint",
);

export const dialogTitleClassName = "m-0 text-[14px] font-semibold leading-[1.4] text-Jarvis-text";
export const dialogDescriptionClassName = "m-0 text-[12.5px] text-Jarvis-muted";
export const dialogActionsClassName = "mt-1 flex justify-end gap-Jarvis-2";
