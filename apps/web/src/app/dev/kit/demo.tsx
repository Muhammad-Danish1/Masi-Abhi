'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox, Switch } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

/** Interactive bits of the kit gallery. */
export function KitDemo() {
  const [on, setOn] = useState(true);
  return (
    <>
      <Field label="Role">
        <Select defaultValue="hiring_manager">
          <SelectTrigger size="lg">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="hiring_manager">Hiring manager</SelectItem>
            <SelectItem value="support_agent">Support agent</SelectItem>
          </SelectContent>
        </Select>
      </Field>
      <div className="flex flex-wrap items-center gap-4">
        <Checkbox defaultChecked aria-label="Checked" />
        <Checkbox aria-label="Unchecked" />
        <Switch checked={on} onCheckedChange={setOn} aria-label="Toggle" />
        <Tabs defaultValue="a">
          <TabsList>
            <TabsTrigger value="a">Aaj</TabsTrigger>
            <TabsTrigger value="b">Upcoming</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="outline">Open modal</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader
              title="Invite staff"
              description="They get an email with a 48-hour link."
            />
            <DialogBody>
              <p className="text-sm text-muted-foreground">Desk modal: 560 wide, radius 24.</p>
            </DialogBody>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="outline">Cancel</Button>
              </DialogClose>
              <Button>Send invite</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <Button variant="soft" onClick={() => toast('Settings saved')}>
          Toast
        </Button>
      </div>
    </>
  );
}
