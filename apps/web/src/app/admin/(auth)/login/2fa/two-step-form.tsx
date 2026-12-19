'use client';

import { ChevronLeft } from 'lucide-react';
import { useActionState, useEffect, useRef, useState } from 'react';
import { FormNotice } from '@/components/admin/auth-fields';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { cancelSignIn, verifyTwoStep, type AuthFormState } from '../../actions';

const LENGTH = 6;

/** Six boxes that behave like one field: type, paste, backspace and arrows all work. */
function CodeBoxes({
  value,
  onChange,
  invalid,
  resetKey,
}: {
  value: string;
  onChange: (v: string) => void;
  invalid: boolean;
  /** Changes when a code was rejected: focus goes back to the first box. */
  resetKey: unknown;
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const focus = (i: number) => refs.current[Math.max(0, Math.min(LENGTH - 1, i))]?.focus();
  useEffect(() => {
    if (resetKey) refs.current[0]?.focus();
  }, [resetKey]);

  const put = (index: number, raw: string) => {
    const digits = raw.replace(/\D/g, '');
    if (!digits) return;
    const chars = value.padEnd(LENGTH, ' ').split('');
    for (let k = 0; k < digits.length && index + k < LENGTH; k++)
      chars[index + k] = digits[k] ?? ' ';
    const nextValue = chars.join('').trimEnd();
    onChange(nextValue.replace(/ /g, ''));
    focus(index + digits.length);
  };

  return (
    <div className="flex justify-between gap-2" role="group" aria-label="6-digit code">
      {Array.from({ length: LENGTH }, (_, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          aria-label={`Digit ${i + 1}`}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          autoFocus={i === 0}
          maxLength={LENGTH}
          value={value[i] ?? ''}
          aria-invalid={invalid || undefined}
          className={cn(
            'size-[52px] rounded-[14px] border bg-card text-center text-2xl font-extrabold outline-none sm:size-[52px]',
            'focus:border-primary focus:shadow-[0_0_0_3px_var(--masi-primary-soft)]',
            invalid && 'border-destructive',
          )}
          onChange={(e) => {
            // Typing over a filled box: keep just the new digit.
            const raw = e.target.value;
            const old = value[i];
            put(
              i,
              old && raw.length > 1 ? (raw.startsWith(old) ? raw.slice(1) : raw.slice(0, -1)) : raw,
            );
          }}
          onPaste={(e) => {
            e.preventDefault();
            put(0, e.clipboardData.getData('text'));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace') {
              e.preventDefault();
              const at = value[i] ? i : i - 1;
              if (at < 0) return;
              onChange(value.slice(0, at) + value.slice(at + 1));
              focus(at);
            } else if (e.key === 'ArrowLeft') focus(i - 1);
            else if (e.key === 'ArrowRight') focus(i + 1);
          }}
        />
      ))}
    </div>
  );
}

export function TwoStepForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(verifyTwoStep, {});
  const [code, setCode] = useState('');
  const [remember, setRemember] = useState(true);
  const error = state.fieldErrors?.code ?? state.error;
  // A rejected code is cleared so the next one can be typed straight away
  // (adjusting state on a new action result, during render).
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    if (state.error) setCode('');
  }

  return (
    <div className="flex flex-col gap-5">
      <form action={cancelSignIn}>
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 text-[13px] font-bold text-primary hover:underline"
        >
          <ChevronLeft className="size-4" /> Wapas
        </button>
      </form>
      <form action={action} className="flex flex-col gap-5" noValidate>
        <div className="flex flex-col gap-1.5">
          <h2 className="text-2xl font-extrabold tracking-[-0.01em]">2-step verification</h2>
          <p className="text-[13.5px] text-muted-foreground">
            Apni authenticator app (Google Authenticator / Authy) ka 6-digit code likhein
          </p>
        </div>
        <input type="hidden" name="next" value={next} />
        <input type="hidden" name="code" value={code} />
        <CodeBoxes
          value={code}
          onChange={setCode}
          invalid={!!error}
          resetKey={state.error ? state : null}
        />
        {error ? <FormNotice tone="danger" text={error} /> : null}
        <label className="flex items-center gap-2.5 text-[13px] font-medium">
          <Checkbox
            name="remember"
            checked={remember}
            onCheckedChange={(v) => setRemember(v === true)}
            aria-label="Is computer ko 30 din yaad rakhein"
          />
          Is computer ko 30 din yaad rakhein
        </label>
        <Button type="submit" size="block" disabled={pending || code.length !== LENGTH}>
          {pending ? 'Check ho raha hai…' : 'Verify & sign in'}
        </Button>
        <p className="text-center text-xs text-muted-foreground">
          Authenticator app nahi mil rahi? Super admin se 2-step reset karwayein.
        </p>
      </form>
    </div>
  );
}
