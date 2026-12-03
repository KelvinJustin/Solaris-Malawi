import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"
import "./button.css"

const buttonVariants = cva(
  "ui-button inline-flex items-center justify-center gap-3 whitespace-nowrap rounded-lg border-0 text-base leading-8 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-[1.3rem] [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "min-h-[3.4rem] bg-[#222] px-8 py-[0.7rem] text-white hover:bg-[#333]",
        destructive:
          "min-h-[3.4rem] bg-destructive px-8 py-[0.7rem] text-destructive-foreground hover:bg-destructive/90",
        outline:
          "min-h-[3.4rem] border border-input bg-background px-8 py-[0.7rem] text-foreground hover:bg-accent hover:text-accent-foreground",
        secondary:
          "min-h-[3.4rem] bg-secondary px-8 py-[0.7rem] text-secondary-foreground hover:bg-secondary/80",
        ghost: "h-9 px-3 text-foreground hover:bg-accent hover:text-accent-foreground",
        link: "h-auto p-0 text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "",
        sm: "min-h-8 px-3 py-1 text-sm leading-6",
        lg: "min-h-12 px-8 py-3 text-base",
        icon: "h-9 min-h-9 w-9 min-w-9 p-0",
        "icon-sm": "h-8 min-h-8 w-8 min-w-8 p-0",
        "icon-lg": "h-10 min-h-10 w-10 min-w-10 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        data-variant={variant ?? "default"}
        data-size={size ?? "default"}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
