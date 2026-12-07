export type PermissionProfile = "suggest" | "auto-edit" | "full-auto" | "full-access";
export type SandboxMode = "read-only" | "workspace-write" | "danger-full-access";
export type ApprovalPolicy = "untrusted" | "on-request" | "never";
export type ApprovalsReviewer = "user" | "auto-review";

export interface PermissionSettingsDto {
  profile: PermissionProfile;
  sandboxMode: SandboxMode;
  approvalPolicy: ApprovalPolicy;
  approvalsReviewer: ApprovalsReviewer;
  networkAccess: boolean;
  writableRoots: string[];
  commandOutputLimit: number;
}

export interface UpdatePermissionsResult {
  ok: true;
  permissions: PermissionSettingsDto;
}
