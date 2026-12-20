import { withApiErrorLog } from "@/lib/appErrorLog";
import { alertAuth, alertDenied } from "@/lib/serverAlertPreview";

export const GET = withApiErrorLog(async (request: Request) => {
  const auth = await alertAuth(request, "preview");
  if (!auth) return alertDenied();
  if (auth instanceof Response) return auth;
  return Response.json({userId:auth.user.id, build:process.env.NEXT_PUBLIC_APP_BUILD_ID},
    {headers:{"Cache-Control":"private, no-store"}});
}, {expectedStatuses:[404]});
