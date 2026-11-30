import { z } from "zod";
import { paginationSchema } from "@/lib/pagination";

export const listUsersQuerySchema = paginationSchema.extend({
  role: z.enum(["PRODUCER", "RIGHTS_HOLDER", "ADMIN"]).optional(),
  status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
  q: z.string().trim().min(1).max(100).optional(),
});

/** An admin can suspend or reactivate an account. Roles cannot be changed through the API. */
export const updateUserStatusSchema = z.strictObject({
  accountStatus: z.enum(["ACTIVE", "SUSPENDED"]),
  reason: z.string().trim().min(1).max(1000).optional(),
});

export const listAuditLogsQuerySchema = paginationSchema.extend({
  entityType: z.string().trim().min(1).max(50).optional(),
  entityId: z.string().trim().min(1).max(64).optional(),
  actorId: z.uuid().optional(),
  action: z.string().trim().min(1).max(100).optional(),
});

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
export type UpdateUserStatusInput = z.infer<typeof updateUserStatusSchema>;
export type ListAuditLogsQuery = z.infer<typeof listAuditLogsQuerySchema>;
