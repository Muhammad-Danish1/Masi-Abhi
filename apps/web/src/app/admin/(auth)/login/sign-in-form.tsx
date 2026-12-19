'use client';

import { Lock, Mail, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useActionState } from 'react';
import { FormNotice, IconInput } from '@/components/admin/auth-fields';
import { Hint } from '@/components/admin/auth-shell';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/label';
import { signIn, type AuthFormState } from '../actions';

export function SignInForm({
  next,
  notice,
}: {
  next: string;
  notice: { tone: 'danger' | 'info'; text: string } | null;
}) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(signIn, {});
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <div className="flex flex-col gap-1.5">
        <h2 className="text-2xl font-extrabold tracking-[-0.01em]">Sign in</h2>
        <p className="text-[13.5px] text-muted-foreground">Sirf authorized staff ke liye</p>
      </div>
      {state.error ? (
        <FormNotice tone="danger" text={state.error} />
      ) : notice ? (
        <FormNotice {...notice} />
      ) : null}
      <input type="hidden" name="next" value={next} />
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
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <label htmlFor="password" className="text-[13px] font-bold">
            Password
          </label>
          <Link href="/admin/forgot" className="text-[13px] font-bold text-primary hover:underline">
            Bhool gaye?
          </Link>
        </div>
        <IconInput
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          icon={<Lock />}
          invalid={!!state.fieldErrors?.password}
        />
        {state.fieldErrors?.password ? (
          <p role="alert" className="text-xs font-semibold text-danger">
            {state.fieldErrors.password}
          </p>
        ) : null}
      </div>
      <Hint icon={<ShieldCheck />}>
        Agle qadam pe aap ke authenticator app ka 2-step code chahiye hoga
      </Hint>
      <Button type="submit" size="block" disabled={pending}>
        {pending ? 'Sign in ho raha hai…' : 'Sign in'}
      </Button>
    </form>
  );
}
