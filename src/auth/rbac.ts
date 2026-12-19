/**
 * Role-based access control (CH-2).
 *
 * Roles: `customer` | `manager` | `admin` — full matrix in
 * feastora-docs/user-roles-and-permissions.md (FR-017).
 *
 *   Planned (Stage 2): ROLE_PERMISSIONS matrix and `can(role, permission)`,
 *   consumed by `middlewares/authorize.ts`. Role values are never accepted
 *   from a request body — they come from the verified JWT only (FR-014).
 *
 * Skeleton only — no matrix is defined yet.
 */
export {};
