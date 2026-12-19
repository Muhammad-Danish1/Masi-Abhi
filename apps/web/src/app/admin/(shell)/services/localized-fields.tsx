'use client';

import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

export type Localized = { 'ur-Latn': string; en: string; ur: string };
export const emptyText = (): Localized => ({ 'ur-Latn': '', en: '', ur: '' });

const LANGS: { key: keyof Localized; label: string; rtl?: boolean }[] = [
  { key: 'ur-Latn', label: 'Roman Urdu' },
  { key: 'en', label: 'English' },
  { key: 'ur', label: 'اردو', rtl: true },
];

/** One text in the three app languages (Urdu typed right-to-left). */
export function LocalizedFields({
  id,
  label,
  value,
  onChange,
  errors,
  multiline,
  disabled,
}: {
  id: string;
  label: string;
  value: Localized;
  onChange: (v: Localized) => void;
  errors: Record<string, string>;
  multiline?: boolean;
  disabled?: boolean;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="pb-2 text-[13px] font-bold">{label}</legend>
      <div className="grid grid-cols-3 gap-2.5 max-md:grid-cols-1">
        {LANGS.map((l) => {
          const err = errors[`${id}.${l.key}`];
          const common = {
            id: `${id}-${l.key}`,
            'aria-label': `${label} (${l.label})`,
            dir: l.rtl ? ('rtl' as const) : undefined,
            value: value[l.key],
            disabled,
            'aria-invalid': !!err || undefined,
            placeholder: l.label,
          };
          return (
            <Field key={l.key} error={err}>
              {multiline ? (
                <Textarea
                  {...common}
                  rows={2}
                  onChange={(e) => onChange({ ...value, [l.key]: e.target.value })}
                />
              ) : (
                <Input
                  {...common}
                  size="sm"
                  onChange={(e) => onChange({ ...value, [l.key]: e.target.value })}
                />
              )}
            </Field>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Required-in-every-language check; returns `${id}.${lang}` errors. */
export function checkLocalized(id: string, v: Localized, min = 2): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const l of LANGS) if (v[l.key].trim().length < min) errors[`${id}.${l.key}`] = 'Zaroori hai';
  return errors;
}
