// Adapted from the shadcn/ui Radix Button for the workstation theme.
import type { ComponentProps } from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

const styles = cva("inline-flex items-center justify-center gap-2", {
  variants: { variant: { primary: "font-medium", secondary: "" } },
  defaultVariants: { variant: "secondary" },
});

export function Button({
  asChild,
  variant,
  className,
  ...props
}: ComponentProps<"button"> &
  VariantProps<typeof styles> & { asChild?: boolean }) {
  const Component = asChild ? Slot : "button";
  return (
    <Component
      data-slot="button"
      className={styles({ variant, className })}
      {...props}
    />
  );
}
