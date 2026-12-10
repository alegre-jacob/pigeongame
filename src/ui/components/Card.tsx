import type { HTMLAttributes } from 'react';

interface Props extends HTMLAttributes<HTMLDivElement> {
  tone?: 'white' | 'sun' | 'teal' | 'coral' | 'grape' | 'sky' | 'cream';
  flat?: boolean;
}

export function Card({ tone = 'white', flat, className = '', ...rest }: Props) {
  return <div className={`card card-${tone}${flat ? ' card-flat' : ''} ${className}`} {...rest} />;
}
