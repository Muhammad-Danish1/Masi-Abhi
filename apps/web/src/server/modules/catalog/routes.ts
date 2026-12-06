import { catalog } from '@masi/contracts';
import type { Hono } from 'hono';
import { route } from '../../http/route';
import type { AppEnv } from '../../http/types';
import * as svc from './catalog.service';

export function registerCatalogRoutes(app: Hono<AppEnv>): void {
  route(app, catalog.listServices, ({ ctx, input }) => svc.listServices(ctx, input.kind));
  route(app, catalog.getService, ({ ctx, params }) => svc.getService(ctx, params.code));

  route(app, catalog.getAdminCatalog, ({ ctx }) => svc.adminCatalog(ctx));
  route(app, catalog.createService, ({ ctx, principal, input }) =>
    svc.createService(ctx, principal, input),
  );
  route(app, catalog.updateService, ({ ctx, principal, params, input }) =>
    svc.updateService(ctx, principal, params.serviceId, input),
  );
  route(app, catalog.createPackage, ({ ctx, principal, input }) =>
    svc.createPackage(ctx, principal, input),
  );
  route(app, catalog.updatePackage, ({ ctx, principal, params, input }) =>
    svc.updatePackage(ctx, principal, params.packageId, input),
  );

  route(app, catalog.publishCatalog, ({ ctx, principal, input }) =>
    svc.publishCatalog(ctx, principal, input),
  );

  route(app, catalog.listAreas, ({ ctx }) => svc.listAreas(ctx));
  route(app, catalog.listCities, ({ ctx }) => svc.listCities(ctx));
  route(app, catalog.createArea, ({ ctx, principal, input }) =>
    svc.createArea(ctx, principal, input),
  );
  route(app, catalog.updateArea, ({ ctx, principal, params, input }) =>
    svc.updateArea(ctx, principal, params.areaId, input),
  );
}
