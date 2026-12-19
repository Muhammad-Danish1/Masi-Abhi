'use client';

import { ChevronLeft, Info, Mail, MailCheck } from 'lucide-react';
import Link from 'next/link';
import { useActionState } from 'react';
import { FormNotice, IconInput } from '@/components/admin/auth-fields';
import { Hint } from '@/components/admin/auth-shell';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/label';
import { requestReset, type AuthFormState } from '../actions';

export function ForgotForm() {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(requestReset, {});
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <Link
        href="/admin/login"
        className="inline-flex items-center gap-1.5 text-[13px] font-bold text-primary hover:underline"
      >
        <ChevronLeft className="size-4" /> Sign in pe wapas
      </Link>
      <div className="flex flex-col gap-1.5">
        <h2 className="text-2xl font-extrabold tracking-[-0.01em]">Password reset</h2>
        <p className="text-[13.5px] text-muted-foreground">Apni work email likhein</p>
      </div>
      {state.error ? <FormNotice tone="danger" text={state.error} /> : null}
      {state.sent ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[14px] bg-success-soft p-3 text-[13px] font-semibold text-success-ink"
        >
          <MailCheck className="size-[18px] shrink-0" />
          <span>
            Agar {state.email} staff account hai to reset link bhej diya gaya hai. Email 15 minute
            tak chalega.
          </span>
        </div>
      ) : null}
      <Field label="Work email" htmlFor="email" error={state.fieldErrors?.email}>
        <IconInput
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          autoFocus
          defaultValue={state.email}
          placeholder="naam@masiabhi.pk"
          icon={<Mail />}
          invalid={!!state.fieldErrors?.email}
        />
      </Field>
      <Button type="submit" size="block" disabled={pending}>
        {pending ? 'Bhej rahe hain…' : state.sent ? 'Dobara bhejein' : 'Reset link bhejein'}
      </Button>
      <Hint icon={<Info />}>Email na mile to Super admin se rabta karein</Hint>
    </form>
  );
}
