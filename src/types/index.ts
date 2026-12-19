/**
 * Shared server types — one place for shapes that cross module boundaries
 * (feastora-docs/coding-conventions.md §3: DTOs live `src/types` on the
 * client and next to the module on the server; truly shared ones go here).
 *
 * Planned (Stage 2+):
 *   Role, AccountStatus, BusinessProfile   user-roles-and-permissions.md
 *   BookingStatus, EventStatus, PaymentStatus  database-design §2.4–2.5
 *   SessionUser                            the verified JWT payload (CH-2)
 *
 * Skeleton only — types land with the stage that first needs them.
 */
export {};
