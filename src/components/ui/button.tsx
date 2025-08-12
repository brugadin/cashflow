import * as React from 'react'

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'default' | 'outline' | 'secondary' | 'ghost'
  size?: 'sm' | 'md'
}

export function Button({ variant='default', size='md', className='', ...rest }: Props){
  const base = 'inline-flex items-center justify-center rounded border text-sm font-medium px-3 py-2 disabled:opacity-60'
  const variants: Record<string,string> = {
    default: 'bg-black text-white border-transparent hover:bg-neutral-800',
    outline: 'bg-white text-black border-neutral-300 hover:bg-neutral-50',
    secondary: 'bg-neutral-800 text-white border-transparent hover:bg-neutral-700',
    ghost: 'bg-transparent text-black border-transparent hover:bg-neutral-100'
  }
  const sizes: Record<string,string> = {
    sm: 'px-2 py-1 text-xs',
    md: ''
  }
  return <button className={`${base} ${variants[variant]} ${sizes[size]} ${className}`} {...rest} />
}
