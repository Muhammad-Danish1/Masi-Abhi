import { identity } from '@masi/contracts';
import type { Hono } from 'hono';
import { route } from '../../http/route';
import type { AppEnv } from '../../http/types';
import { createUploadTicket } from '../../platform/uploads';
import * as account from './account.service';
import * as customer from './customer.service';
import * as svc from './identity.service';
import { loadMe } from './me.service';

export function registerIdentityRoutes(app: Hono<AppEnv>): void {
  route(app, identity.getAppConfig, ({ ctx }) => svc.appConfig(ctx));

  route(app, identity.getMe, ({ ctx, principal }) => loadMe(ctx, principal.userId));
  route(app, identity.chooseRole, ({ ctx, principal, input }) =>
    svc.chooseRole(ctx, principal, input.role),
  );
  route(app, identity.updateSettings, ({ ctx, principal, input }) =>
    svc.updateSettings(ctx, principal, input),
  );
  route(app, identity.registerDevice, ({ ctx, principal, input }) =>
    svc.registerDevice(ctx, principal, input),
  );
  route(app, identity.removeDevice, ({ ctx, principal, params }) =>
    svc.removeDevice(ctx, principal, params.deviceId),
  );

  route(app, identity.getDeletionCheck, ({ ctx, principal }) =>
    account.deletionCheck(ctx, principal),
  );
  route(app, identity.deleteAccount, ({ ctx, principal }) => account.deleteAccount(ctx, principal));

  route(app, identity.listEmergencyContacts, ({ ctx, principal }) =>
    svc.listEmergencyContacts(ctx, principal),
  );
  route(app, identity.addEmergencyContact, ({ ctx, principal, input }) =>
    svc.addEmergencyContact(ctx, principal, input),
  );
  route(app, identity.updateEmergencyContact, ({ ctx, principal, params, input }) =>
    svc.updateEmergencyContact(ctx, principal, params.contactId, input),
  );
  route(app, identity.removeEmergencyContact, ({ ctx, principal, params }) =>
    svc.removeEmergencyContact(ctx, principal, params.contactId),
  );

  route(app, identity.createUpload, ({ ctx, principal, input }) =>
    createUploadTicket(ctx, principal, input),
  );
  route(app, identity.joinWaitlist, ({ ctx, principal, input }) =>
    svc.joinWaitlist(ctx, principal, input),
  );

  route(app, identity.saveCustomerProfile, ({ ctx, principal, input }) =>
    customer.saveProfile(ctx, principal, input),
  );
  route(app, identity.listAddresses, ({ ctx, principal }) =>
    customer.listAddresses(ctx, principal),
  );
  route(app, identity.addAddress, ({ ctx, principal, input }) =>
    customer.addAddress(ctx, principal, input),
  );
  route(app, identity.updateAddress, ({ ctx, principal, params, input }) =>
    customer.updateAddress(ctx, principal, params.addressId, input),
  );
  route(app, identity.removeAddress, ({ ctx, principal, params }) =>
    customer.removeAddress(ctx, principal, params.addressId),
  );
  route(app, identity.setDefaultAddress, ({ ctx, principal, params }) =>
    customer.setDefaultAddress(ctx, principal, params.addressId),
  );
}
