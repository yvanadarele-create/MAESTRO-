import { auth } from "@/lib/auth";

/** Where Google sends people back after they sign in there. */
export const GET = (request: Request) => auth.handler(request);
