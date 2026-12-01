import { useApp } from '@/components/providers';

export function EventTime({ value }: { value: string }) {
  const { lang } = useApp();
  return <time dateTime={value}>{new Date(value).toLocaleString(lang, {
    dateStyle: 'medium', timeStyle: 'short',
  })}</time>;
}
