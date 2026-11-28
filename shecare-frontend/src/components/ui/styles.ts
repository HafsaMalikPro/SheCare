/** Pure class-name builders. No 'use client': safe to call from server components (marketing pages). */
import { cva } from 'class-variance-authority';

export const buttonStyles = cva(
  'inline-flex items-center justify-center gap-2 rounded-full font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 select-none whitespace-nowrap',
  {
    variants: {
      variant: {
        primary: 'bg-sage-700 bg-brand-gradient text-white hover:brightness-110 shadow-[0_10px_24px_-12px_rgba(106,63,192,0.7)]',
        secondary: 'bg-sage-100 text-sage-900 hover:bg-sage-200',
        outline: 'border border-line bg-white text-charcoal hover:bg-sand',
        ghost: 'text-charcoal hover:bg-sand',
        danger: 'bg-danger text-white hover:bg-[#8a2f28]',
        link: 'text-sage-700 underline underline-offset-4 hover:text-sage-900 rounded-none px-0',
      },
      size: { sm: 'h-9 px-3.5 text-sm', md: 'h-11 px-5 text-[15px]', lg: 'h-12 px-7 text-base', icon: 'h-10 w-10' },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);
