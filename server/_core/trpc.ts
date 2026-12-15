import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from '@shared/const';
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";
import {accountState, accountManagementEnabled, commissionRestriction} from "../accountAccess";
import {accountActionAllowed, effectiveAccountStatus} from "../../shared/accountModeration";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
});

export const router = t.router;
export const publicProcedure = t.procedure;

const requireUser = t.middleware(async opts => {
  const { ctx, next, path, type } = opts;

  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  if (accountManagementEnabled() && ctx.user.role !== 'admin') {
    const manualStatus = effectiveAccountStatus(await accountState(ctx.user.id));
    const status = manualStatus==="active"&&await commissionRestriction(ctx.user.id)?"restricted":manualStatus;
    if (!accountActionAllowed(status,path,type)) throw new TRPCError({code:'FORBIDDEN',message:'Your account access is limited. Check your account notice or contact SaskHandy support.'});
  }
  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export const protectedProcedure = t.procedure.use(requireUser);

export const adminProcedure = t.procedure.use(
  t.middleware(async opts => {
    const { ctx, next } = opts;

    if (!ctx.user || ctx.user.role !== 'admin') {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }

    return next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });
  }),
);
